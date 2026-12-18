"use client";

/**
 * 住所の検索窓（飲食店マップの操作パネルに置く）
 *
 * 「検索」を押したときだけ国土地理院の住所検索を呼び、見つかった場所を onFound で親に渡します。
 * 入力した住所はこのサイトには保存しません。
 */
import { useState } from "react";

import type { Place } from "@/lib/area";
import { searchPlace } from "@/lib/geocode";

type Props = {
  current: Place | null; // いま選んでいる検索結果（なければ null）
  onFound: (place: Place) => void;
  onClear: () => void;
};

export default function AddressSearch({ current, onFound, onClear }: Props) {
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
    if (result.ok) {
      onFound(result.place);
    } else {
      setMessage(result.message);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1 text-sm">
      <span className="text-neutral-600 dark:text-neutral-300">住所で探す</span>
      <div className="flex gap-1">
        <input
          type="text"
          className="select min-w-0 flex-1"
          placeholder="例：中央区天神1-1"
          value={input}
          maxLength={100}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          type="submit"
          disabled={searching || !input.trim()}
          className="rounded bg-red-600 px-3 text-white disabled:opacity-50"
        >
          {searching ? "検索中" : "検索"}
        </button>
      </div>
      {message && <p className="text-xs text-red-600">{message}</p>}
      {current && (
        <p className="text-xs">
          見つかった場所：{current.label}
          <button type="button" onClick={onClear} className="ml-2 text-blue-600 underline dark:text-blue-400">
            解除
          </button>
        </p>
      )}
    </form>
  );
}
