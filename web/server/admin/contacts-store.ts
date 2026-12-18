/**
 * 管理ページ用：問い合わせの一覧・対応状況の変更・削除（Cloudflare D1）
 *
 * 値はすべて「?」の場所に入れる（SQL インジェクション対策）。
 */
import { CONTACT_STATUSES, type ContactRecord, type ContactStatus } from "../../lib/contact";

/** この処理で使う D1 の機能だけを書いた型 */
export interface D1AdminLike {
  prepare(query: string): {
    bind(...values: unknown[]): {
      all<T = unknown>(): Promise<{ results?: T[] }>;
      run(): Promise<{ meta?: { changes?: number } }>;
    };
    all<T = unknown>(): Promise<{ results?: T[] }>;
  };
}

type Row = {
  id: string;
  created_at: string;
  category: string;
  message: string;
  reply_email: string | null;
  page: string;
  device: string;
  status: string;
};

/** 一度に出す最大の件数 */
export const LIST_LIMIT = 500;

/** id はランダムな UUID の形だけを受け付ける */
export const isContactId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export const isContactStatus = (value: unknown): value is ContactStatus =>
  typeof value === "string" && (CONTACT_STATUSES as readonly string[]).includes(value);

export function createAdminStore(db: D1AdminLike) {
  return {
    async list(): Promise<ContactRecord[]> {
      try {
        const { results = [] } = await db
          .prepare("SELECT * FROM contacts ORDER BY created_at DESC LIMIT ?")
          .bind(LIST_LIMIT)
          .all<Row>();
        return results.map((r) => ({
          id: r.id,
          createdAt: r.created_at,
          category: r.category,
          message: r.message,
          replyEmail: r.reply_email,
          page: r.page,
          device: r.device,
          status: r.status,
        }));
      } catch (error) {
        // まだ1件も届いておらず、表が作られていないときは空の一覧にする
        if (error instanceof Error && /no such table/i.test(error.message)) return [];
        throw error;
      }
    },
    /** 変えられたら true（その id がなければ false） */
    async setStatus(id: string, status: ContactStatus): Promise<boolean> {
      const result = await db.prepare("UPDATE contacts SET status = ? WHERE id = ?").bind(status, id).run();
      return (result.meta?.changes ?? 0) > 0;
    },
    /** 消せたら true（その id がなければ false） */
    async remove(id: string): Promise<boolean> {
      const result = await db.prepare("DELETE FROM contacts WHERE id = ?").bind(id).run();
      return (result.meta?.changes ?? 0) > 0;
    },
  };
}
