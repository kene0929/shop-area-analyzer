"""住所から緯度・経度を求める（国土地理院の住所検索を使う）

営業許可のオープンデータには、緯度・経度が入っていない店がある。
そのうち住所が番地まで載っている店は、住所から位置を求めて地図に出せるようにする。

出典：国土地理院「住所検索」（地理院地図で使われている住所検索の仕組み）
      https://msearch.gsi.go.jp/address-search/AddressSearch?q=住所

使い方の決まりごと
- 相手のサーバーに負担をかけないよう、1件ごとに1秒待ってから次を聞く
- 一度調べた住所は data/raw/geocode_cache.csv に保存し、次からは聞き直さない
  （住所の一覧になるので、GitHubには上げない。data/raw/ は .gitignore の対象）
- 返ってきた場所が「番地（〇番）まで一致した」ときだけ使う。町の名前までしか分からないときは使わない
"""

import re
import time
import unicodedata
from pathlib import Path

import pandas as pd
import requests

GSI_URL = "https://msearch.gsi.go.jp/address-search/AddressSearch"
WAIT_SECONDS = 1.0  # 1件ごとに待つ時間
USER_AGENT = "shop-area-analyzer (address geocoding for open data)"

# 場所が決まっていない住所（キッチンカーなど）は、位置を求められない
NOT_A_PLACE = re.compile(r"一円|市内全域|各所|その他の")

CACHE_COLUMNS = ["address", "lat", "lon", "matched", "status"]


def normalize_address(address: str) -> str:
    """住所の書き方をそろえる（全角の数字・記号を半角にし、空白を取る）"""
    text = unicodedata.normalize("NFKC", address)
    return re.sub(r"\s+", "", text)


def is_geocodable(address: object) -> bool:
    """位置を求められる住所か（空でなく、場所が決まっていて、番地の数字がある）"""
    if not isinstance(address, str) or not address.strip():
        return False
    text = normalize_address(address)
    return not NOT_A_PLACE.search(text) and bool(re.search(r"\d", text))


def _block_number(text: str) -> str | None:
    """住所の中の「番地」にあたる数字を返す

    例：「吉塚本町13番30号」→ 13、「荒江3丁目15番8号」→ 15、「大名1-1-10」→ 1（1丁目1番10号の「1番」）
    - 「〇丁目」の数字は番地ではないので先に取り除く
    - 「1-1-10」のように数字が3つ並ぶときは、1つ目が丁目なので2つ目を番地とみなす
    """
    rest = re.sub(r"\d+丁目", "", text)
    numbers = re.findall(r"\d+", rest)
    if not numbers:
        return None
    if re.search(r"\d+-\d+-\d+", rest):
        return numbers[1]
    return numbers[0]


def is_block_level(query: str, matched: str) -> bool:
    """返ってきた場所が、番地まで一致しているか

    国土地理院の住所検索は、番地が見つからないと町の名前だけの場所を返すことがある。
    返ってきた住所（matched）に、問い合わせた住所の番地の数字が入っていれば「番地まで一致」とみなす。
    """
    q = normalize_address(query)
    m = normalize_address(matched)
    block = _block_number(q)
    return block is not None and re.search(rf"(?<!\d){block}(?!\d)", m) is not None


def ask_gsi(address: str, session: requests.Session) -> dict:
    """国土地理院に1件の住所を問い合わせ、一番目の候補を返す"""
    response = session.get(GSI_URL, params={"q": address}, timeout=20)
    response.raise_for_status()
    results = response.json()
    if not results:
        return {"address": address, "lat": None, "lon": None, "matched": "", "status": "見つからない"}
    best = results[0]
    lon, lat = best["geometry"]["coordinates"]
    matched = best["properties"].get("title", "")
    status = "番地まで一致" if is_block_level(address, matched) else "町まで"
    return {"address": address, "lat": lat, "lon": lon, "matched": matched, "status": status}


def load_cache(path: Path) -> pd.DataFrame:
    if path.exists():
        return pd.read_csv(path, encoding="utf-8-sig", dtype={"address": str, "matched": str, "status": str})
    return pd.DataFrame(columns=CACHE_COLUMNS)


def geocode_addresses(addresses: list[str], cache_path: Path) -> pd.DataFrame:
    """住所の一覧の位置を求める（調べたことのある住所は保存した結果を使う）

    戻り値：address, lat, lon, matched, status の表（status が「番地まで一致」の行だけを使うこと）
    """
    cache = load_cache(cache_path)
    known = set(cache["address"])
    todo = [a for a in dict.fromkeys(addresses) if a not in known]

    if todo:
        print(f"国土地理院に問い合わせます：{len(todo)} 件（1件ごとに{WAIT_SECONDS:.0f}秒待つので、約{len(todo) * WAIT_SECONDS / 60:.0f}分）")
        session = requests.Session()
        session.headers["User-Agent"] = USER_AGENT
        new_rows = []
        for i, address in enumerate(todo, start=1):
            try:
                new_rows.append(ask_gsi(address, session))
            except (requests.RequestException, ValueError, KeyError) as error:
                # 失敗した住所は保存しない（次に実行したときにもう一度聞く）
                print(f"  失敗しました（{error.__class__.__name__}）。この住所は次回もう一度問い合わせます")
            if i % 50 == 0:
                print(f"  {i} / {len(todo)} 件")
            time.sleep(WAIT_SECONDS)
        if new_rows:
            cache = pd.concat([cache, pd.DataFrame(new_rows)], ignore_index=True)
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache.to_csv(cache_path, index=False, encoding="utf-8-sig")

    return cache[cache["address"].isin(addresses)].reset_index(drop=True)
