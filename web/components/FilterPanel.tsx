"use client";

/**
 * 操作パネル（プルダウンやボタンをまとめる枠）
 *
 * - PC（画面の幅が広いとき）：左側にいつも表示する
 * - スマホ（画面の幅が狭いとき）：「絞り込み」ボタンだけを出し、押すと開く。
 *   こうすると、ページを開いたときに地図がすぐ見える
 *
 * 幅の判定は Tailwind の lg:（1024px 以上）を使い、CSS だけで自動で切り替える。
 */
import { useState } from "react";

type Props = {
  summary: string; // スマホでボタンの横に出す、今の絞り込みの内容（例：「麺類 ／ 天神駅 徒歩10分」）
  children: React.ReactNode;
};

export default function FilterPanel({ summary, children }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <div className="w-full shrink-0 lg:w-64">
      {/* スマホ：開け閉めのボタン */}
      <button
        className="flex w-full items-center justify-between rounded border border-neutral-300 px-3 py-2 text-sm lg:hidden"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="font-bold">絞り込み {open ? "▲" : "▼"}</span>
        <span className="ml-2 truncate text-neutral-500">{summary}</span>
      </button>

      {/* 中身：PCではいつも表示、スマホでは開いたときだけ表示 */}
      <aside className={`${open ? "flex" : "hidden"} mt-3 flex-col gap-3 lg:mt-0 lg:flex`}>{children}</aside>
    </div>
  );
}
