import type { Metadata } from "next";

import PopulationView from "@/components/PopulationView";

export const metadata: Metadata = {
  title: "人口・世帯・交通量（福岡市）",
};

export default function PopulationPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">👥 人口・世帯・交通量（福岡市）</h1>
      <p className="text-xs text-neutral-500">
        出典：政府統計の総合窓口（e-Stat）「令和2年国勢調査 250mメッシュ 人口及び世帯」、
        「令和3年度 全国道路・街路交通情勢調査 一般交通量調査 箇所別基本表」（国土交通省）を加工して作成。
        交通量メッシュの位置は © OpenStreetMap contributors（ODbL）の道路と照合して決めています。
        市の境界にかかるメッシュは隣接市町村の人口も一部含むため、公式の市人口より多くなります。
      </p>
      <PopulationView />
    </main>
  );
}
