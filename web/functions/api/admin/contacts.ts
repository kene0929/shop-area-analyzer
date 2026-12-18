/**
 * 管理用：問い合わせの一覧 … GET /api/admin/contacts
 *
 * Cloudflare Access で守ったうえで、ここでも Access の証明を確かめる（server/admin/access.ts）。
 * 必要な設定（Pages の「設定」→ 本番）：ACCESS_TEAM_DOMAIN、ACCESS_AUD、ADMIN_EMAILS
 */
import { createAdminStore } from "../../../server/admin/contacts-store";
import { guardAdmin, json, type AdminEnv } from "../../../server/admin/guard";

export async function onRequestGet(context: { request: Request; env: AdminEnv }): Promise<Response> {
  const denied = await guardAdmin(context.request, context.env);
  if (denied) return denied;
  try {
    const contacts = await createAdminStore(context.env.DB!).list();
    return json(200, { ok: true, contacts });
  } catch (error) {
    console.error("admin: list failed", error instanceof Error ? error.name : "unknown");
    return json(500, { ok: false, error: "一覧を読み込めませんでした。" });
  }
}

export function onRequest(): Response {
  return json(405, { ok: false, error: "方法が正しくありません。" });
}
