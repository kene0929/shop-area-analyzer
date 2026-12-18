/**
 * 管理用 API の共通の入口：ログイン確認と、返事の形をそろえる
 */
import { verifyAccess } from "./access";
import type { D1AdminLike } from "./contacts-store";

export type AdminEnv = {
  DB?: D1AdminLike;
  ACCESS_TEAM_DOMAIN?: string; // 例：xxxx.cloudflareaccess.com
  ACCESS_AUD?: string; // Access アプリケーションの AUD タグ
  ADMIN_EMAILS?: string; // 管理者のメールアドレス（カンマ区切り）
};

const HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: HEADERS });

/**
 * ログインしている管理者からの依頼かを確かめる。通してよければ null、だめなら断る返事を返す。
 * 変更（PATCH・DELETE）は、自分のサイトのページから送られたものだけ受け付ける（ほかのサイトから勝手に操作させない）。
 */
export async function guardAdmin(request: Request, env: AdminEnv): Promise<Response | null> {
  const result = await verifyAccess(request.headers.get("Cf-Access-Jwt-Assertion"), {
    teamDomain: env.ACCESS_TEAM_DOMAIN,
    aud: env.ACCESS_AUD,
    adminEmails: env.ADMIN_EMAILS,
  });
  if (!result.ok) {
    // 理由（例：not admin）だけを残し、メールアドレスや証明の中身はログに出さない
    console.warn("admin: denied", result.reason);
    return json(403, { ok: false, error: "このページを見る権限がありません。" });
  }
  if (request.method !== "GET") {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== new URL(request.url).origin) {
      return json(403, { ok: false, error: "このページからは操作できません。" });
    }
  }
  if (!env.DB) return json(503, { ok: false, error: "データベースがつながっていません。" });
  return null;
}
