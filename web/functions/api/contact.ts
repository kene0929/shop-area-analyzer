/**
 * お問い合わせの受け付け口（Cloudflare Pages Functions）… POST /api/contact
 *
 * Cloudflare 専用なのは、このファイルの「入口」の部分だけ。
 * 中身の処理は server/contact/handler.ts にあり、保存先（D1）とボット確認（Turnstile）を部品として渡している。
 *
 * Cloudflare 側で必要な設定（Pages の「設定」）
 * - バインディング：D1 データベースを変数名 DB で追加
 * - 変数とシークレット：TURNSTILE_SECRET（Turnstile のシークレットキー）を「シークレット」として追加
 */
import { createD1Store, type D1DatabaseLike } from "../../server/contact/d1-store";
import { handleContact } from "../../server/contact/handler";
import { createTurnstileChecker } from "../../server/contact/turnstile";

type Env = {
  DB?: D1DatabaseLike;
  TURNSTILE_SECRET?: string;
};

/** 返事の共通の設定（どこにも保存させない・中身の種類を決める） */
const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS });

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) return json(503, { ok: false, error: "ただいま受け付けを停止しています。" });
  try {
    const result = await handleContact(request, {
      store: createD1Store(env.DB),
      botChecker: createTurnstileChecker(env.TURNSTILE_SECRET),
    });
    return json(result.status, result.body);
  } catch (error) {
    // 問い合わせの中身はログに出さない。エラーの種類だけを残す
    console.error("contact: failed", error instanceof Error ? error.name : "unknown");
    return json(500, { ok: false, error: "送信できませんでした。時間をおいてもう一度お試しください。" });
  }
}

/** POST 以外は受け付けない */
export function onRequest(): Response {
  return json(405, { ok: false, error: "送信の方法が正しくありません。" });
}
