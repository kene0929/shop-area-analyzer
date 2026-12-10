"""駅からの徒歩圏（徒歩◯分以内）にある店を数える

徒歩の時間は、不動産広告のルール（徒歩1分 = 80m）で距離に直します。
⚠️ 距離は「まっすぐ測った距離（直線距離）」です。実際の道は曲がっているので、
   実際に歩く時間は、ここで計算した時間より長くなります（目安として使う）。
"""

import numpy as np
import pandas as pd

WALK_METERS_PER_MINUTE = 80  # 徒歩1分 = 80m
EARTH_RADIUS_M = 6_371_000  # 地球の半径（メートル）


def walk_radius_m(minutes: int) -> int:
    """徒歩◯分を、距離（メートル）に直す"""
    return minutes * WALK_METERS_PER_MINUTE


def distance_m(lat: float, lon: float, lats: pd.Series, lons: pd.Series) -> np.ndarray:
    """1つの地点から、たくさんの地点までの直線距離（メートル）をまとめて計算する

    市内くらいの狭い範囲なら、地球を平らとみなした計算（正距円筒図法の近似）で十分正確です。
    経度1度の長さは緯度によって変わる（北に行くほど短い）ので、cos(緯度) を掛けて補正します。
    """
    lat_rad = np.radians(lat)
    dy = np.radians(np.asarray(lats) - lat)
    dx = np.radians(np.asarray(lons) - lon) * np.cos(lat_rad)
    return EARTH_RADIUS_M * np.sqrt(dx**2 + dy**2)


def shops_near_station(shops: pd.DataFrame, station: pd.Series, minutes: int) -> pd.DataFrame:
    """駅から徒歩◯分以内（直線距離）にある店だけを返す（distance_m 列を追加）"""
    distances = distance_m(station["lat"], station["lon"], shops["lat"], shops["lon"])
    near = shops.assign(distance_m=distances)
    return near[near["distance_m"] <= walk_radius_m(minutes)]


def count_shops_by_station_and_group(
    stations: pd.DataFrame, shops: pd.DataFrame, minutes: int, group_column: str, groups: list[str]
) -> pd.DataFrame:
    """駅ごと・ジャンルごとに、徒歩◯分以内にある店の数を数える

    group_column : ジャンルの列（major / category / chain）
    groups       : 数えるジャンルの名前（この順番で列を作る）
    戻り値       : 駅ごとに1行。shop_count（合計）と、ジャンルごとの店舗数の列を持つ

    1つの店が2つの駅の徒歩圏に入っている場合は、両方の駅で数えます。
    """
    radius = walk_radius_m(minutes)
    rows = []
    for lat, lon in zip(stations["lat"], stations["lon"]):
        near = distance_m(lat, lon, shops["lat"], shops["lon"]) <= radius
        counts = shops.loc[near, group_column].value_counts()
        rows.append({"shop_count": int(near.sum()), **{g: int(counts.get(g, 0)) for g in groups}})
    return pd.concat([stations.reset_index(drop=True), pd.DataFrame(rows)], axis=1)


# ---------------------------------------------------------------------------
# 徒歩圏が市の外にかかる駅（市外の店はデータにないので、店の数が少なく出る）
# ---------------------------------------------------------------------------
BORDER_SHARE = 0.15  # 徒歩圏に住む人のうち、この割合以上が隣の市町村にかかるマスに住んでいたら「市の境の駅」とする


def border_towns(
    station: pd.Series,
    meshes: pd.DataFrame,
    mesh_towns: dict[str, set[str]],
    minutes: int,
) -> list[str]:
    """駅の徒歩圏が大きくかかっている、福岡市以外の市町村の名前を返す（多い順）

    station    : 駅（lat, lon 列）
    meshes     : 人が住んでいる250mメッシュ（mesh_code, total, lat, lon 列）。市の外のメッシュも含める
    mesh_towns : 3次メッシュ（8桁）→ そのマスにかかる、福岡市以外の市町村名の集合
    minutes    : 徒歩◯分

    ⚠️ 市町村の判定は3次メッシュ（約1km四方）単位なので、市の境にかかるマスの人は
       全員を「隣の市町村にかかる人」として数える（多めに判定する）。
    """
    near = meshes[distance_m(station["lat"], station["lon"], meshes["lat"], meshes["lon"]) <= walk_radius_m(minutes)]
    total = near["total"].sum()
    if total == 0:
        return []
    touching: dict[str, int] = {}
    for code, people in zip(near["mesh_code"], near["total"]):
        for town in mesh_towns.get(code[:8], set()):
            touching[town] = touching.get(town, 0) + people
    return [town for town, people in sorted(touching.items(), key=lambda t: -t[1]) if people / total >= BORDER_SHARE]
