"use client";

/**
 * 住所を検索して、商圏レポートを開く（ページ上の虫眼鏡と、トップページの検索窓で使う）
 *
 * 見つかった場所は lib/place-request.ts を通して渡す（住所はURLに入れない）。
 * 飲食店マップを見ているときは、そのまま飲食店マップの商圏レポートのタブに出す。
 * それ以外のページからは、商圏レポートのページ（/report/）に移る。
 */
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { searchPlace } from "@/lib/geocode";
import { requestPlace } from "@/lib/place-request";

const REPORT_PATH = "/report/";
const PAGES_WITH_REPORT = ["/report/", "/restaurants/"]; // 場所を受け取れるページ

export function useAddressSearch(onFound?: () => void) {
  const router = useRouter();
  const pathname = usePathname();
  const [input, setInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searching) return;
    setSearching(true);
    setMessage(null);
    const result = await searchPlace(input);
    setSearching(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    onFound?.();
    requestPlace(result.place);
    if (!PAGES_WITH_REPORT.includes(pathname)) router.push(REPORT_PATH);
  };

  const change = (value: string) => {
    setInput(value);
    setMessage(null);
  };

  return { input, change, searching, message, submit };
}
