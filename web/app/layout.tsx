import type { Metadata } from "next";
import Link from "next/link";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "出店エリア分析ツール（福岡市）", template: "%s | 出店エリア分析ツール" },
  description: "中小事業者の新規出店を、公的な統計データでサポートするツールです。人口・飲食店・駅・交通量を地図で確認できます。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <header className="border-b border-neutral-200 dark:border-neutral-800">
          <nav className="mx-auto flex w-full max-w-[1600px] items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="font-bold">
              🗺️ 出店エリア分析ツール
            </Link>
            <Link href="/population/" className="hover:underline">
              人口・交通量
            </Link>
            <Link href="/restaurants/" className="hover:underline">
              飲食店マップ
            </Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
