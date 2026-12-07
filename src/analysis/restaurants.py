"""飲食店データの絞り込みと、地図の色分けを決める処理

地図は「選んだ階層の1つ下」で色分けします。
- 大分類を選ばない     → 大分類で色分け（例：麺類、和食、カフェ…）
- 大分類だけ選ぶ       → 中分類で色分け（例：麺類 → ラーメン、うどん・そば）
- 中分類まで選ぶ       → 小分類で色分け（例：うどん・そば → ウエスト、丸亀製麺…、その他）
こうすると、どの段階でも色の数が多くなりすぎず、見分けやすくなります。
"""

import pandas as pd

from src.analysis.cuisine import CHAINS, MAJOR_GROUPS, OTHER_CHAIN, UNKNOWN

ALL = "すべて"
ALL_RESTAURANTS = "すべて（飲食店）"

# 「すべて（飲食店）」に含めない大分類（競合の飲食店とは性格が違うもの、種類がわからないもの）
EXCLUDED_FROM_ALL = ["小売・施設", UNKNOWN]

# 色の一覧（隣どうしが見分けやすい色を順番に並べたもの）
PALETTE = [
    [31, 119, 180],   # 青
    [255, 127, 14],   # オレンジ
    [44, 160, 44],    # 緑
    [214, 39, 40],    # 赤
    [148, 103, 189],  # 紫
    [140, 86, 75],    # 茶
    [227, 119, 194],  # ピンク
    [188, 189, 34],   # 黄緑
    [23, 190, 207],   # 水色
    [255, 187, 120],  # 薄いオレンジ
    [152, 223, 138],  # 薄い緑
]
GRAY = [150, 150, 150]  # 「その他」「不明」は目立たないように灰色にする


def major_options() -> list[str]:
    """大分類のプルダウンの選択肢"""
    return [ALL_RESTAURANTS, *MAJOR_GROUPS]


def category_options(major: str) -> list[str]:
    """中分類のプルダウンの選択肢（大分類によって変わる）"""
    if major == ALL_RESTAURANTS:
        return [ALL]
    return [ALL, *MAJOR_GROUPS[major]]


def filter_shops(
    df: pd.DataFrame, major: str, category: str, include_unknown: bool = False
) -> tuple[pd.DataFrame, str]:
    """選んだ分類の店だけに絞り込み、(絞り込んだデータ, 色分けに使う列名) を返す

    include_unknown : 「すべて（飲食店）」のときに、種類が「不明」の店も含めるか
    """
    if major == ALL_RESTAURANTS:
        excluded = [m for m in EXCLUDED_FROM_ALL if not (include_unknown and m == UNKNOWN)]
        shops = df[df["major"].notna() & ~df["major"].isin(excluded)]
        return shops, "major"

    shops = df[df["major"] == major]
    # 中分類が1つしかない大分類（例：カフェ）は、中分類まで選んだのと同じに扱う
    if category == ALL and len(MAJOR_GROUPS[major]) == 1:
        category = MAJOR_GROUPS[major][0]
    if category == ALL:
        return shops, "category"
    return shops[shops["category"] == category], "chain"


def color_order(color_column: str, major: str, category: str, include_unknown: bool = False) -> list[str]:
    """色分けする分類名を、凡例に並べる順番で返す"""
    if color_column == "major":
        names = [m for m in MAJOR_GROUPS if m not in EXCLUDED_FROM_ALL]
        return [*names, UNKNOWN] if include_unknown else names  # 「不明」は灰色なので最後に置く
    if color_column == "category":
        return MAJOR_GROUPS[major]
    if category == ALL:  # 中分類が1つしかない大分類
        category = MAJOR_GROUPS[major][0]
    return [*CHAINS.get(category, {}), OTHER_CHAIN]


def assign_colors(names: list[str]) -> dict[str, list[int]]:
    """分類名ごとに色を割り当てる（「その他」「不明」は灰色）"""
    colors = {}
    palette = iter(PALETTE)
    for name in names:
        colors[name] = GRAY if name in (OTHER_CHAIN, UNKNOWN) else next(palette, GRAY)
    return colors
