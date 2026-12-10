"use client";

/**
 * ランキングページの中身
 *
 * 1. コンビニ3社の陣取りマップ
 * 2. ランチ難民駅ランキング（と、その逆の飲食店激戦区ランキング）
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import type { AppData } from "@/lib/data";
import { loadAppData } from "@/lib/data";
import {
  CONVENIENCE_CHAINS,
  NONE,
  TIE,
  convenienceStores,
  lunchRanking,
  restaurantsForRanking,
  stationLines,
  BORDER_SHARE,
  borderTowns,
  type LunchRow,
  territoryCells,
  territorySummary,
} from "@/lib/rankings";
import type { RGB } from "@/lib/restaurants";

// 地図はブラウザの中だけで読み込む（読み込むときに window を使うライブラリのため）
const TerritoryMap = dynamic(() => import("./TerritoryMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-neutral-500">地図を準備しています…</div>,
});

const rgb = (c: RGB) => `rgb(${c.join(",")})`;
const WALK_MINUTES = [5, 10, 15];

export default function RankingsView() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAppData()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="p-6 text-red-600">データを読み込めませんでした：{error}</p>;
  if (!data) return <p className="p-6 text-neutral-500">データを読み込んでいます…</p>;

  return (
    <div className="flex flex-col gap-10">
      <ConvenienceTerritory data={data} />
      <LunchRanking data={data} />
      <Sources data={data} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. コンビニ3社の陣取りマップ
// ---------------------------------------------------------------------------
function ConvenienceTerritory({ data }: { data: AppData }) {
  const [showStores, setShowStores] = useState(false);

  const stores = useMemo(() => convenienceStores(data.shops), [data]);
  const cells = useMemo(() => territoryCells(data.population, stores), [data, stores]);
  const summary = useMemo(() => territorySummary(cells, stores), [cells, stores]);
  const counts = useMemo(
    () => ({
      withStores: cells.filter((c) => c.total > 0).length,
      tie: cells.filter((c) => c.winner === TIE).length,
      none: cells.filter((c) => c.winner === NONE).length,
    }),
    [cells],
  );
  const winner = [...summary].sort((a, b) => b.cells - a.cells)[0];

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">🏪 コンビニ3社の陣取りマップ</h2>
      <p className="text-sm">
        福岡市を1km四方のマスに分け、<strong>マスの中に一番店舗が多いコンビニ</strong>の会社の色で塗りました。
        コンビニがある{counts.withStores.toLocaleString()}マスのうち、一番多くのマスで1位になったのは
        <strong style={{ color: rgb(winner.color) }}>{winner.name}</strong>（{winner.cells.toLocaleString()}マス）です。
      </p>

      {/* 会社ごとの成績 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summary.map((c) => (
          <div key={c.name} className="rounded-lg border-2 p-3" style={{ borderColor: rgb(c.color) }}>
            <div className="font-bold" style={{ color: rgb(c.color) }}>
              {c.name}
            </div>
            <div className="text-2xl font-semibold">{c.cells.toLocaleString()} マス</div>
            <div className="text-xs text-neutral-500">1位になったマス（コンビニがあるマスの{(c.share * 100).toFixed(1)}%）</div>
            <div className="mt-2 h-2 rounded bg-neutral-200">
              <div className="h-2 rounded" style={{ width: `${c.share * 100}%`, background: rgb(c.color) }} />
            </div>
            <div className="mt-2 text-sm">
              店舗数 <strong>{c.stores.toLocaleString()}</strong> 店
            </div>
          </div>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showStores} onChange={(e) => setShowStores(e.target.checked)} />
        店の場所を点で表示する
      </label>
      <div className="relative h-[420px] overflow-hidden rounded-lg border border-neutral-200 lg:h-[560px]">
        <TerritoryMap cells={cells} stores={stores} showStores={showStores} />
      </div>

      {/* 凡例 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {CONVENIENCE_CHAINS.map((c) => (
          <span key={c.name} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: rgb(c.color) }} />
            {c.name}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm bg-neutral-500" />
          1位が同数
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm border border-neutral-400" />
          3社の店なし
        </span>
        <span className="text-neutral-500">色が濃いほど、3社の店舗数の合計が多い</span>
      </div>
      <p className="text-xs text-neutral-500">
        1位が同数のマスは{counts.tie.toLocaleString()}マス、3社の店がないマスは{counts.none.toLocaleString()}マスです。
        マスは国の地域メッシュ（3次メッシュ、約1km四方）で、人が住んでいるマスとコンビニがあるマスを表示しています。
        ミニストップなど3社以外のコンビニは含めていません。マスにマウスを乗せる（スマホはタップ）と、3社それぞれの店舗数が表示されます。
        データの出典と数え方は、ページの一番下にまとめています。
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2. ランチ難民駅ランキング
// ---------------------------------------------------------------------------
type SortKey = "perShop" | "passengers" | "restaurants" | "name";
type SortDir = "desc" | "asc";

const SORT_LABELS: Record<SortKey, string> = {
  perShop: "1店あたりの乗降客数",
  passengers: "乗降客数",
  restaurants: "飲食店の数",
  name: "駅名",
};

function LunchRanking({ data }: { data: AppData }) {
  const [minutes, setMinutes] = useState(10);
  const [sortKey, setSortKey] = useState<SortKey>("perShop");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const restaurants = useMemo(() => restaurantsForRanking(data.taxonomy, data.shops), [data]);
  const rows = useMemo(() => {
    const all = lunchRanking(data.stations, restaurants, minutes * data.taxonomy.walkMetersPerMinute);
    const sign = sortDir === "desc" ? -1 : 1;
    return all.sort((a, b) =>
      sortKey === "name" ? sign * a.name.localeCompare(b.name, "ja") : sign * (a[sortKey] - b[sortKey]),
    );
  }, [data, restaurants, minutes, sortKey, sortDir]);

  // 「1店あたり」で並べたときだけ、ランチ難民駅（多い順）・激戦区（少ない順）として説明する
  const mode = sortKey !== "perShop" ? "other" : sortDir === "desc" ? "refugee" : "crowded";
  const maxPerShop = Math.max(...rows.map((r) => r.perShop));
  const top = rows[0];

  /** 列の見出しを押したとき：同じ列なら逆順に、違う列ならその列で並べる（数字は多い順、駅名は五十音順から） */
  const sortBy = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };
  const preset = (dir: SortDir) => {
    setSortKey("perShop");
    setSortDir(dir);
  };

  const title =
    mode === "refugee" ? "ランチ難民駅ランキング" : mode === "crowded" ? "飲食店激戦区ランキング" : "駅別ランキング";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">🍱 {title}</h2>
      <p className="text-sm">
        駅の乗降客数を、徒歩{minutes}分以内の飲食店の数で割りました。<strong>1店あたりの乗降客数が多い駅</strong>
        ほど、お昼にお店を探すのが大変な「ランチ難民駅」です。出店する側から見ると、お客さんに対して店が少ない
        <strong>狙い目の駅</strong>でもあります。逆に少ない駅は、お客さんの取り合いになりやすい「激戦区」です。
      </p>

      {/* 操作 */}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="flex overflow-hidden rounded border border-neutral-300">
          <ToggleButton active={mode === "refugee"} onClick={() => preset("desc")}>
            ランチ難民駅
          </ToggleButton>
          <ToggleButton active={mode === "crowded"} onClick={() => preset("asc")}>
            飲食店激戦区
          </ToggleButton>
        </div>
        <button
          className="rounded border border-neutral-300 px-3 py-1.5"
          onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
        >
          ⇅ 並びを逆にする
        </button>
        <label className="flex items-center gap-2">
          駅から
          <select className="select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {WALK_MINUTES.map((m) => (
              <option key={m} value={m}>
                徒歩{m}分（{m * data.taxonomy.walkMetersPerMinute}m）
              </option>
            ))}
          </select>
          以内の店を数える
        </label>
      </div>

      {mode === "other" ? (
        <p className="text-sm">
          {SORT_LABELS[sortKey]}の{sortKey === "name" ? (sortDir === "asc" ? "五十音順" : "五十音の逆順") : sortDir === "desc" ? "多い順" : "少ない順"}
          に並べています。
        </p>
      ) : (
        <p className="text-sm">
          第1位は<strong>{top.name}駅</strong>：1日{top.passengers.toLocaleString()}人が乗り降りする
          {mode === "refugee" ? "のに" : "駅に対して"}、徒歩{minutes}分以内の飲食店は{top.restaurants.toLocaleString()}店。
          1店あたり{mode === "refugee" ? "" : "わずか"}
          <strong>{Math.round(top.perShop).toLocaleString()}人</strong>です。
        </p>
      )}

      {/* ランキング表（全駅。表の中だけスクロールする） */}
      <div className="max-h-[520px] overflow-auto rounded border border-neutral-200">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="sticky top-0 z-10 bg-neutral-100 text-xs dark:bg-neutral-800">
            <tr>
              <th className="p-2 text-right">順位</th>
              <SortHeader label="駅" sortKey="name" align="left" current={sortKey} dir={sortDir} onSort={sortBy} />
              <SortHeader label="乗降客数（人/日）" sortKey="passengers" align="right" current={sortKey} dir={sortDir} onSort={sortBy} />
              <SortHeader
                label={`徒歩${minutes}分以内の飲食店`}
                sortKey="restaurants"
                align="right"
                current={sortKey}
                dir={sortDir}
                onSort={sortBy}
              />
              <SortHeader label="1店あたりの乗降客数" sortKey="perShop" align="left" current={sortKey} dir={sortDir} onSort={sortBy} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.name} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="p-2 text-right font-semibold">{i + 1}</td>
                <td className="p-2">
                  <StationName row={r} minutes={minutes} />
                </td>
                <td className="p-2 text-right">{r.passengers.toLocaleString()}</td>
                <td className="p-2 text-right">{r.restaurants.toLocaleString()} 店</td>
                <td className="p-2">
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 rounded bg-neutral-100 dark:bg-neutral-800">
                      <div
                        className={`h-3 rounded ${mode === "crowded" ? "bg-sky-600" : "bg-orange-500"}`}
                        style={{ width: `${Math.max((r.perShop / maxPerShop) * 100, 1)}%` }}
                      />
                    </div>
                    <span className="w-16 text-right">{Math.round(r.perShop).toLocaleString()} 人</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">
        全{rows.length}駅を表示しています（表の中をスクロールできます）。列の見出しを押すとその列で並べ替え、もう一度押すと逆順になります。
        「市境の駅」は、徒歩{minutes}分圏が福岡市の外にかかっている駅です。市外の店はデータに入っていないため、飲食店の数が少なく出て、ランチ難民駅の順位が上に出やすくなっています。
        データの出典と数え方は、ページの一番下にまとめています。
      </p>
    </section>
  );
}

