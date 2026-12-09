"""種類の分類の正解率を測るための「抜き取り表」を作るスクリプト

店名から推測した種類（category）が正しいかを、人が確認するための表を作ります。
地図に表示する飲食店（「小売・施設」「不明」「仮設・移動」以外）から、無作為に100件を選びます。

実行方法（プロジェクトのフォルダで）:
    python -m scripts.make_cuisine_sample

結果：data/evaluation/cuisine_sample.csv ができる
  → Excelで開き、is_correct 列に「○」か「×」を入れる（×なら correct_category 列に正しい種類を書く）
  → 入力が終わったら python -m scripts.evaluate_cuisine で正解率を計算する

※同じ100件を選び直せるように、乱数の種（RANDOM_SEED）を固定しています。
※すでに入力済みの表がある場合は、上書きしないように止まります。
"""

from pathlib import Path

import pandas as pd

from src.analysis.cuisine import MAJOR_GROUPS, UNKNOWN

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RESTAURANTS = PROJECT_ROOT / "data/processed/fukuoka_restaurants.csv"
OUTPUT = PROJECT_ROOT / "data/evaluation/cuisine_sample.csv"

SAMPLE_SIZE = 100
RANDOM_SEED = 42  # 乱数の種。同じ数字なら、何回実行しても同じ100件が選ばれる
EXCLUDED_MAJORS = ["小売・施設", UNKNOWN]  # 地図の「すべて（飲食店）」に出さない大分類は対象外


def main() -> None:
    if OUTPUT.exists():
        raise SystemExit(f"すでに {OUTPUT} があります。入力した内容を消さないよう、作り直す場合は先に手で削除してください。")

    df = pd.read_csv(RESTAURANTS, encoding="utf-8-sig", dtype={"permit_no": str})
    target = df[df["major"].notna() & ~df["major"].isin(EXCLUDED_MAJORS)]
    sample = target.sample(n=SAMPLE_SIZE, random_state=RANDOM_SEED).sort_values("category")

    table = sample[["permit_no", "name", "style", "area", "category", "chain"]].copy()
    table["is_correct"] = ""        # 推測が正しければ「○」、間違っていれば「×」
    table["correct_category"] = ""  # ×のとき、正しい種類（中分類の名前。わからなければ「不明」）
    table["memo"] = ""              # 調べたこと・迷った理由など（自由に書く）

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    table.to_csv(OUTPUT, index=False, encoding="utf-8-sig")

    print(f"保存しました: {OUTPUT}")
    print(f"対象の店: {len(target):,} 店 → そのうち {SAMPLE_SIZE} 件を無作為に選びました")
    print("選ばれた件数（種類ごと）:")
    print(sample["category"].value_counts().to_string())
    print("\n中分類の名前の一覧（correct_category に書くとき用）:")
    print("、".join(c for groups in MAJOR_GROUPS.values() for c in groups))


if __name__ == "__main__":
    main()
