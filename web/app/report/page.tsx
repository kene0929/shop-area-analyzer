import type { Metadata } from "next";

import ReportView from "@/components/ReportView";

export const metadata: Metadata = {
  title: "商圏レポート（福岡市）",
  description:
    "住所や駅を選ぶだけで、徒歩圏の飲食店の数・人口・世帯・駅の乗降客数・地価をまとめ、市内の駅のまわりと比べた総合スコアを表示します。",
};

export default function ReportPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">📍 商圏レポート（福岡市）</h1>
      <p className="text-sm text-neutral-600 print:hidden dark:text-neutral-400">
        住所か駅を選ぶと、徒歩圏の店・人・駅・地価をまとめ、福岡市内の駅のまわりと比べた総合スコアを出します。
      </p>
      <ReportView />
    </main>
  );
}