/**
 * 駅名と、乗降客数を合計した路線
 * 2社以上の乗り換え駅は「◯社の合計」の印を付ける（乗り換える人が両方の会社で数えられ、多めに出やすいため）
 */
function StationName({ row, minutes }: { row: LunchRow; minutes: number }) {
  const { lines, operators } = stationLines(row);
  const border = borderTowns(row, minutes);
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="font-semibold">{row.name}</span>
        {operators.length > 1 && (
          <span
            className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900 dark:text-amber-100"
            title={`${operators.join("・")}の乗降客数の合計`}
          >
            乗り換え駅：{operators.length}社の合計
          </span>
        )}
        {border.length > 0 && (
          <span
            className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800 dark:bg-violet-900 dark:text-violet-100"
            title={`徒歩${minutes}分圏が${border.join("・")}にかかっています。福岡市外の店は数えていません`}
          >
            市境の駅：{border.join("・")}の店は数えていない
          </span>
        )}
      </div>
      <div className="text-xs text-neutral-500">
        {row.area} ／ {lines.join("・")}
      </div>
    </div>
  );
}

/** 押すと並べ替えができる列の見出し（今並べている列には ▼（多い順）／▲（少ない順）を付ける） */
function SortHeader({
  label,
  sortKey,
  align,
  current,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  align: "left" | "right";
  current: SortKey;
  dir: SortDir;
  onSort: (key: SortKey) => void;
}) {
  const active = current === sortKey;
  return (
    <th className={`p-2 ${align === "right" ? "text-right" : "text-left"}`} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button className={`whitespace-nowrap hover:underline ${active ? "font-bold" : ""}`} onClick={() => onSort(sortKey)}>
        {label}
        <span className="ml-1">{active ? (dir === "desc" ? "▼" : "▲") : "⇅"}</span>
      </button>
    </th>
  );
}

