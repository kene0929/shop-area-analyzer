"""道路交通センサスの区間を、OpenStreetMap（OSM）の道路と照合して、地図上の位置を決める

センサスの区間は「国道202号の、国道3号との交差点から博多停車場線との交差点まで（0.6km）」
のように書かれていて、緯度・経度がありません。そこで、次の手順で位置を決めます。

1. OSMから、その国道（例：ref=202）の線だけを集めて「道路のつながり（グラフ）」を作る
2. 区間の両端の交差道路（例：博多停車場線）をOSMで探し、国道と交わる点を「候補」にする
3. 候補の中から、「候補どうしの道のりが、センサスの区間の長さとほぼ同じになる」組み合わせを選ぶ
   （= 位置が確定した点。「アンカー」と呼ぶ）
4. アンカーの間は、センサスの区間の長さの比率で線を切り分ける

立体交差（都市高速など）や、OSMに名前が入っていない市道との交差点は見つからないことがあります。
その場合は、区間の長さだけを手がかりに位置を決めます（status 列で区別）。
"""

import heapq
import math
import re
import unicodedata
from collections import defaultdict

import pandas as pd

EARTH_RADIUS_M = 6_371_000
NEAR_M = 25  # 交差道路の点が、国道からこの距離以内なら「交わっている」とみなす（交差点の点がずれている場合のため）
SKIP_PENALTY_M = 150  # 交差点の位置を決めずに飛ばすときのペナルティ（メートル）
MAX_ERROR_RATIO = 0.5  # 道のりとセンサスの長さの差が、この割合を超える組み合わせは採用しない
MIN_ERROR_M = 300  # 短い区間で、上の割合が厳しくなりすぎないようにする最小の許容差

# OSMの道路名で、国道の「今の道」と「バイパス」を見分けるためのキーワード
BYPASS_KEYWORDS = ["バイパス", "外環状", "有料道路"]
NAME_TAGS = ["name", "name:ja", "official_name", "official_name:ja", "alt_name", "alt_name:ja"]

Point = tuple[float, float]  # (経度, 緯度)


# ---------------------------------------------------------------------------
# 距離の計算
# ---------------------------------------------------------------------------
def distance_m(a: Point, b: Point) -> float:
    """2点間の距離（メートル）。市内くらいの範囲なら、地球を平らとみなした計算で十分正確"""
    lat = math.radians((a[1] + b[1]) / 2)
    dx = math.radians(b[0] - a[0]) * math.cos(lat)
    dy = math.radians(b[1] - a[1])
    return EARTH_RADIUS_M * math.hypot(dx, dy)


def line_length_m(points: list[Point]) -> float:
    """線（点の並び）の長さ（メートル）"""
    return sum(distance_m(a, b) for a, b in zip(points, points[1:]))


def cut_line(points: list[Point], start_m: float, end_m: float) -> list[Point]:
    """線の、始まりから start_m 〜 end_m メートルの部分を切り出す"""
    result: list[Point] = []
    walked = 0.0
    for a, b in zip(points, points[1:]):
        seg = distance_m(a, b)
        if seg == 0:
            continue
        seg_start, seg_end = walked, walked + seg
        if seg_end >= start_m and seg_start <= end_m:
            t0 = max(0.0, (start_m - seg_start) / seg)
            t1 = min(1.0, (end_m - seg_start) / seg)
            p0 = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0)
            p1 = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
            if not result:
                result.append(p0)
            result.append(p1)
        walked = seg_end
    return result


def sample_points(points: list[Point], step_m: float) -> list[Point]:
    """線の上に、step_m メートルおきに点を取る（メッシュに変換するため）"""
    total = line_length_m(points)
    if total == 0:
        return points[:1]
    samples = []
    distance = 0.0
    while distance <= total:
        cut = cut_line(points, distance, distance)
        if cut:
            samples.append(cut[0])
        distance += step_m
    samples.append(points[-1])
    return samples


# ---------------------------------------------------------------------------
# OSMの道路
# ---------------------------------------------------------------------------
def way_points(way: dict) -> list[Point]:
    """OSMの道路（way）の点の並び。同じ交差点の点は同じ座標になるよう、小数7桁にそろえる"""
    return [(round(p["lon"], 7), round(p["lat"], 7)) for p in way["geometry"]]


