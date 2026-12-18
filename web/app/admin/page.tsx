import type { Metadata } from "next";

import AdminContacts from "@/components/AdminContacts";

// 管理ページ：検索エンジンに載せない（守りは Cloudflare Access と、API 側のログイン確認で行う）
export const metadata: Metadata = {
  title: "管理：お問い合わせ",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return (
    <main className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">🔒 お問い合わせの管理</h1>
      <AdminContacts />
    </main>
  );
}
