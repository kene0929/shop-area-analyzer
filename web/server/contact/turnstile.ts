/**
 * ボット確認（Cloudflare Turnstile）
 *
 * 画面のボット確認で発行された印（token）が本物かを、Cloudflare に問い合わせて確かめる。
 * シークレットキーはコードに書かず、Cloudflare Pages の「シークレット」（TURNSTILE_SECRET）に置く。
 * 乗り換えるときは、BotChecker を満たす別の確認（reCAPTCHA など）に差し替える。
 */
import type { BotChecker } from "./handler";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function createTurnstileChecker(secret: string | undefined): BotChecker {
  return {
    async verify(token, ip) {
      // シークレットキーが設定されていなければ、安全のため必ず「確認失敗」にする
      if (!secret) return false;
      const form = new FormData();
      form.append("secret", secret);
      form.append("response", token);
      if (ip) form.append("remoteip", ip); // 確認のためだけに送り、保存はしない
      try {
        const response = await fetch(VERIFY_URL, { method: "POST", body: form });
        if (!response.ok) return false;
        const result = (await response.json()) as { success?: boolean };
        return result.success === true;
      } catch {
        return false;
      }
    },
  };
}
