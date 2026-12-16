-- お問い合わせを保存する表（Cloudflare D1 = SQLite）
-- server/contact/d1-store.ts が、初めて保存するときに同じ表を自動で作る。
-- 手で作る場合は、D1 の「コンソール」にこの文を貼り付けて実行する。
--
-- 保存しないもの：名前、IP アドレス（ボット確認のためだけに使う）
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,           -- 問い合わせごとの番号（ランダムな文字列）
  created_at TEXT NOT NULL,      -- 受け付けた日時（世界標準時、ISO 8601）
  category TEXT NOT NULL,        -- 種類：機能の提案／不具合の報告／データの誤り／その他
  message TEXT NOT NULL,         -- 内容（2,000文字まで）
  reply_email TEXT,              -- 返信先メールアドレス（任意。書かなければ空）
  page TEXT NOT NULL,            -- どのページから送ったか（例：/rankings/）
  device TEXT NOT NULL,          -- mobile / desktop / unknown
  status TEXT NOT NULL DEFAULT '未対応'  -- 対応状況：未対応／対応中／対応済み／見送り
);
