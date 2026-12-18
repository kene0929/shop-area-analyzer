/**
 * お問い合わせの中身の決まりごと（画面とサーバーの両方で使う）
 *
 * Cloudflare など特定のサービスには依存しない、ふつうの TypeScript だけで書く。
 * サーバーを乗り換えても、このファイルはそのまま使える。
 */

/** お問い合わせの種類（この中から選ぶ。これ以外は受け付けない） */
export const CONTACT_CATEGORIES = ["機能の提案", "不具合の報告", "データの誤り", "その他"] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

/** 内容の最大文字数 */
export const MESSAGE_MAX_LENGTH = 2000;
/** 返信先メールアドレスの最大文字数 */
const EMAIL_MAX_LENGTH = 254;
/** 送信元ページ（パス）の最大文字数 */
const PAGE_MAX_LENGTH = 200;

/** 送られてくる値（まだ信用できない） */
export type ContactInput = {
  category?: unknown;
  message?: unknown;
  replyEmail?: unknown;
  page?: unknown;
  device?: unknown;
  agreed?: unknown;
  turnstileToken?: unknown;
};

/** チェックを通った、保存してよい値 */
export type ContactSubmission = {
  category: ContactCategory;
  message: string;
  replyEmail: string | null; // 任意
  page: string; // どのページから送ったか（例：/rankings/）
  device: "mobile" | "desktop" | "unknown";
};

export type ValidationResult = { ok: true; value: ContactSubmission } | { ok: false; error: string };

/** 制御文字（改行とタブ以外）を取り除き、前後の空白を消す */
function cleanText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

/** メールアドレスのおおまかな形のチェック（細かすぎるチェックは正しいアドレスも弾くので、最低限にする） */
function looksLikeEmail(text: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
}

/**
 * 送られてきた値をチェックして、保存してよい形に整える
 *
 * - 決まった項目だけを取り出す（知らない項目は捨てる）
 * - 種類は決まった選択肢だけ、内容は必須で最大2,000文字、返信先は任意でメールの形
 * - 同意のチェックがない送信は受け付けない
 */
export function validateContact(input: ContactInput): ValidationResult {
  if (input.agreed !== true) return { ok: false, error: "プライバシーポリシーへの同意が必要です。" };

  if (typeof input.category !== "string" || !CONTACT_CATEGORIES.includes(input.category as ContactCategory)) {
    return { ok: false, error: "お問い合わせの種類を選んでください。" };
  }

  if (typeof input.message !== "string") return { ok: false, error: "内容を入力してください。" };
  const message = cleanText(input.message);
  if (!message) return { ok: false, error: "内容を入力してください。" };
  if (message.length > MESSAGE_MAX_LENGTH) {
    return { ok: false, error: `内容は${MESSAGE_MAX_LENGTH.toLocaleString()}文字以内で入力してください。` };
  }

  let replyEmail: string | null = null;
  if (input.replyEmail !== undefined && input.replyEmail !== null && input.replyEmail !== "") {
    if (typeof input.replyEmail !== "string") return { ok: false, error: "返信先メールアドレスの形が正しくありません。" };
    const email = cleanText(input.replyEmail);
    if (email) {
      if (email.length > EMAIL_MAX_LENGTH || !looksLikeEmail(email)) {
        return { ok: false, error: "返信先メールアドレスの形が正しくありません。" };
      }
      replyEmail = email;
    }
  }

  // 送信元ページは「/」で始まるパスだけを受け付ける（それ以外は記録しない）
  const page =
    typeof input.page === "string" && input.page.startsWith("/") ? input.page.slice(0, PAGE_MAX_LENGTH) : "unknown";
  const device = input.device === "mobile" || input.device === "desktop" ? input.device : "unknown";

  return { ok: true, value: { category: input.category as ContactCategory, message, replyEmail, page, device } };
}

/** 対応状況（管理ページで切り替える。最初は「未対応」） */
export const CONTACT_STATUSES = ["未対応", "対応中", "対応済み", "見送り"] as const;
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

/** 管理ページに出す1件分 */
export type ContactRecord = {
  id: string;
  createdAt: string;
  category: string;
  message: string;
  replyEmail: string | null;
  page: string;
  device: string;
  status: string;
};
