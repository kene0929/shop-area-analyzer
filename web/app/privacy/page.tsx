import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "プライバシーポリシー",
  description: "出店エリア分析ツールの個人情報の取り扱いについて。",
};

/** 制定日・改定日（内容を変えたら更新する） */
const ESTABLISHED = "2026年12月16日";
const REVISED = "2026年12月18日";

export default function PrivacyPage() {
  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col gap-5 p-4 text-sm leading-relaxed">
      <h1 className="text-2xl font-bold">プライバシーポリシー</h1>
      <p>
        出店エリア分析ツール（以下「本サイト」）は、利用者の個人情報を次のとおり取り扱います。
      </p>

      <Section title="1. 集める情報">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <Link href="/contact/" className="text-blue-600 underline dark:text-blue-400">
              お問い合わせフォーム
            </Link>
            で送られた内容：お問い合わせの種類、本文、返信先メールアドレス（任意）
          </li>
          <li>お問い合わせを送ったページと、スマートフォンかパソコンかの区別（不具合を再現するため。自動で記録）</li>
          <li>本サイトは、お名前・住所・電話番号を集めません。</li>
        </ul>
      </Section>

      <Section title="2. 使う目的">
        <ul className="list-disc space-y-1 pl-5">
          <li>お問い合わせへの対応と、返信先メールアドレスが書かれている場合の返信</li>
          <li>本サイトの機能やデータの改善</li>
        </ul>
        <p>これ以外の目的には使いません。</p>
      </Section>

      <Section title="3. 保存する期間">
        <p>
          お問い合わせの内容は、対応が終わってから1年以内に削除します。法令で保存が求められる場合は、その期間保存します。
        </p>
      </Section>

      <Section title="4. 第三者への提供">
        <p>法令に基づく場合を除き、本人の同意なく第三者に提供しません。</p>
      </Section>

      <Section title="5. 利用している外部のサービス">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Cloudflare（本サイトの配信、お問い合わせの保存、ロボットによる送信を防ぐ確認「Turnstile」、アクセス数の計測「Web
            Analytics」）。確認と計測のため、IPアドレスや利用環境の情報が Cloudflare
            で処理されます。本サイトがIPアドレスを保存することはありません。アクセス数の計測には、利用者を見分けるためのCookieは使われません。
          </li>
          <li>OpenFreeMap（背景の地図の表示）。地図を表示するとき、地図の画像の取得のため、利用環境の情報が送られます。</li>
          <li>
            国土地理院の住所検索（ページ上の虫眼鏡のボタンと、飲食店マップの「住所で探す」）。検索したとき、場所を調べるために入力した住所と利用環境の情報が国土地理院に送られます。入力した住所を本サイトが保存することはありません。
          </li>
        </ul>
      </Section>

      <Section title="6. 安全のための取り組み">
        <p>
          お問い合わせの送信は暗号化された通信（HTTPS）で行い、保存した内容は運営者だけが確認できる場所で管理します。
        </p>
      </Section>

      <Section title="7. 開示・訂正・削除のご依頼">
        <p>
          ご自身が送ったお問い合わせの削除などを希望される場合は、
          <Link href="/contact/" className="text-blue-600 underline dark:text-blue-400">
            お問い合わせフォーム
          </Link>
          からお知らせください。送信した日時と内容が分かる情報を添えていただくと、確実に対応できます。
        </p>
      </Section>

      <Section title="8. このポリシーの変更">
        <p>内容を変更する場合は、このページでお知らせします。</p>
      </Section>

      <p className="text-neutral-500">
        制定：{ESTABLISHED}／改定：{REVISED}
      </p>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}
