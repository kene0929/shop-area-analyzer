/**
 * 管理ページのログイン確認（Cloudflare Access）
 *
 * 管理ページと管理用の API（/admin/ と /api/admin/）は、Cloudflare Access で守る。
 * Access を通ってきた依頼には、Cloudflare が「Cf-Access-Jwt-Assertion」という署名付きの証明（JWT）を付ける。
 * ここではその証明が本物かを、Cloudflare が公開している鍵で毎回確かめる。
 * （Access の設定を間違えて守りが外れても、証明がなければ API は何も返さない＝二重の守り）
 *
 * 確かめること
 * - 署名が、自分の Access（チーム）の鍵で作られているか
 * - 宛先（aud）が、管理ページ用の Access アプリケーションか
 * - 発行元（iss）が自分のチームか、期限が切れていないか
 * - メールアドレスが、管理者として登録したもの（ADMIN_EMAILS）か
 */

export type AccessConfig = {
  teamDomain: string | undefined; // 例：xxxx.cloudflareaccess.com
  aud: string | undefined; // Access アプリケーションの「アプリケーション オーディエンス (AUD) タグ」
  adminEmails: string | undefined; // 管理者のメールアドレス（複数ならカンマ区切り）
};

export type AccessResult = { ok: true; email: string } | { ok: false; reason: string };

type Jwk = JsonWebKey & { kid?: string };

// 公開鍵は1時間だけ覚えておく（毎回取りに行かないように）
let cachedKeys: { teamDomain: string; keys: Jwk[]; fetchedAt: number } | null = null;
const KEY_CACHE_MS = 60 * 60 * 1000;

async function publicKeys(teamDomain: string, fetchImpl: typeof fetch): Promise<Jwk[]> {
  const now = Date.now();
  if (cachedKeys && cachedKeys.teamDomain === teamDomain && now - cachedKeys.fetchedAt < KEY_CACHE_MS) {
    return cachedKeys.keys;
  }
  const response = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`certs ${response.status}`);
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = body.keys ?? [];
  cachedKeys = { teamDomain, keys, fetchedAt: now };
  return keys;
}

/** JWT の各部分（Base64URL）を元に戻す */
function base64UrlDecode(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const decodeJson = (part: string): Record<string, unknown> =>
  JSON.parse(new TextDecoder().decode(base64UrlDecode(part))) as Record<string, unknown>;

/** 管理者のメールアドレスの一覧（小文字にそろえる） */
function adminList(adminEmails: string | undefined): string[] {
  return (adminEmails ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function verifyAccess(
  token: string | null,
  config: AccessConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<AccessResult> {
  // 設定が足りなければ、安全のため必ず「通さない」
  const admins = adminList(config.adminEmails);
  if (!config.teamDomain || !config.aud || admins.length === 0) return { ok: false, reason: "not configured" };
  if (!token) return { ok: false, reason: "no token" };

  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [headerPart, payloadPart, signaturePart] = parts;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = decodeJson(headerPart);
    payload = decodeJson(payloadPart);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (header.alg !== "RS256") return { ok: false, reason: "bad alg" };

  // 署名の確認
  const keys = await publicKeys(config.teamDomain, fetchImpl);
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, reason: "unknown key" };
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlDecode(signaturePart), signed);
  if (!valid) return { ok: false, reason: "bad signature" };

  // 中身の確認
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(config.aud)) return { ok: false, reason: "bad aud" };
  if (payload.iss !== `https://${config.teamDomain}`) return { ok: false, reason: "bad iss" };
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < nowSeconds) return { ok: false, reason: "expired" };
  if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + 60) return { ok: false, reason: "not yet valid" };

  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
  if (!admins.includes(email)) return { ok: false, reason: "not admin" };
  return { ok: true, email };
}
