"use client";

/**
 * サイトの上のメニュー
 *
 * - PC（画面の幅が広いとき）：ページへのリンクを横に並べる
 * - スマホ（画面の幅が狭いとき）：「≡」ボタンにまとめ、押すと開く
 *
 * 幅の判定は Tailwind の sm:（640px 以上）を使い、CSS だけで自動で切り替える。
 *
 * 右端に、住所で探すための虫眼鏡のボタンを置く（押すと検索窓が開く）。
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import HeaderSearch from "./HeaderSearch";

const PAGES = [
  { href: "/report/", label: "商圏レポート" },
  { href: "/population/", label: "人口・世帯・交通量" },
  { href: "/restaurants/", label: "飲食店マップ" },
  { href: "/rankings/", label: "ランキング" },
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // ページを移動したら、開いていたメニューを閉じる
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="print:hidden border-b border-neutral-200 dark:border-neutral-800">
      <nav className="mx-auto flex w-full max-w-[1600px] items-center gap-6 px-4 py-3 text-sm">
        <Link href="/" className="font-bold whitespace-nowrap">
          🗺️ 出店エリア分析ツール
        </Link>

        {/* PC：横に並べる */}
        <div className="hidden gap-6 sm:flex">
          {PAGES.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              className="whitespace-nowrap hover:underline"
            >
              {p.label}
            </Link>
          ))}
        </div>

        {/* 住所で探す（虫眼鏡のボタン）。右端に置く */}
        <div className="ml-auto">
          <HeaderSearch />
        </div>

        {/* スマホ：「≡」ボタン */}
        <button
          className="-ml-3 rounded border border-neutral-300 px-2 py-1 text-lg leading-none sm:hidden"
          aria-label="メニューを開く"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? "×" : "≡"}
        </button>
      </nav>

      {/* スマホ：開いたときのメニュー */}
      {open && (
        <div className="flex flex-col border-t border-neutral-200 px-4 py-2 text-sm sm:hidden dark:border-neutral-800">
          {PAGES.map((p) => (
            <Link key={p.href} href={p.href} className="py-2">
              {p.label}
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
