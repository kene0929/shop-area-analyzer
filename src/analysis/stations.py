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
