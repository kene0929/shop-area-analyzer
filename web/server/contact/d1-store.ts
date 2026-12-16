/**
 * 問い合わせの保存先（Cloudflare D1）
 *
 * D1 の中身は SQLite。表の作り方は db/contact-schema.sql と同じ。
 * 乗り換えるときは、ContactStore を満たす別の保存先（ほかのデータベース）を作って差し替える。
 * D1 の中身は `wrangler d1 export` で SQL ファイルに書き出せる。
 */
import type { ContactStore } from "./handler";

/** この処理で使う D1 の機能だけを書いた型（Cloudflare の型の一式を入れなくて済むように） */
export interface D1DatabaseLike {
  prepare(query: string): {
    bind(...values: unknown[]): { run(): Promise<unknown> };
    run(): Promise<unknown>;
  };
}

// db/contact-schema.sql と同じ内容。初めて保存するときに、表がなければ作る
const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  reply_email TEXT,
  page TEXT NOT NULL,
  device TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '未対応'
)`;

let tableReady = false; // 同じサーバーの中では、表の確認を1回だけにする

export function createD1Store(db: D1DatabaseLike): ContactStore {
  return {
    async save(submission, receivedAt) {
      if (!tableReady) {
        await db.prepare(CREATE_TABLE).run();
        tableReady = true;
      }
      // 値は「?」の場所に入れる（プレースホルダ）。入力を SQL の文に直接つなげないので、
      // 入力に SQL の命令が混ざっていても、ただの文字として保存される（SQL インジェクション対策）
      await db
        .prepare(
          "INSERT INTO contacts (id, created_at, category, message, reply_email, page, device) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          crypto.randomUUID(),
          receivedAt.toISOString(),
          submission.category,
          submission.message,
          submission.replyEmail,
          submission.page,
          submission.device,
        )
        .run();
    },
  };
}
