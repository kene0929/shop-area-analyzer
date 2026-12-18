"use client";

/**
 * 住所を検索して、飲食店マップの商圏レポートを開く（ページ上の虫眼鏡と、トップページの検索窓で使う）
 *
 * 見つかった場所は lib/place-request.ts を通して飲食店マップに渡す（住所はURLに入れない）。
 */
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { searchPlace } from "@/lib/geocode";
import { requestPlace } from "@/lib/place-request";

const MAP_PATH = "/restaurants/";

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
    if (pathname !== MAP_PATH) router.push(MAP_PATH);
  };

  const change = (value: string) => {
    setInput(value);
    setMessage(null);
  };

  return { input, change, searching, message, submit };
}
