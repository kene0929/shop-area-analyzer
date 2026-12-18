/**
 * トップページ
 *
 * 1. 一番上：住所の検索窓（いちばん使ってほしい「商圏レポート」をすぐ試せるように）
 * 2. データの数字（サイトを書き出すときに public/data/ から数える）
 * 3. 使い方の3ステップ
 * 4. 機能のカード（画面の写真つき。写真は public/images/home/ に置いている）
 */
import Image from "next/image";
import Link from "next/link";

import HomeSearch from "@/components/HomeSearch";
import { homeStats } from "@/lib/home-stats";

const FEATURES = [
  {
    href: "/restaurants/",
    image: "/images/home/report.webp",
    icon: "📍",
    title: "商圏レポート",
    text: "住所や駅から徒歩◯分以内の、店の数・ジャンル・人口・世帯・近くの駅をまとめて表示します。",
  },
  {
    href: "/restaurants/",
    image: "/images/home/restaurants.webp",
    icon: "🍜",
    title: "飲食店マップ",
    text: "ラーメン・カフェ・居酒屋などジャンルで絞り込んで、店の分布や大手チェーンの場所を地図で見られます。",
  },
  {
    href: "/restaurants/",
    image: "/images/home/compare.webp",
    icon: "🚉",
    title: "2駅比較",
    text: "2つの駅の徒歩圏を左右に並べて比べます（飲食店マップの「2駅比較」タブ）。",
  },
  {
    href: "/population/",
    image: "/images/home/population.webp",
    icon: "👥",
    title: "人口・世帯・交通量",
    text: "250m四方ごとの人口や、一人暮らし・子育て世帯などの割合、国道の交通量を色で見られます。",
  },
  {
    href: "/rankings/",
    image: "/images/home/rankings.webp",
    icon: "🏆",
    title: "ランキング",
    text: "コンビニ3社の陣取りマップや、乗降客数のわりに飲食店が少ない「ランチ難民駅」を見られます。",
  },
];

const STEPS = [
  { title: "場所を選ぶ", text: "住所を入れるか、駅を選びます。" },
  { title: "まわりを見る", text: "徒歩◯分以内の店・人口・世帯を確認します。" },
  { title: "比べる", text: "ジャンルを変えたり、別の駅と比べたりします。" },
];

export default async function Home() {
  const stats = await homeStats();
  const numbers = [
    { label: "飲食店", value: stats.restaurants, unit: "店" },
    { label: "駅", value: stats.stations, unit: "駅" },
    { label: "人口", value: stats.people, unit: "人" },
    { label: "人口のマス（250m四方）", value: stats.meshes, unit: "区画" },
  ];

  return (
    <main className="flex w-full flex-col">
      {/* --- 1. 住所の検索 --- */}
      <section className="bg-linear-to-b from-red-50 to-transparent px-6 py-12 dark:from-red-950/40">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 text-center">
          <p className="text-sm font-bold text-red-600">福岡市の新規出店エリア分析</p>
          <h1 className="text-2xl leading-snug font-bold sm:text-4xl">
            住所を入れるだけで、
            <br className="sm:hidden" />
            まわりの商圏がわかる
          </h1>
          <p className="max-w-xl text-sm text-neutral-600 sm:text-base dark:text-neutral-300">
            徒歩圏の飲食店・人口・世帯・駅を、公的なオープンデータからまとめて表示します。
            中小事業者の出店場所選びにお使いください。
          </p>
          <HomeSearch />
          <p className="text-xs text-neutral-500">
            駅から探す場合は
            <Link href="/restaurants/" className="text-blue-600 underline dark:text-blue-400">
              飲食店マップ
            </Link>
            で駅を選んでください。
          </p>
        </div>
      </section>

      {/* --- 2. データの数字 --- */}
      <section className="border-y border-neutral-200 px-6 py-6 dark:border-neutral-800">
        <dl className="mx-auto grid max-w-5xl grid-cols-2 gap-4 text-center sm:grid-cols-4">
          {numbers.map((n) => (
            <div key={n.label}>
              <dt className="text-xs text-neutral-500">{n.label}</dt>
              <dd className="text-xl font-bold sm:text-2xl">
                {n.value.toLocaleString()}
                <span className="ml-1 text-sm font-normal">{n.unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10">
        {/* --- 3. 使い方 --- */}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold">使い方</h2>
          <ol className="grid gap-3 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="flex items-start gap-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800"
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-600 font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <div className="font-bold">{step.title}</div>
                  <div className="text-sm text-neutral-600 dark:text-neutral-300">{step.text}</div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* --- 4. 機能のカード --- */}
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-bold">できること</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <Link
                key={f.title}
                href={f.href}
                className="group flex flex-col overflow-hidden rounded-lg border border-neutral-200 transition hover:border-red-400 hover:shadow-md dark:border-neutral-800"
              >
                <div className="relative h-52 overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                  <Image
                    src={f.image}
                    alt={`${f.title}の画面`}
                    fill
                    unoptimized
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                    className="object-cover object-top transition group-hover:scale-105"
                  />
                </div>
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <h3 className="font-bold">
                    {f.icon} {f.title}
                  </h3>
                  <p className="flex-1 text-sm text-neutral-600 dark:text-neutral-300">{f.text}</p>
                  <span className="mt-2 text-sm font-bold text-red-600 group-hover:underline">使ってみる →</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <p className="text-xs text-neutral-500">
          数字は公的なオープンデータを加工したもので、だいたいの目安です。データの出典は各ページに記載しています。
        </p>
      </div>
    </main>
  );
}