def way_refs(way: dict) -> list[str]:
    """道路の番号（例："3;202" → ["3", "202"]）"""
    return [r.strip() for r in way["tags"].get("ref", "").split(";") if r.strip()]


def is_bypass(way: dict) -> bool:
    name = way["tags"].get("name", "")
    return any(keyword in name for keyword in BYPASS_KEYWORDS)


def route_ways(ways: list[dict], route_no: str, alignment: str) -> list[dict]:
    """国道の番号と「今の道／バイパス」の区別から、使うOSMの道路を選ぶ

    alignment：センサスの現道旧道区分（3 = 新道＝バイパスなど、それ以外 = 今の道）
    ランプ（_link）は、本線ではないので使わない
    """
    selected = []
    for way in ways:
        highway = way["tags"].get("highway", "")
        if highway.endswith("_link") or route_no not in way_refs(way):
            continue
        if (alignment == "3") == is_bypass(way):
            selected.append(way)
    return selected


class RoadGraph:
    """道路のつながり（点と点を線でつないだもの）。最短の道のりを計算できる"""

    def __init__(self, ways: list[dict]):
        self.edges: dict[Point, list[tuple[Point, float]]] = defaultdict(list)
        for way in ways:
            pts = way_points(way)
            for a, b in zip(pts, pts[1:]):
                d = distance_m(a, b)
                # 一方通行でも、位置を決めるだけなので両方向につなぐ
                self.edges[a].append((b, d))
                self.edges[b].append((a, d))
        self.nodes = list(self.edges)
        # 近くの点をすばやく探すための「マス目」（約100m四方ごとに点を分けておく）
        self.grid: dict[tuple[int, int], list[Point]] = defaultdict(list)
        for node in self.nodes:
            self.grid[_cell(node)].append(node)

    def nearest(self, point: Point) -> tuple[Point | None, float]:
        """point に一番近い点と、その距離（周りのマス目だけを調べる）"""
        cx, cy = _cell(point)
        best, best_d = None, math.inf
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for node in self.grid.get((cx + dx, cy + dy), []):
                    d = distance_m(node, point)
                    if d < best_d:
                        best, best_d = node, d
        return best, best_d

    def shortest(self, start: Point) -> tuple[dict[Point, float], dict[Point, Point]]:
        """start から各点までの最短の道のり（ダイクストラ法）と、たどってきた1つ前の点"""
        dist = {start: 0.0}
        prev: dict[Point, Point] = {}
        queue = [(0.0, start)]
        while queue:
            d, node = heapq.heappop(queue)
            if d > dist.get(node, math.inf):
                continue
            for nxt, w in self.edges[node]:
                nd = d + w
                if nd < dist.get(nxt, math.inf):
                    dist[nxt] = nd
                    prev[nxt] = node
                    heapq.heappush(queue, (nd, nxt))
        return dist, prev


def _cell(point: Point) -> tuple[int, int]:
    """点が入るマス目の番号（経度・緯度を 0.001度 ≒ 100m ごとに区切る）"""
    return int(point[0] * 1000), int(point[1] * 1000)


def path_to(prev: dict[Point, Point], start: Point, goal: Point) -> list[Point]:
    """shortest() の結果から、start → goal の点の並びを作る"""
    path = [goal]
    while path[-1] != start:
        path.append(prev[path[-1]])
    return path[::-1]


# ---------------------------------------------------------------------------
# 交差道路の候補
# ---------------------------------------------------------------------------
def cross_road_key(name: str) -> tuple[str, str]:
    """センサスの交差道路名から、OSMで探すための (種類, キー) を作る

    - 「一般国道3号」→ ("ref", "3")
    - 「千早土井線（福岡市道）」→ ("name", "千早土井線")
    - 「上牟田清水線1号線」→ ("name", "上牟田清水線")
    - 区の境・名前のない市道・都市高速（立体交差）→ ("", "")（探さない）
    """
    name = unicodedata.normalize("NFKC", name or "")
    national = re.fullmatch(r"一般国道(\d+)号", name)
    if national:
        return "ref", national.group(1)
    if not name or "境" in name or name in ("福岡市道", "市道") or "高速" in name or "自動車道" in name:
        return "", ""
    name = re.sub(r"[（(].*?[）)]", "", name)  # かっこの中（福岡市道など）を取る
    name = re.sub(r"\d+号線$", "", name)  # 「1号線」などの枝番を取る
    return "name", name


