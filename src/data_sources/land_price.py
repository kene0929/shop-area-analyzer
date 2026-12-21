"""土地の値段（地価公示・都道府県地価調査）を扱う

出典：「国土数値情報（地価公示データ）」（国土交通省）
      https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L01-2026.html
      「国土数値情報（都道府県地価調査データ）」（国土交通省）
      https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L02-2026.html
ライセンス：CC BY 4.0（出典とライセンスを書けば、加工・商用利用できる）

2つの違い
- 地価公示：国（土地鑑定委員会）が調べる。毎年1月1日時点、3月ごろ公表。都市部に地点が多い
- 地価調査：都道府県が調べる。毎年7月1日時点、9月ごろ公表。地方の地点も多い
  → 時点が半年ずれていて、調べる地点も違うので、両方使うと地点が約2倍になる

2つは項目の番号（L01_008 と L02_006 など）や、林地の用途コードが違う。
このファイルで「共通の形」（COLUMNS）にそろえるので、あとの処理は出典を気にしなくてよい。
全国に広げるときは、都道府県ごとのZIPを read_land_prices() に渡すだけでよい。

⚠️ 地価は土地の値段で、家賃（テナントの賃料）そのものではない。「このあたりは高め・安め」の目安として使う。
"""

import json
import re
import zipfile
from pathlib import Path

import pandas as pd

# 共通の形の列
COLUMNS = [
    "source",  # 地価公示 / 地価調査
    "as_of",  # 価格の時点（例：2026-01-01）
    "point_id",  # 標準地・基準地番号（例：福岡中央5-2）
    "city_code",  # 市区町村コード（5桁）
    "use",  # 商業地 / 住宅地 / 工業地 / 宅地見込地 / 林地
    "price",  # 1㎡あたりの価格（円）
    "change",  # 前の年からの変動率（%）
    "address",  # 所在と地番（例：福岡市中央区天神２丁目１番１）
    "station",  # 最寄り駅
    "station_m",  # 最寄り駅までの道のり（m）
    "lat",
    "lon",
]

# 用途区分のコード → 名前（林地だけ2つで番号が違う）
_COMMON_USES = {"000": "住宅地", "003": "宅地見込地", "005": "商業地", "009": "工業地"}

# 出典ごとの項目の番号
_SPECS = {
    "L01": {
        "source": "地価公示",
        "month_day": "01-01",
        "uses": {**_COMMON_USES, "013": "林地"},
        "use": "L01_002",
        "serial": "L01_003",
        "year": "L01_007",
        "price": "L01_008",
        "change": "L01_009",
        "city_code": "L01_001",
        "place_name": "L01_024",
        "lot": "L01_025",
        "residence": "L01_026",
        "station": "L01_048",
        "station_m": "L01_050",
    },
    "L02": {
        "source": "地価調査",
        "month_day": "07-01",
        "uses": {**_COMMON_USES, "020": "林地"},
        "use": "L02_001",
        "serial": "L02_002",
        "year": "L02_005",
        "price": "L02_006",
        "change": "L02_007",
        "city_code": "L02_020",
        "place_name": "L02_021",
        "lot": "L02_022",
        "residence": "L02_023",
        "station": "L02_045",
        "station_m": "L02_046",
    },
}


def _text(value) -> str:
    """空や「_」（該当なし）を空文字にし、全角の空白を半角にする"""
    if value is None:
        return ""
    text = str(value).replace("\u3000", " ").strip()
    return "" if text in ("_", "nan") else text


def point_id(place_name: str, use_code: str, serial: str) -> str:
    """公表されている番号の書き方にする：住宅地は「福岡中央-3」、商業地は「福岡中央5-2」"""
    use_number = "" if use_code == "000" else str(int(use_code))
    return f"{place_name}{use_number}-{int(serial)}"


def read_land_prices(zip_path: Path) -> pd.DataFrame:
    """地価公示（L01）・地価調査（L02）のZIPの中のGeoJSONを読み、共通の形の表にする"""
    kind = zip_path.name[:3]  # ファイル名の先頭（L01 / L02）で見分ける
    spec = _SPECS[kind]
    with zipfile.ZipFile(zip_path) as z:
        name = next(n for n in z.namelist() if n.endswith(".geojson"))
        features = json.loads(z.read(name))["features"]

    rows = []
    for feature in features:
        p = feature["properties"]
        use_code = _text(p[spec["use"]])
        lon, lat = feature["geometry"]["coordinates"]
        # 住所の先頭の都道府県名は省く（区の名前から始まるほうが画面で読みやすい）
        lot = re.sub(r"^\S+?[都道府県] ", "", _text(p[spec["lot"]]))
        change = p.get(spec["change"])
        rows.append(
            {
                "source": spec["source"],
                "as_of": f"{p[spec['year']]}-{spec['month_day']}",
                "point_id": point_id(_text(p[spec["place_name"]]), use_code, _text(p[spec["serial"]])),
                "city_code": _text(p[spec["city_code"]]),
                "use": spec["uses"].get(use_code, "その他"),
                "price": int(p[spec["price"]]),
                "change": None if change is None else float(change),
                "address": lot or _text(p[spec["residence"]]),
                "station": _text(p[spec["station"]]),
                "station_m": p.get(spec["station_m"]),
                "lat": float(lat),
                "lon": float(lon),
            }
        )
    return pd.DataFrame(rows, columns=COLUMNS)
