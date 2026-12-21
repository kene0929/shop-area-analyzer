/** サイトの一番下（お問い合わせとプライバシーポリシーへのリンク） */
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="mt-auto border-t print:hidden border-neutral-200 dark:border-neutral-800">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 text-xs text-neutral-500">
        <Link href="/contact/" className="hover:underline">
          お問い合わせ
        </Link>
        <Link href="/privacy/" className="hover:underline">
          プライバシーポリシー
        </Link>
        <span className="ml-auto">データは各ページに記載の公的なオープンデータを加工して作成しています。</span>
      </div>
    </footer>
  );
}
