"use client";

/**
 * 商圏レポートの専用ページ（/report/）
 *
 * 上から順に読むだけで分かる1本道の作り：
 *   ① 場所・徒歩◯分・ジャンルを選ぶ
 *   ② 総合スコアと、市内の駅のまわりと比べた「上位◯％」
 *   ③ 小さな地図
 *   ④ 競合・人・駅と交通・地価の詳しい内容（それぞれ最初にひと言の読み方）
 *   ⑤ 注意書きと出典
 *
 * 住所はURLに入れない（アクセスの記録などに住所が残らないように）。
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  busiestTraffic,
  nearestLandPrices,
  nearestStations,
  withCenters,
  type Place,
} from "@/lib/area";
import { loadAppData, type AppData } from "@/lib/data";
import { distanceM } from "@/lib/geo";
import { percent } from "@/lib/households";
import { onPlaceRequest } from "@/lib/place-request";
import {
  assignColors,
  colorOrder,
  filterShops,
  locatedOnly,
  majorOptions,
} from "@/lib/restaurants";
import {
  figuresAt,
  rankStations,
  SCORE_FACTORS,
  scoreArea,
  scoreLabel,
  topPercent,
  type FactorKey,
  type ScoreSources,
} from "@/lib/score";
import AddressSearch from "./AddressSearch";
import { HouseholdBars, LandPriceTable, StationTable } from "./AreaReport";
import StackedBars from "./StackedBars";

const RestaurantMap = dynamic(() => import("./RestaurantMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-neutral-500">
      地図を準備中…
    </div>
  ),
});

const MINUTES = [5, 10, 15];
const NEARBY_M = 3000; // 「近くでスコアが高い駅」の範囲
const EXAMPLES = ["天神", "博多", "大橋", "西新", "薬院", "千早"]; // すぐ試せる駅

export default function ReportView() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<Place | null>(null);
  const [stationName, setStationName] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [major, setMajor] = useState("");

  useEffect(() => {
    loadAppData()
      .then((d) => {
        setData(d);
        setMajor(d.taxonomy.allRestaurants);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const showAddress = (place: Place) => {
    setAddress(place);
    setStationName("");
  };
  // ページの上の検索窓・トップページの検索窓で探した場所を受け取る
  useEffect(() => onPlaceRequest(showAddress), []);

  // 地図や集計に何度も使うものは、データが変わらない限り作り直さない
  const base = useMemo(() => {
    if (!data) return null;
    return {
      meshes: withCenters(data.population),
      trafficMeshes: withCenters(data.traffic),
      commercial: data.landPrices.filter((p) => p.use === "商業地"),
      householdColumns: data.meta.householdGroups.map((g) => g.column),
    };
  }, [data]);

  // 選んだジャンルと徒歩◯分で、比べる相手（市内のすべての駅のまわり）の数字を出す
  const scope = useMemo(() => {
    if (!data || !base || !major) return null;
    const t = data.taxonomy;
    const filtered = filterShops(t, data.shops, major, t.all, false);
    const order = colorOrder(t, filtered.colorColumn, major, t.all, false);
    const src: ScoreSources = {
      shops: locatedOnly(filtered.shops),
      meshes: base.meshes,
      trafficMeshes: base.trafficMeshes,
      stations: data.stations,
      landPrices: base.commercial,
      radiusM: minutes * t.walkMetersPerMinute,
      colorColumn: filtered.colorColumn,
      groups: order,
      otherChain: t.otherChain,
      householdColumns: base.householdColumns,
    };
    const references = data.stations.map((s) => figuresAt(s, src));
    // 駅ごとの総合スコア（おすすめの駅と、順位に使う）
    const stationScores = rankStations(data.stations, references);
    return {
      src,
      order,
      colorMap: assignColors(t, order),
      references,
      stationScores,
    };
  }, [data, base, major, minutes]);

  // 場所：駅を選んでいれば駅、住所で検索していればその場所（地図が毎回動き直さないよう、変わったときだけ作る）
  const place = useMemo<Place | null>(() => {
    const station = data?.stations.find((s) => s.name === stationName);
    return station
      ? { label: `${station.name}駅`, lat: station.lat, lon: station.lon }
      : address;
  }, [data, stationName, address]);

  const report = useMemo(() => {
    if (!data || !base || !scope || !place) return null;
    const figures = figuresAt(place, scope.src);
    const score = scoreArea(figures, scope.references);
    // おすすめの候補：今見ている駅と、徒歩圏が市の外にかかる駅は除く
    // （市外の店と人口はデータにないため、「競合の少なさ」が実際より高く出てしまう）
    const borderKey = `border_${minutes}` as "border_5" | "border_10" | "border_15";
    const others = scope.stationScores.filter(
      (s) => s.station.name !== stationName && !s.station[borderKey],
    );
    return {
      figures,
      score,
      // 市内71駅のまわりの中で何位にあたるか（自分より点が高い駅の数 + 1）
      rank:
        scope.stationScores.filter((s) => s.score.total > score.total).length +
        1,
      topStations: distinctSpots(others, 5),
      // 今の場所から3km以内で、点が高い駅
      // 並びは点の高い順のまま。近い駅どうしは1つにまとめる
      nearbyBetter: distinctSpots(
        others
          .map((s) => ({
            ...s,
            distance: distanceM(place.lat, place.lon, s.station.lat, s.station.lon),
          }))
          .filter((s) => s.distance <= NEARBY_M && s.score.total > score.total),
        3,
      ),
      stations: nearestStations(place, data.stations, 3),
      traffic: busiestTraffic(place, base.trafficMeshes, scope.src.radiusM),
      landPrices: nearestLandPrices(place, base.commercial, "商業地", 3),
      nearbyShops: scope.src.shops.filter((s) => {
        const dLat = (s.lat - place.lat) * 111_000;
        const dLon = (s.lon - place.lon) * 93_000; // 福岡市あたりの経度1度 ≒ 93km（地図に出す店をざっと絞るだけ）
        return dLat * dLat + dLon * dLon <= (scope.src.radiusM * 1.6) ** 2;
      }),
    };
  }, [data, base, scope, place, stationName, minutes]);

  // 市全体の世帯の割合（「平均より多い世帯」のひと言に使う）
  const cityHouseholdShares = useMemo(() => {
    if (!data) return null;
    const total = data.population.reduce((sum, m) => sum + m.households, 0);
    return Object.fromEntries(
      data.meta.householdGroups.map((g) => [
        g.column,
        percent(
          data.population.reduce((sum, m) => sum + m[g.column], 0),
          total,
        ),
      ]),
    );
  }, [data]);

  /** おすすめの駅のレポートに切り替え、ページの上に戻る */
  const pickStation = (name: string) => {
    setStationName(name);
    setAddress(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (error)
    return (
      <p className="text-red-600">データを読み込めませんでした：{error}</p>
    );
  if (!data || !scope)
    return <p className="text-neutral-500">データを読み込んでいます…</p>;

  const t = data.taxonomy;
  const genre = major === t.allRestaurants ? "飲食店（すべて）" : major;
  const radiusM = scope.src.radiusM;
  const refCount = scope.references.length;

  return (
    <div className="flex flex-col gap-6">
      {/* ① 場所を選ぶ */}
      <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4 print:hidden dark:border-neutral-800">
        <div className="grid gap-3 md:grid-cols-2">
          <AddressSearch
            current={address}
            onFound={showAddress}
            onClear={() => setAddress(null)}
          />
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-neutral-600 dark:text-neutral-300">
              駅から選ぶ
            </span>
            <select
              className="select"
              value={stationName}
              onChange={(e) => {
                setStationName(e.target.value);
                if (e.target.value) setAddress(null);
              }}
            >
              <option value="">選ばない</option>
              {[...data.stations]
                .sort((a, b) => b.passengers - a.passengers)
                .map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-neutral-600 dark:text-neutral-300">徒歩</span>
            {MINUTES.map((m) => (
              <Chip
                key={m}
                active={minutes === m}
                onClick={() => setMinutes(m)}
              >
                {m}分
              </Chip>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <span className="whitespace-nowrap text-neutral-600 dark:text-neutral-300">
              ジャンル
            </span>
            <select
              className="select"
              value={major}
              onChange={(e) => setMajor(e.target.value)}
            >
              {majorOptions(t).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!place && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-neutral-600 dark:text-neutral-300">例：</span>
            {EXAMPLES.map((name) => (
              <Chip
                key={name}
                active={false}
                onClick={() => setStationName(name)}
              >
                {name}駅
              </Chip>
            ))}
          </div>
        )}
      </section>

      {!place || !report ? (
        <p className="rounded-xl bg-neutral-50 p-6 text-center text-sm text-neutral-600 dark:bg-neutral-900 dark:text-neutral-300">
          住所を入れるか、駅を選ぶと、そのまわりの商圏をまとめて表示します。
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold">{place.label}</h2>
              <p className="text-sm text-neutral-500">
                徒歩{minutes}分（{radiusM.toLocaleString()}m）以内／ジャンル：
                {genre}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 print:hidden dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              🖨️ 印刷・PDFで保存
            </button>
          </div>

          {/* ② 総合スコア */}
          <section className="grid gap-4 rounded-xl border border-neutral-200 p-4 md:grid-cols-[14rem_1fr] dark:border-neutral-800">
            <div className="flex flex-col items-center justify-center gap-1 text-center">
              <span className="text-sm text-neutral-500">総合スコア</span>
              <span className="text-6xl font-bold text-red-600">
                {report.score.total}
              </span>
              <span className="text-xs text-neutral-500">/ 100点</span>
              <span className="text-xs text-neutral-500">
                市内{refCount}駅のまわりと比べて{report.rank}位相当
              </span>
              <span className="mt-1 rounded-full bg-red-50 px-3 py-1 text-sm font-bold text-red-700 dark:bg-red-950 dark:text-red-200">
                {scoreLabel(report.score.total)}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {SCORE_FACTORS.map((f) => {
                const value = Math.round(report.score.factors[f.key]);
                return (
                  <div
                    key={f.key}
                    className="grid grid-cols-[11rem_1fr_2.5rem] items-center gap-2 text-sm"
                  >
                    <span title={f.hint}>
                      {f.label}
                      <span className="ml-1 text-[10px] text-neutral-500">
                        ×{f.weight}%
                      </span>
                    </span>
                    <span className="h-2.5 rounded bg-neutral-200 dark:bg-neutral-700">
                      <span
                        className="block h-2.5 rounded bg-red-500"
                        style={{ width: `${value}%` }}
                      />
                    </span>
                    <span className="text-right font-semibold">{value}</span>
                  </div>
                );
              })}
              <p className="text-xs text-neutral-500">
                各項目は、福岡市内の{refCount}駅のまわり（同じ徒歩{minutes}
                分・同じジャンル）と比べた位置です（50＝真ん中）。
                総合スコアは、項目の点を右の重みで平均したものです。
              </p>
            </div>
          </section>

          {/* まとめの数字 */}
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Card
              label="人口"
              value={`${report.figures.summary.population.toLocaleString()} 人`}
              rank={report.score.ranks.population}
            />
            <Card
              label="一般世帯"
              value={`${report.figures.summary.households.toLocaleString()} 世帯`}
              rank={report.score.ranks.households}
            />
            <Card
              label={`店の数（${genre}）`}
              value={`${report.figures.summary.shopCount.toLocaleString()} 店`}
              rank={report.score.ranks.shopCount}
            />
            <Card
              label="1店あたりの人口"
              value={
                report.figures.summary.peoplePerShop === null
                  ? "店なし"
                  : `${report.figures.summary.peoplePerShop.toLocaleString()} 人`
              }
              rank={report.score.ranks.peoplePerShop}
            />
            <Card
              label="徒歩圏の駅の乗降客数"
              value={
                report.figures.riders > 0
                  ? `${report.figures.riders.toLocaleString()} 人/日`
                  : "駅なし"
              }
              rank={
                report.figures.riders > 0 ? report.score.ranks.riders : null
              }
            />
            <Card
              label="近くの商業地の地価"
              value={
                report.landPrices[0]
                  ? `${Math.round(report.landPrices[0].point.price / 10000).toLocaleString()}万円/㎡`
                  : "-"
              }
              rank={report.score.ranks.landPrice}
              rankNote="高い順"
            />
          </section>

          {/* ③ 小さな地図 */}
          <section className="flex flex-col gap-2 print:break-inside-avoid">
            <div className="h-[320px] overflow-hidden rounded-xl border border-neutral-200 md:h-[400px] dark:border-neutral-800">
              <RestaurantMap
                shops={report.nearbyShops}
                colorColumn={scope.src.colorColumn}
                colorMap={scope.colorMap}
                showChainNames={false}
                overlay="population"
                population={data.population}
                householdColumn="hh_nuclear"
                traffic={data.traffic}
                place={place}
                radiusM={radiusM}
                landPrices={[]}
              />
            </div>
            <p className="text-xs text-neutral-500 print:hidden">
              円が徒歩{minutes}
              分の範囲、色の付いたマスが人口（赤いほど多い）、点が店です。
              <Link
                href="/restaurants/"
                className="ml-1 text-red-600 underline"
              >
                飲食店マップでもっと詳しく見る →
              </Link>
            </p>
          </section>

          {/* ④ 詳しい内容 */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel
              icon="🍜"
              title="競合（同じジャンルの店）"
              lead={competitionLead(
                report.score.ranks.peoplePerShop,
                report.figures.summary.chainShare,
              )}
            >
              <StackedBars
                data={[
                  {
                    name: "徒歩圏",
                    ...report.figures.summary.counts,
                    total: report.figures.summary.shopCount,
                  },
                ]}
                categoryKey="name"
                order={scope.order}
                colorMap={scope.colorMap}
                height={90}
              />
              <p className="text-xs text-neutral-500">
                大手チェーンの割合：
                {report.figures.summary.chainShare === null
                  ? "-"
                  : `${Math.round(report.figures.summary.chainShare)}%`}
              </p>
            </Panel>

            <Panel
              icon="👥"
              title="住んでいる人と世帯"
              lead={householdLead(
                report.figures.summary,
                data.meta.householdGroups,
                cityHouseholdShares,
              )}
            >
              <HouseholdBars
                groups={data.meta.householdGroups}
                summary={report.figures.summary}
              />
            </Panel>

            <Panel
              icon="🚉"
              title="駅と交通量"
              lead={stationLead(
                report.figures.riders,
                report.score.ranks.riders,
                report.traffic?.total_24h ?? null,
              )}
            >
              <StationTable
                stations={report.stations}
                walkMeters={t.walkMetersPerMinute}
              />
              <p className="whitespace-pre-line text-xs">
                <span className="font-bold">
                  国道の交通量（徒歩圏でいちばん多いところ）：
                </span>
                {report.traffic
                  ? `\n${report.traffic.roads_label}`
                  : "徒歩圏に、交通量を調査した国道はありません。"}
              </p>
            </Panel>

            <Panel
              icon="💴"
              title="土地の値段の目安"
              lead={landLead(report.score.ranks.landPrice)}
            >
              <LandPriceTable landPrices={report.landPrices} />
            </Panel>
          </div>

          {/* 同じ条件でスコアが高い駅 */}
          <section className="grid gap-4 print:hidden lg:grid-cols-2">
            <SpotList
              title="🏆 同じ条件でスコアが高い駅"
              note={`ジャンル「${genre}」・徒歩${minutes}分で、総合スコアが高い順です。`}
              spots={report.topStations}
              current={report.score.total}
              onPick={pickStation}
            />
            <SpotList
              title={`🧭 近く（${NEARBY_M / 1000}km以内）でスコアが高い駅`}
              note="今の場所の近くで、同じ条件で今の場所より総合スコアが高い駅です。"
              emptyText="近くに、今の場所より総合スコアが高い駅はありません。"
              spots={report.nearbyBetter}
              current={report.score.total}
              onPick={pickStation}
              showDistance
            />
          </section>
        </>
      )}

      {/* ⑤ 注意書きと出典 */}
      <section className="flex flex-col gap-1 border-t border-neutral-200 pt-4 text-xs text-neutral-500 dark:border-neutral-800">
        <p className="font-bold">スコアの見方と注意</p>
        <p>
          総合スコアは、公的な統計だけで出した「出店の条件の目安」です。売上や成功を予測するものではありません。
          家賃、昼間に働きに来る人、実際の人通り、店の評判などは入っていません。
        </p>
        <p>
          「上位◯％」は、福岡市内の駅のまわり（同じ徒歩圏・同じジャンル）と比べたときの位置です。
          距離はすべて直線距離で、徒歩1分＝{t.walkMetersPerMinute}
          mとして計算しています。
          人口・世帯は250m四方のマスの中心が徒歩圏に入っているものを合計しているので、だいたいの数字です。
          福岡市の外の店と人口はデータにないため、市の境に近い場所では少なく出ます。
        </p>
        <p>
          出典：令和2年国勢調査（総務省）、食品等営業許可・届出一覧（福岡市、厚生労働省「食品衛生申請等システム」）、
          国土数値情報（駅別乗降客数データ・地価公示データ・都道府県地価調査データ、国土交通省、CC
          BY 4.0）、
          {data.meta.censusYear}{" "}
          全国道路・街路交通情勢調査（国土交通省）を加工して作成。
        </p>
      </section>
    </div>
  );
}

type Spot = {
  station: { name: string };
  score: { total: number; factors: Record<FactorKey, number> };
  distance?: number;
};

/** スコアが高い駅の一覧（押すとその駅のレポートに切り替える） */
function SpotList({
  title,
  note,
  spots,
  current,
  onPick,
  showDistance = false,
  emptyText = "比べられる駅がありません。",
}: {
  title: string;
  note: string;
  spots: Spot[];
  current: number;
  onPick: (name: string) => void;
  showDistance?: boolean;
  emptyText?: string;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-4 text-sm dark:border-neutral-800">
      <h3 className="text-base font-bold">{title}</h3>
      <p className="text-xs text-neutral-500">{note}</p>
      {spots.length === 0 ? (
        <p className="text-xs text-neutral-500">
          {emptyText}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {spots.map((s, i) => {
            const diff = s.score.total - current;
            return (
              <li
                key={s.station.name}
                className="flex items-center gap-3 rounded-lg border border-neutral-100 p-2 dark:border-neutral-800"
              >
                <span className="w-5 text-center font-bold text-neutral-400">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold">
                    {s.station.name}駅
                    {showDistance && s.distance !== undefined && (
                      <span className="ml-1 text-xs font-normal text-neutral-500">
                        {(s.distance / 1000).toFixed(1)}km
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-neutral-500">
                    強み：{strongestFactor(s.score.factors)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-red-600">
                    {s.score.total}
                  </div>
                  <div className="text-[10px] whitespace-nowrap text-neutral-500">
                    {diff === 0
                      ? "同じ点"
                      : `今の場所より${diff > 0 ? "+" : ""}${diff}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onPick(s.station.name)}
                  className="rounded border border-neutral-300 px-2 py-1 text-xs whitespace-nowrap hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  見る
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

/**
 * 点の高い順に並んだ駅から、count 個を選ぶ。
 * 乗り換えで名前が違うだけの駅（例：千早と西鉄千早）が並ばないよう、
 * すでに選んだ駅から MERGE_M 以内の駅はとばす
 */
const MERGE_M = 400;
function distinctSpots<T extends { station: { lat: number; lon: number } }>(spots: T[], count: number): T[] {
  const picked: T[] = [];
  for (const s of spots) {
    if (picked.length >= count) break;
    const tooClose = picked.some(
      (p) => distanceM(p.station.lat, p.station.lon, s.station.lat, s.station.lon) <= MERGE_M,
    );
    if (!tooClose) picked.push(s);
  }
  return picked;
}

/** いちばん点が高い項目の名前（「強み」として表示する） */
function strongestFactor(factors: Record<FactorKey, number>): string {
  const best = SCORE_FACTORS.reduce((a, b) =>
    factors[b.key] > factors[a.key] ? b : a,
  );
  return best.label;
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${
        active
          ? "border-red-600 bg-red-600 text-white"
          : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
      }`}
    >
      {children}
    </button>
  );
}

/** 数字のカード。rank（パーセンタイル）があれば「市内の駅のまわりで上位◯％」を添える */
function Card({
  label,
  value,
  rank,
  rankNote,
}: {
  label: string;
  value: string;
  rank: number | null;
  rankNote?: string;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-xl font-bold">{value}</div>
      {rank !== null && (
        <div className="text-xs text-red-700 dark:text-red-300">
          上位 {topPercent(rank)}%{rankNote ? `（${rankNote}）` : ""}
        </div>
      )}
    </div>
  );
}

function Panel({
  icon,
  title,
  lead,
  children,
}: {
  icon: string;
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-4 text-sm print:break-inside-avoid dark:border-neutral-800">
      <h3 className="text-base font-bold">
        {icon} {title}
      </h3>
      <p className="rounded bg-neutral-50 p-2 text-sm dark:bg-neutral-900">
        {lead}
      </p>
      {children}
    </section>
  );
}

// --- ひと言の読み方（数字の位置から、言い切りすぎない言葉を選ぶ） ---

function competitionLead(
  peoplePerShopRank: number,
  chainShare: number | null,
): string {
  const supply =
    peoplePerShopRank >= 66
      ? "住んでいる人の数に比べて、同じジャンルの店が少なめの場所です。"
      : peoplePerShopRank <= 33
        ? "住んでいる人の数に比べて、同じジャンルの店が多い激戦区です。"
        : "住んでいる人の数と店の数のつり合いは、市内の駅のまわりの真ん中くらいです。";
  const chain =
    chainShare !== null && chainShare >= 20
      ? "大手チェーンが多く出店しています。"
      : "";
  return supply + chain;
}

function householdLead(
  summary: { householdCounts: Record<string, number>; households: number },
  groups: { column: string; label: string }[],
  cityShares: Record<string, number> | null,
): string {
  if (!cityShares || summary.households === 0)
    return "徒歩圏に住んでいる人がほとんどいません。";
  const diffs = groups
    .map((g) => ({
      label: g.label,
      diff:
        percent(summary.householdCounts[g.column], summary.households) -
        cityShares[g.column],
    }))
    .sort((a, b) => b.diff - a.diff);
  const top = diffs[0];
  if (top.diff < 2) return "世帯の種類の割合は、市の平均に近い地域です。";
  return `「${top.label}」の割合が、市の平均より${Math.round(top.diff)}ポイント多い地域です。`;
}

function stationLead(
  riders: number,
  ridersRank: number,
  cars: number | null,
): string {
  const station =
    riders === 0
      ? "徒歩圏に駅がありません。地元の人や車で来る人が中心になりそうです。"
      : `徒歩圏の駅は、市内の駅の中で上位${topPercent(ridersRank)}%の利用者数です。`;
  const road = cars ? `国道の交通量は1日${cars.toLocaleString()}台です。` : "";
  return station + road;
}

function landLead(landRank: number | null): string {
  if (landRank === null) return "近くに商業地の地価の地点がありません。";
  if (landRank >= 66)
    return "市内の駅のまわりの中では、地価が高い場所です。家賃も高めになりやすいです。";
  if (landRank <= 33)
    return "市内の駅のまわりの中では、地価が低めの場所です。家賃を抑えやすい可能性があります。";
  return "地価は、市内の駅のまわりの中で真ん中くらいです。";
}