// ---------------------------------------------------------------------------
// 出典とデータの作り方（ページの一番下）
// ---------------------------------------------------------------------------
const PERMIT_SOURCE =
  "厚生労働省「食品衛生申請等システム」のオープンデータ「食品等営業許可・届出一覧」（福岡市分、2026年10月末現在）を加工して作成。ライセンスは公共データ利用規約（第1.0版、PDL1.0）。";
const GEOCODE_NOTE =
  "緯度・経度が載っていない店のうち、住所が番地まで載っている店は、国土地理院の住所検索で住所から位置を求めています（番地まで一致した場合だけ使用）。";
const PERMIT_COVERAGE =
  "対象は食品衛生法の営業許可を受けている施設です。このシステムで2021年6月より前に許可を受け、その後に更新していない店は含まれないため、実際の店舗数より少ない場合があります。閉店した店が、許可が残っている間は含まれることもあります。";

function Sources({ data }: { data: AppData }) {
  const chainNames = CONVENIENCE_CHAINS.map((c) => c.name);
  const conveniences = data.shops.filter((s) => chainNames.includes(s.chain));
  const noLocation = conveniences.filter((s) => s.lat === null || s.lon === null).length;
  const walk = data.taxonomy.walkMetersPerMinute;

  return (
    <section className="flex flex-col gap-4 border-t border-neutral-200 pt-6 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
      <h2 className="text-base font-bold text-neutral-800 dark:text-neutral-200">データの出典と作り方</h2>

      <div className="flex flex-col gap-1">
        <h3 className="font-bold">🏪 コンビニ3社の陣取りマップ</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>店舗：{PERMIT_SOURCE}</li>
          <li>
            このデータには会社名の列がないため、店名（屋号）に「セブン-イレブン」「ファミリーマート」「ローソン」などの名前が含まれる店を、その会社の店として数えています。
          </li>
          <li>{PERMIT_COVERAGE}</li>
          <li>
            店の位置は、オープンデータに載っている緯度・経度を使っています。{GEOCODE_NOTE}
            それでも位置が分からない店（3社で{noLocation.toLocaleString()}店）は地図に入れていません。
          </li>
          <li>
            マスの人口：政府統計の総合窓口（e-Stat）「令和2年国勢調査 5次メッシュ（250mメッシュ）人口及び世帯」を、1kmのマスにまとめて作成。
          </li>
          <li>マスの区切り：総務省の「標準地域メッシュ」の3次メッシュ（約1km四方）を使っています。</li>
        </ul>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="font-bold">🍱 ランチ難民駅ランキング</h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            乗降客数：国土交通省「国土数値情報（駅別乗降客数データ）」の{data.meta.stationYear}年度の数字をもとに作成。ライセンスは CC BY 4.0。
          </li>
          <li>
            乗り換え駅など、同じ場所にある駅（JRと地下鉄など）は1つの駅にまとめ、各社の乗降客数を合計しています。駅の位置は、まとめた駅の位置の平均です。
            まとめた路線は、表の駅名の下に書いています。
          </li>
          <li>
            2社以上の乗り換え駅（表で「乗り換え駅：◯社の合計」と書いた駅）は、駅の外に出ずに別の会社の電車へ乗り換える人も、両方の会社で1人ずつ数えられることがあります。
            そのため、実際に駅の外に出る人の数より多めになり、ランチ難民駅の順位が上に出やすくなります。
          </li>
          <li>
            飲食店のデータは福岡市の分だけです。徒歩圏が隣の市町村にかかる駅（表で「市境の駅」と書いた駅）は、市外の店を数えていないため、飲食店の数が実際より少なく出ます。
            「市境の駅」は、徒歩圏に住む人の{Math.round(BORDER_SHARE * 100)}%以上が、隣の市町村にかかる約1km四方のマス（総務省の標準地域メッシュの3次メッシュ）に住んでいる駅です。
            判定には、e-Stat「令和2年国勢調査 250mメッシュ人口」と「市区町村別メッシュ・コード一覧」を使っています。
          </li>
          <li>
            乗降客数は鉄道会社ごとに数え方が違うため、会社をまたいだ比較は目安です。JR九州は乗降客数の上位300駅以外を公開していませんが、このランキングの{data.stations.length}駅は、すべて乗降客数が公開されている駅です。
          </li>
          <li>飲食店：{PERMIT_SOURCE}</li>
          <li>
            数える飲食店は、営業許可のある施設から、コンビニ・スーパー・ホテル・給食施設などの「小売・施設」と、キッチンカーや催し物の仮設の店を除いたものです。店名からジャンルが分からない店（「不明」）は、ほとんどが飲食店なので数に含めています。ジャンルは店名と営業の形態から推測しています。
          </li>
          <li>{PERMIT_COVERAGE}</li>
          <li>
            徒歩◯分は、1分＝{walk}m（不動産の広告で使われる基準と同じ）として、駅からの直線距離で数えています。実際の道のりはもう少し長くなります。{GEOCODE_NOTE}それでも位置が分からない店は数えていません。
          </li>
          <li>1店あたりの乗降客数 ＝ 駅の1日の乗降客数 ÷ 徒歩圏の飲食店の数（店が0軒の駅は1軒として計算）。</li>
        </ul>
      </div>
    </section>
  );
}

function ToggleButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className={`px-3 py-1.5 ${active ? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900" : ""}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
