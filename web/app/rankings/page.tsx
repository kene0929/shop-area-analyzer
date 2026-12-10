import type { Metadata } from "next";

import RankingsView from "@/components/RankingsView";

export const metadata: Metadata = {
  title: "ランキング（福岡市）",
  description: "福岡市のコンビニ3社の陣取りマップと、ランチ難民駅ランキング。公的なオープンデータから作成。",
};

export default function RankingsPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">🏆 ランキング（福岡市）</h1>
      <p className="text-xs text-neutral-500">
        出典：「食品衛生申請等システム」（厚生労働省）のオープンデータ「食品等営業許可・届出一覧」（福岡市、2026年10月末現在）、
        「国土数値情報（駅別乗降客数データ）」（国土交通省、CC BY 4.0）、政府統計の総合窓口（e-Stat）「令和2年国勢調査
        250mメッシュ 人口及び世帯」を加工して作成。チェーン名は店名から判定しています。
      </p>
      <RankingsView />
    </main>
  );
}
