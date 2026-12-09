"""抜き取り表（data/evaluation/cuisine_sample.csv）から、種類の分類の正解率を計算するスクリプト

事前準備：
  python -m scripts.make_cuisine_sample で表を作り、Excelで is_correct 列に「○」か「×」を入れて保存する

実行方法（プロジェクトのフォルダで）:
    python -m scripts.evaluate_cuisine
"""

import math
from pathlib import Path

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parent.parent
SAMPLE = PROJECT_ROOT / "data/evaluation/cuisine_sample.csv"

CORRECT_MARKS = {"○", "〇", "o", "O", "1", "true", "TRUE"}
WRONG_MARKS = {"×", "x", "X", "0", "false", "FALSE"}


def confidence_interval(correct: int, total: int) -> tuple[float, float]:
    """正解率の「95%信頼区間」（ウィルソンの方法）

    100件だけで測った正解率には誤差があるため、本当の正解率がだいたいこの範囲にある、という幅を出す
    """
    if total == 0:
        return 0.0, 0.0
    z = 1.96  # 95% のときの値
    p = correct / total
    center = (p + z**2 / (2 * total)) / (1 + z**2 / total)
    margin = z * math.sqrt(p * (1 - p) / total + z**2 / (4 * total**2)) / (1 + z**2 / total)
    return center - margin, center + margin


def main() -> None:
    sample = pd.read_csv(SAMPLE, encoding="utf-8-sig", dtype=str, keep_default_na=False)
    marks = sample["is_correct"].str.strip()
    judged = sample[marks.isin(CORRECT_MARKS | WRONG_MARKS)].copy()
    judged["ok"] = marks[judged.index].isin(CORRECT_MARKS)

    not_yet = len(sample) - len(judged)
    if not_yet:
        print(f"⚠️ まだ入力されていない行が {not_yet} 件あります（○か×を入れてください）")
    if judged.empty:
        return

    correct = int(judged["ok"].sum())
    low, high = confidence_interval(correct, len(judged))
    print(f"正解率: {correct} / {len(judged)} = {correct / len(judged):.0%}")
    print(f"95%信頼区間: {low:.0%} 〜 {high:.0%}（本当の正解率は、だいたいこの範囲にあると考えられる）")

    print("\n種類ごとの正解率:")
    by_category = judged.groupby("category")["ok"].agg(["sum", "count"])
    by_category["正解率"] = (by_category["sum"] / by_category["count"]).map("{:.0%}".format)
    print(by_category.rename(columns={"sum": "正解", "count": "件数"}).to_string())

    wrong = judged[~judged["ok"]]
    if not wrong.empty:
        print("\n間違っていた店（推測 → 正しい種類）:")
        for _, row in wrong.iterrows():
            print(f"  {row['name']}：{row['category']} → {row['correct_category'] or '（未記入）'}  {row['memo']}")


if __name__ == "__main__":
    main()
