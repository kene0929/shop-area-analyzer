import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <h1 className="text-3xl font-bold">🗺️ 出店エリア分析ツール</h1>
      <p>中小事業者の新規出店を、公的な統計データでサポートするツールです（福岡市）。</p>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">できること</h2>
        <ul className="list-disc pl-6">
          <li>
            <Link href="/restaurants/" className="text-blue-600 underline dark:text-blue-400">
              飲食店マップ
            </Link>
            ：飲食店を大分類・中分類で絞り込んで地図に表示し、大手チェーンと個人店などの分布を確認できます。
            駅を選ぶと、駅から徒歩◯分以内の店の数と駅の乗降客数を確認できます。人口・交通量のメッシュも重ねられます。
          </li>
          <li>
            <Link href="/population/" className="text-blue-600 underline dark:text-blue-400">
              人口・世帯・交通量
            </Link>
            ：人口を250m四方のマスごとに色分けして地図に表示し、年齢別の人口割合を確認できます（国勢調査 2020）。一人暮らしや子育て世帯など、世帯の種類の割合も地図で見られます。
            国道の交通量のマップに切り替えることもできます（道路交通センサス 令和3年度）。
          </li>
          <li>
            <Link href="/rankings/" className="text-blue-600 underline dark:text-blue-400">
              ランキング
            </Link>
            ：コンビニ3社の陣取りマップと、乗降客数のわりに飲食店が少ない「ランチ難民駅」のランキングを見られます。
          </li>
        </ul>
      </section>
    </main>
  );
}
