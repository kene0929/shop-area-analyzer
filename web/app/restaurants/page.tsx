import type { Metadata } from "next";

import RestaurantsView from "@/components/RestaurantsView";

export const metadata: Metadata = {
  title: "飲食店マップ（福岡市）",
};

export default function RestaurantsPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">🍜 飲食店マップ（福岡市）</h1>
      <p className="text-xs text-neutral-500">
        出典：「食品衛生申請等システム」（厚生労働省）のオープンデータ「食品等営業許可・届出一覧」（福岡市、2026年10月末現在）、
        「国土数値情報（駅別乗降客数データ）」「国土数値情報（地価公示データ・都道府県地価調査データ）」（国土交通省、CC BY 4.0）、道路交通センサス（国土交通省）を加工して作成。
        種類は店名から推測しています。緯度・経度が載っていない店の一部は、国土地理院の住所検索で住所から位置を求めています。
      </p>
      <RestaurantsView />
    </main>
  );
}
