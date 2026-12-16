"use client";

/**
 * お問い合わせフォーム
 *
 * - 送り先は同じサイトの /api/contact（HTTPS）。メールアドレスはどこにも表示しない
 * - ボット確認に Cloudflare Turnstile を使う（確認の結果はサーバー側でも必ず確かめる）
 * - 名前は聞かない。返信先メールアドレスは任意
 */
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

import { CONTACT_CATEGORIES, MESSAGE_MAX_LENGTH, validateContact, type ContactCategory } from "@/lib/contact";

// Turnstile のサイトキー（公開してよいキー）。本番は Cloudflare Pages の環境変数で設定する。
// 手元の開発サーバーでは、Cloudflare が用意している「必ず通るテスト用のキー」を使う
const TEST_SITE_KEY = "1x00000000000000000000AA";
const SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? (process.env.NODE_ENV === "development" ? TEST_SITE_KEY : "");

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId?: string): void;
  remove(widgetId?: string): void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

export default function ContactForm() {
  const [category, setCategory] = useState<ContactCategory | "">("");
  const [message, setMessage] = useState("");
  const [replyEmail, setReplyEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [token, setToken] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [scriptReady, setScriptReady] = useState(false);
  const widgetRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  // Turnstile の確認欄を表示する（スクリプトの読み込みが終わってから）
  useEffect(() => {
    if (!scriptReady || !SITE_KEY || !widgetRef.current || !window.turnstile || widgetId.current) return;
    widgetId.current = window.turnstile.render(widgetRef.current, {
      sitekey: SITE_KEY,
      language: "ja",
      callback: (t: string) => setToken(t),
      "expired-callback": () => setToken(""),
      "error-callback": () => setToken(""),
    });
    return () => {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [scriptReady]);

  /** どのページから来たか（同じサイトのページのときだけ、そのパスを記録する） */
  const fromPage = () => {
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      return ref && ref.origin === window.location.origin ? ref.pathname : window.location.pathname;
    } catch {
      return window.location.pathname;
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const payload = {
      category,
      message,
      replyEmail,
      agreed,
      page: fromPage(),
      device: window.matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
      turnstileToken: token,
    };
    // 画面でも同じルールでチェックする（サーバーでも必ずもう一度チェックされる）
    const checked = validateContact(payload);
    if (!checked.ok) return setStatus({ kind: "error", message: checked.error });
    if (!token) return setStatus({ kind: "error", message: "ロボットでないことの確認が終わるまでお待ちください。" });

    setStatus({ kind: "sending" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error ?? "送信できませんでした。時間をおいてもう一度お試しください。");
      setStatus({ kind: "sent" });
      setCategory("");
      setMessage("");
      setReplyEmail("");
      setAgreed(false);
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "送信できませんでした。" });
    } finally {
      // 確認の印は1回しか使えないので、送信のたびに確認をやり直す
      setToken("");
      if (widgetId.current) window.turnstile?.reset(widgetId.current);
    }
  };

  if (status.kind === "sent") {
    return (
      <div className="rounded-lg border border-green-300 bg-green-50 p-4 text-sm text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-100">
        <p className="font-bold">送信しました。ありがとうございます。</p>
        <p className="mt-1">いただいた内容は、今後の改善の参考にさせていただきます。</p>
        <button className="mt-3 text-blue-600 underline dark:text-blue-400" onClick={() => setStatus({ kind: "idle" })}>
          続けて送る
        </button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
      />

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">
          お問い合わせの種類 <span className="text-red-600">（必須）</span>
        </span>
        <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ContactCategory)} required>
          <option value="" disabled>
            選んでください
          </option>
          {CONTACT_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">
          内容 <span className="text-red-600">（必須）</span>
        </span>
        <textarea
          className="min-h-40 rounded border border-neutral-300 p-2 dark:border-neutral-700 dark:bg-neutral-900"
          value={message}
          maxLength={MESSAGE_MAX_LENGTH}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="例：〇〇駅のランキングで、△△の数が実際と違うようです。"
          required
        />
        <span className="self-end text-xs text-neutral-500">
          {message.length.toLocaleString()} / {MESSAGE_MAX_LENGTH.toLocaleString()} 文字
        </span>
        <span className="text-xs text-neutral-500">
          お名前・電話番号・住所など、お問い合わせに必要のない個人情報は書かないでください。
        </span>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-semibold">返信先メールアドレス（任意）</span>
        <input
          type="email"
          className="rounded border border-neutral-300 p-2 dark:border-neutral-700 dark:bg-neutral-900"
          value={replyEmail}
          onChange={(e) => setReplyEmail(e.target.value)}
          autoComplete="email"
          placeholder="返事がほしい場合だけ入力してください"
        />
      </label>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          <Link href="/privacy/" className="text-blue-600 underline dark:text-blue-400" target="_blank">
            プライバシーポリシー
          </Link>
          に同意します <span className="text-red-600">（必須）</span>
        </span>
      </label>

      {SITE_KEY ? (
        <div ref={widgetRef} />
      ) : (
        <p className="text-sm text-red-600">ただいまお問い合わせの受け付けを準備中です。</p>
      )}

      {status.kind === "error" && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-100">
          {status.message}
        </p>
      )}

      <button
        type="submit"
        className="self-start rounded bg-neutral-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
        disabled={status.kind === "sending" || !SITE_KEY}
      >
        {status.kind === "sending" ? "送信しています…" : "送信する"}
      </button>
    </form>
  );
}
