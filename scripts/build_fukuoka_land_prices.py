"""福岡市の土地の値段（地価公示・都道府県地価調査）のデータを作るスクリプト（元データを更新したときに実行する）

事前準備：
  国土交通省「国土数値情報」から、福岡県（40）のZIPをダウンロードし、次の場所に置く（解凍は不要）
      data/raw/land_price/L01-26_40_GML.zip   … 地価公示（毎年3月ごろ更新）
      data/raw/land_price/L02-26_40_GML.zip   … 都道府県地価調査（毎年9月ごろ更新）
  新しい年のZIPに入れ替えたら、下の RAW_FILES のファイル名も変える

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_land_prices

結果：data/processed/fukuoka_land_prices.csv ができる
"""

from pathlib import Path

import pandas as pd

from src.data_sources.land_price import read_land_prices

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data/raw/land_price"
RAW_FILES = ["L01-26_40_GML.zip", "L02-26_40_GML.zip"]
OUTPUT = PROJECT_ROOT / "data/processed/fukuoka_land_prices.csv"

# 福岡市の区の市区町村コード → 区の名前
FUKUOKA_WARDS = {
    "40131": "東区",
    "40132": "博多区",
    "40133": "中央区",
    "40134": "南区",
    "40135": "西区",
    "40136": "城南区",
    "40137": "早良区",
}


def main() -> None:
    prices = pd.concat([read_land_prices(RAW_DIR / name) for name in RAW_FILES], ignore_index=True)
    fukuoka = prices[prices["city_code"].isin(FUKUOKA_WARDS)].copy()
    fukuoka.insert(0, "area", fukuoka["city_code"].map(FUKUOKA_WARDS))
    fukuoka = fukuoka.sort_values(["use", "price"], ascending=[True, False])

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    fukuoka.to_csv(OUTPUT, index=False, encoding="utf-8-sig")
    print(f"保存しました: {OUTPUT}（{len(fukuoka)} 地点）")
    print(fukuoka.groupby(["source", "use"]).size().to_string())


if __name__ == "__main__":
    main()
