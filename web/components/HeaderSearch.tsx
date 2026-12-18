"use client";

/**
 * ページの上（右端）に置く住所の検索
 *
 * ふだんは虫眼鏡のボタンだけを表示し、押すと検索窓が開きます。
 * どのページからでも住所を検索でき、見つかったら飲食店マップを開いて、その場所の商圏レポートを表示します。
 * 住所はURLに入れず、lib/place-request.ts を通して飲食店マップに渡します。
 */
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { searchPlace } from "@/lib/geocode";
import { requestPlace } from "@/lib/place-request";

const MAP_PATH = "/restaurants/";

export default function HeaderSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  // 開いているとき、検索窓の外をクリックしたら閉じる
  useEffect(() => {
    if (!open) return;
    const closeIfOutside = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", closeIfOutside);
    return () => document.removeEventListener("mousedown", closeIfOutside);
  }, [open]);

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
    setOpen(false);
    requestPlace(result.place);
    if (pathname !== MAP_PATH) router.push(MAP_PATH);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-label={open ? "住所の検索を閉じる" : "住所で探す"}
        aria-expanded={open}
        title="住所で探す"
        onClick={() => setOpen((o) => !o)}
        className={`grid h-8 w-8 place-items-center rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-800 ${
          open ? "bg-neutral-200 dark:bg-neutral-800" : ""
        }`}
      >
        {/* 虫眼鏡のアイコン */}
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <line x1="16.5" y1="16.5" x2="21" y2="21" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <form
          onSubmit={submit}
          role="search"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="fixed top-14 right-4 left-4 z-30 flex flex-col sm:absolute sm:top-full sm:right-0 sm:left-auto sm:mt-2 sm:w-[22rem] gap-1 rounded border border-neutral-300 bg-white p-2 shadow-lg dark:border-neutral-700 dark:bg-neutral-900"
        >
          <div className="flex gap-1">
            <input
              type="text"
              autoFocus
              aria-label="住所"
              className="select min-w-0 flex-1 py-1"
              placeholder="住所（例：中央区天神1-1）"
              value={input}
              maxLength={100}
              onChange={(e) => {
                setInput(e.target.value);
                setMessage(null);
              }}
            />
            <button
              type="submit"
              disabled={searching || !input.trim()}
              className="rounded bg-red-600 px-3 whitespace-nowrap text-white disabled:opacity-50"
            >
              {searching ? "検索中" : "検索"}
            </button>
          </div>
          {message && <p className="text-xs text-red-600">{message}</p>}
          <p className="text-xs text-neutral-500">福岡市内の住所で、その場所のまわりの店・人口・世帯を調べます。</p>
        </form>
      )}
    </div>
  );
}
