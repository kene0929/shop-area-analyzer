"use client";

/**
 * トップページの大きな住所の検索窓
 *
 * 検索すると飲食店マップを開き、その場所の商圏レポートを表示します（処理は useAddressSearch.ts と共通）。
 */
import { useAddressSearch } from "./useAddressSearch";

export default function HomeSearch() {
  const { input, change, searching, message, submit } = useAddressSearch();

  return (
    <form onSubmit={submit} role="search" className="flex w-full max-w-xl flex-col gap-2">
      <div className="flex gap-2">
        <input
          type="text"
          aria-label="住所"
          className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-4 py-3 text-base text-neutral-900 shadow-sm focus:border-red-500 focus:outline-none dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
          placeholder="例：中央区天神1-1"
          value={input}
          maxLength={100}
          onChange={(e) => change(e.target.value)}
        />
        <button
          type="submit"
          disabled={searching || !input.trim()}
          className="rounded-lg bg-red-600 px-5 text-base font-bold whitespace-nowrap text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
        >
          {searching ? "検索中…" : "調べる"}
        </button>
      </div>
      {message && <p className="text-sm text-red-600">{message}</p>}
    </form>
  );
}
