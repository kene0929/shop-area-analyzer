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
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        公的なオープンデータから作った、福岡市のランキングです。データの出典はページの一番下にまとめています。
      </p>
      <RankingsView />
    </main>
  );
}
