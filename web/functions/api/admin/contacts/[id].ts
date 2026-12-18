/**
 * 管理用：1件の対応状況の変更・削除
 * - PATCH  /api/admin/contacts/:id  { "status": "対応済み" }
 * - DELETE /api/admin/contacts/:id
 */
import { createAdminStore, isContactId, isContactStatus } from "../../../../server/admin/contacts-store";
import { guardAdmin, json, type AdminEnv } from "../../../../server/admin/guard";

type Context = { request: Request; env: AdminEnv; params: { id?: string | string[] } };

function contactId(params: Context["params"]): string | null {
  const id = typeof params.id === "string" ? params.id : "";
  return isContactId(id) ? id : null;
}

export async function onRequestPatch(context: Context): Promise<Response> {
  const denied = await guardAdmin(context.request, context.env);
  if (denied) return denied;
  const id = contactId(context.params);
  if (!id) return json(400, { ok: false, error: "番号が正しくありません。" });

  let status: unknown;
  try {
    status = ((await context.request.json()) as { status?: unknown }).status;
  } catch {
    return json(400, { ok: false, error: "送信の形式が正しくありません。" });
  }
  if (!isContactStatus(status)) return json(400, { ok: false, error: "対応状況が正しくありません。" });

  try {
    const changed = await createAdminStore(context.env.DB!).setStatus(id, status);
    return changed ? json(200, { ok: true }) : json(404, { ok: false, error: "見つかりませんでした。" });
  } catch (error) {
    console.error("admin: update failed", error instanceof Error ? error.name : "unknown");
    return json(500, { ok: false, error: "変更できませんでした。" });
  }
}

export async function onRequestDelete(context: Context): Promise<Response> {
  const denied = await guardAdmin(context.request, context.env);
  if (denied) return denied;
  const id = contactId(context.params);
  if (!id) return json(400, { ok: false, error: "番号が正しくありません。" });
  try {
    const removed = await createAdminStore(context.env.DB!).remove(id);
    return removed ? json(200, { ok: true }) : json(404, { ok: false, error: "見つかりませんでした。" });
  } catch (error) {
    console.error("admin: delete failed", error instanceof Error ? error.name : "unknown");
    return json(500, { ok: false, error: "削除できませんでした。" });
  }
}

export function onRequest(): Response {
  return json(405, { ok: false, error: "方法が正しくありません。" });
}
