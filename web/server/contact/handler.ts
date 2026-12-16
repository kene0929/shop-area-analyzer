/**
 * お問い合わせを受け取る処理の本体（どのサーバーでも動く書き方）
 *
 * Cloudflare 専用の部分（保存先の D1、ボット確認の Turnstile）は「部品」として外から渡す。
 * サーバーを乗り換えるときは、部品（store.ts と bot-check.ts の実装）を差し替えるだけでよい。
 *
 * 安全のための決まりごと
 * - 自分のサイトから送られた依頼だけ受け付ける（Origin の確認）
 * - 大きすぎる送信は読まずに断る
 * - 入力は lib/contact.ts で必ずチェックしてから保存する
 * - ボット確認はサーバー側で毎回行う（画面側の確認だけだと簡単にすり抜けられるため）
 * - 問い合わせの中身や IP アドレスはログに出さない・保存しない
 */
import { validateContact, type ContactInput, type ContactSubmission } from "../../lib/contact";

/** 保存先の部品（今は D1。乗り換えるときはこれを実装した別の部品を渡す） */
export interface ContactStore {
  save(submission: ContactSubmission, receivedAt: Date): Promise<void>;
}

/** ボット確認の部品（今は Turnstile） */
export interface BotChecker {
  /** token：画面のボット確認で発行された印、ip：確認のためだけに使い、保存しない */
  verify(token: string, ip: string | null): Promise<boolean>;
}

/** 受け取る依頼のうち、この処理で使う部分だけ */
export type IncomingRequest = {
  url: string;
  method: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
};

export type HandlerResult = { status: number; body: { ok: boolean; error?: string } };

/** 1回の送信の大きさの上限（内容2,000文字の日本語でも十分おさまる大きさ） */
export const MAX_BODY_BYTES = 16 * 1024;

const fail = (status: number, error: string): HandlerResult => ({ status, body: { ok: false, error } });

export async function handleContact(
  request: IncomingRequest,
  deps: { store: ContactStore; botChecker: BotChecker },
): Promise<HandlerResult> {
  if (request.method !== "POST") return fail(405, "送信の方法が正しくありません。");

  // 自分のサイトのページから送られたものだけ受け付ける（ほかのサイトから勝手に送らせることを防ぐ）
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) return fail(403, "このページからは送信できません。");

  if (!(request.headers.get("Content-Type") ?? "").includes("application/json")) {
    return fail(415, "送信の形式が正しくありません。");
  }
  const declaredLength = Number(request.headers.get("Content-Length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return fail(413, "送信する内容が大きすぎます。");

  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return fail(413, "送信する内容が大きすぎます。");

  let input: ContactInput;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    input = parsed as ContactInput;
  } catch {
    return fail(400, "送信の形式が正しくありません。");
  }

  const result = validateContact(input);
  if (!result.ok) return fail(400, result.error);

  // ボット確認（入力チェックのあとに行い、明らかにおかしい送信では外部への確認をしない）
  const token = typeof input.turnstileToken === "string" ? input.turnstileToken : "";
  if (!token) return fail(400, "ロボットでないことの確認が終わっていません。");
  const human = await deps.botChecker.verify(token, request.headers.get("CF-Connecting-IP"));
  if (!human) return fail(403, "ロボットでないことの確認に失敗しました。ページを再読み込みして、もう一度お試しください。");

  await deps.store.save(result.value, new Date());
  return { status: 200, body: { ok: true } };
}
