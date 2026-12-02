"""地域メッシュ・コードを、緯度・経度に変換する

地域メッシュは、日本全国を緯度・経度で区切ったマス目です。
コードの桁ごとに、だんだん細かい区画を表しています。

    例：5030337612（10桁 = 5次メッシュ = 250m四方）
        5030       … 1次メッシュ（約80km四方）
            33     … 2次メッシュ（約10km四方）
              76   … 3次メッシュ（約1km四方）
                1  … 4次メッシュ（約500m四方）
                 2 … 5次メッシュ（約250m四方）
"""

# 各段階のマス目の大きさ（緯度・経度の幅を「秒」で表したもの）
LAT_SIZE_SECONDS = {8: 30, 9: 15, 10: 7.5}
LON_SIZE_SECONDS = {8: 45, 9: 22.5, 10: 11.25}


def mesh_to_center(mesh_code: str) -> tuple[float, float]:
    """メッシュ・コード（8〜10桁）から、マスの中心の (緯度, 経度) を返す"""
    code = str(mesh_code)

    # 1次メッシュ：最初の2桁 = 緯度×1.5、次の2桁 = 経度−100
    lat = int(code[0:2]) / 1.5
    lon = int(code[2:4]) + 100

    # 2次メッシュ：1次を縦横8等分（緯度5分、経度7分30秒ずつ）
    lat += int(code[4]) * 5 / 60
    lon += int(code[5]) * 7.5 / 60

    # 3次メッシュ：2次を縦横10等分（緯度30秒、経度45秒ずつ）
    lat += int(code[6]) * 30 / 3600
    lon += int(code[7]) * 45 / 3600

    # 4次・5次メッシュ：1つ上のマスを縦横2等分（1=南西, 2=南東, 3=北西, 4=北東）
    for digit_position in (8, 9):  # 9桁目、10桁目
        if len(code) > digit_position:
            quarter = int(code[digit_position]) - 1
            level = digit_position + 1  # この桁で表されるマスのコードの桁数
            lat += (quarter // 2) * LAT_SIZE_SECONDS[level] / 3600
            lon += (quarter % 2) * LON_SIZE_SECONDS[level] / 3600

    # ここまでで「マスの南西の角」なので、半マス分ずらして中心にする
    lat += LAT_SIZE_SECONDS[len(code)] / 2 / 3600
    lon += LON_SIZE_SECONDS[len(code)] / 2 / 3600

    return lat, lon


def mesh_polygon(mesh_code: str) -> list[list[float]]:
    """メッシュの四角形の4つの角を [[経度, 緯度], ...] の形で返す（地図にマスを描くため）"""
    code = str(mesh_code)
    lat, lon = mesh_to_center(code)
    half_lat = LAT_SIZE_SECONDS[len(code)] / 2 / 3600
    half_lon = LON_SIZE_SECONDS[len(code)] / 2 / 3600
    return [
        [lon - half_lon, lat - half_lat],  # 南西
        [lon + half_lon, lat - half_lat],  # 南東
        [lon + half_lon, lat + half_lat],  # 北東
        [lon - half_lon, lat + half_lat],  # 北西
    ]
