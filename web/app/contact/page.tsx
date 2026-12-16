import type { Metadata } from "next";

import ContactForm from "@/components/ContactForm";

export const metadata: Metadata = {
  title: "お問い合わせ",
  description: "出店エリア分析ツールへの機能の提案・不具合の報告・データの誤りのお知らせはこちらから。",
};

export default function ContactPage() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold">✉️ お問い合わせ</h1>
      <p className="text-sm text-neutral-600 dark:text-neutral-400">
        機能の提案、不具合の報告、データの誤りのお知らせなどをお送りください。
        すべてのお問い合わせに返信できるとは限りません。あらかじめご了承ください。
      </p>
      <ContactForm />
    </main>
  );
}
