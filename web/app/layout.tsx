import type { Metadata } from "next";

import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";

import "./globals.css";

// ※スマホで画面の幅に合わせて表示する設定（width: device-width）は、Next.js が最初から入れてくれる

export const metadata: Metadata = {
  title: { default: "出店エリア分析ツール（福岡市）", template: "%s | 出店エリア分析ツール" },
  description: "中小事業者の新規出店を、公的な統計データでサポートするツールです。人口・飲食店・駅・交通量を地図で確認できます。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