def cross_points(ways: list[dict], key: tuple[str, str]) -> list[Point]:
    """交差道路のOSMの点をすべて集める"""
    kind, value = key
    points: list[Point] = []
    for way in ways:
        if kind == "ref" and value in way_refs(way):
            points += way_points(way)
        elif kind == "name" and any(value in way["tags"].get(tag, "") for tag in NAME_TAGS):
            points += way_points(way)
    return points


def candidate_nodes(graph: RoadGraph, points: list[Point]) -> list[Point]:
    """交差道路の点のうち、国道と交わる（同じ点、または NEAR_M 以内）国道側の点を候補にする"""
    if not points:
        return []
    node_set = set(graph.nodes)
    exact = {p for p in points if p in node_set}
    if exact:
        return list(exact)
    near = set()
    for p in points:
        best, d = graph.nearest(p)
        if best is not None and d <= NEAR_M:
            near.add(best)
    return list(near)


def thin_candidates(nodes: list[Point], min_gap_m: float = 40) -> list[Point]:
    """同じ交差点の中の、すぐ近くにある候補をまとめる（計算を軽くするため）"""
    kept: list[Point] = []
    for n in nodes:
        if all(distance_m(n, k) > min_gap_m for k in kept):
            kept.append(n)
    return kept


# ---------------------------------------------------------------------------
# 区間のまとまり（チェーン）ごとの照合
# ---------------------------------------------------------------------------
def split_chains(sections: pd.DataFrame) -> list[pd.DataFrame]:
    """路線・現道/バイパスごとに、つながっている区間のまとまり（チェーン）に分ける

    前の区間の終点側と、次の区間の起点側の名前が違うところ（市外に出て戻ってくるところなど）で分ける
    """
    chains = []
    for _, group in sections.groupby(["route_no", "alignment"], sort=False):
        group = group.sort_values("section_id")
        current = [group.iloc[0]]
        for prev, row in zip(group.iloc[:-1].itertuples(), group.iloc[1:].itertuples()):
            if prev.end_cross != row.start_cross:
                chains.append(pd.DataFrame(current))
                current = []
            current.append(group.loc[row.Index])
        chains.append(pd.DataFrame(current))
    return chains


def match_chain(chain: pd.DataFrame, all_ways: list[dict]) -> list[dict]:
    """1つのチェーンの区間に、位置（点の並び）と照合の状態を付けて返す"""
    first = chain.iloc[0]
    graph = RoadGraph(route_ways(all_ways, first["route_no"], first["alignment"]))
    lengths_m = (chain["length_km"].fillna(0) * 1000).tolist()
    n = len(lengths_m)
    if not graph.nodes:
        return [_result(row, [], "OSMに道路なし") for _, row in chain.iterrows()]

    # 区間の境目（n+1か所）の名前と、交差点の候補
    boundary_names = [first["start_cross"]] + chain["end_cross"].tolist()
    candidates = [
        thin_candidates(candidate_nodes(graph, cross_points(all_ways, cross_road_key(name))))
        for name in boundary_names
    ]
    cumulative = [0.0]
    for length in lengths_m:
        cumulative.append(cumulative[-1] + length)

    # 候補ごとの最短の道のりを、あらかじめ計算しておく
    shortest = {node: graph.shortest(node) for cands in candidates for node in cands}

    # 動的計画法：どの境目のどの候補を「アンカー」にすると、道のりとセンサスの長さの差が一番小さいか
    # best[(境目の番号, 候補)] = (それまでの合計コスト, 1つ前のアンカー)
    best: dict[tuple[int, Point], tuple[float, tuple[int, Point] | None]] = {}
    for j in range(n + 1):
        for node in candidates[j]:
            options = [(SKIP_PENALTY_M * j, None)]  # これが最初のアンカー
            for (i, prev_node), (cost, _) in best.items():
                if i >= j:
                    continue
                census = cumulative[j] - cumulative[i]
                road = shortest[prev_node][0].get(node, math.inf)
                error = abs(road - census)
                if error > max(MIN_ERROR_M, census * MAX_ERROR_RATIO):
                    continue
                options.append((cost + error + SKIP_PENALTY_M * (j - i - 1), (i, prev_node)))
            best[(j, node)] = min(options, key=lambda o: o[0])

    if not best:
        return [_result(row, [], "交差点が見つからない") for _, row in chain.iterrows()]

    # 最後に、アンカーより後ろの境目を飛ばした分のペナルティを足して、一番よい終わり方を選ぶ
    end_key = min(best, key=lambda k: best[k][0] + SKIP_PENALTY_M * (n - k[0]))
    anchors = []
    key: tuple[int, Point] | None = end_key
    while key is not None:
        anchors.append(key)
        key = best[key][1]
    anchors.reverse()

    # 区間ごとの線を作る
    geometries: list[list[Point]] = [[] for _ in range(n)]
    status = ["長さから推定"] * n
    # 交差点と交差点の間の「OSMの道のり ÷ センサスの長さ」（1に近いほど、照合が正しい）
    ratios: list[float | None] = [None] * n

    def assign(path: list[Point], first_section: int, last_section: int, census_start: float) -> None:
        """path（点の並び）を、区間の長さの比率で切り分けて、各区間に割り当てる"""
        road_len = line_length_m(path)
        census_len = cumulative[last_section + 1] - census_start
        scale = road_len / census_len if census_len > 0 else 1.0
        for s in range(first_section, last_section + 1):
            a = (cumulative[s] - census_start) * scale
            b = (cumulative[s + 1] - census_start) * scale
            geometries[s] = cut_line(path, a, b)
            ratios[s] = round(scale, 2)

    # アンカーとアンカーの間
    for (i, node_i), (j, node_j) in zip(anchors, anchors[1:]):
        path = path_to(shortest[node_i][1], node_i, node_j)
        assign(path, i, j - 1, cumulative[i])
        for s in range(i, j):
            status[s] = "交差点で確定" if j - i == 1 else "交差点の間を長さで按分"

    # 最初のアンカーより前と、最後のアンカーより後ろ（アンカーから外向きに、長さの分だけ伸ばす）
    first_i, first_node = anchors[0]
    last_j, last_node = anchors[-1]
    toward_inside = anchors[1][1] if len(anchors) > 1 else None
    if first_i > 0:
        path = _extend(graph, shortest[first_node], first_node, cumulative[first_i], toward_inside)
        if path:
            assign(path[::-1], 0, first_i - 1, 0.0)
    if last_j < n:
        toward_inside = anchors[-2][1] if len(anchors) > 1 else (geometries[0][0] if geometries[0] else None)
        path = _extend(graph, shortest[last_node], last_node, cumulative[n] - cumulative[last_j], toward_inside)
        if path:
            assign(path, last_j, n - 1, cumulative[last_j])

    results = []
    for k, (_, row) in enumerate(chain.iterrows()):
        result = _result(row, geometries[k], status[k] if geometries[k] else "位置を決められない")
        # 長さだけで伸ばした区間は、比率が必ず1になるので記録しない
        result["length_ratio"] = ratios[k] if status[k] != "長さから推定" else None
        results.append(result)
    return results


def _extend(graph, shortest_from_anchor, anchor, length_m, inside_point):
    """アンカーから、inside_point と反対の向きに、length_m くらい進んだところまでの道を返す"""
    dist, prev = shortest_from_anchor
    inside_dist = None
    if inside_point is not None:
        inside_dist, _ = graph.shortest(inside_point) if inside_point in graph.edges else ({}, {})
    best_node, best_error = None, math.inf
    for node, d in dist.items():
        if inside_dist is not None and inside_dist.get(node, math.inf) <= inside_dist.get(anchor, 0):
            continue  # 内側（もう一方のアンカーの方）に戻る道は使わない
        error = abs(d - length_m)
        if error < best_error:
            best_node, best_error = node, error
    if best_node is None or best_node == anchor:
        return None
    return path_to(prev, anchor, best_node)


def _result(row: pd.Series, geometry: list[Point], status: str) -> dict:
    return {**row.to_dict(), "geometry": geometry, "status": status, "length_ratio": None,
            "matched_length_m": round(line_length_m(geometry)) if geometry else 0}


def match_sections(sections: pd.DataFrame, osm_ways: list[dict]) -> pd.DataFrame:
    """すべての区間をOSMの道路と照合する"""
    results = []
    for chain in split_chains(sections):
        results += match_chain(chain, osm_ways)
    return pd.DataFrame(results)
