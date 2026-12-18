"use client";

/**
 * 管理ページ：届いた問い合わせの一覧（新しい順）
 * - 対応状況の切り替え、削除（確認してから）
 * - 中身は API（/api/admin/contacts）から読む。ページ自体にはデータを入れない
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { CONTACT_STATUSES, type ContactRecord } from "@/lib/contact";

type Filter = "未完了" | "すべて" | (typeof CONTACT_STATUSES)[number];
const FILTERS: Filter[] = ["未完了", "すべて", ...CONTACT_STATUSES];
const DONE = new Set(["対応済み", "見送り"]);

const STATUS_COLOR: Record<string, string> = {
  未対応: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  対応中: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  対応済み: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
  見送り: "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
};

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "medium", timeStyle: "short" });

async function callApi(path: string, init?: RequestInit): Promise<{ ok: boolean; error?: string; contacts?: ContactRecord[] }> {
  const response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin" });
  const body = await response.json().catch(() => null);
  if (!body) return { ok: false, error: `読み込めませんでした（${response.status}）。ログインし直してください。` };
  return body;
}

export default function AdminContacts() {
  const [contacts, setContacts] = useState<ContactRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("未完了");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const result = await callApi("/api/admin/contacts");
    if (result.ok) setContacts(result.contacts ?? []);
    else setError(result.error ?? "読み込めませんでした。");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 最初に一覧を読み込む
    void load();
  }, [load]);

  const shown = useMemo(() => {
    if (!contacts) return [];
    if (filter === "すべて") return contacts;
    if (filter === "未完了") return contacts.filter((c) => !DONE.has(c.status));
    return contacts.filter((c) => c.status === filter);
  }, [contacts, filter]);

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const c of contacts ?? []) result[c.status] = (result[c.status] ?? 0) + 1;
    return result;
  }, [contacts]);

  async function changeStatus(id: string, status: string) {
    setBusyId(id);
    const result = await callApi(`/api/admin/contacts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setBusyId(null);
    if (result.ok) setContacts((list) => list?.map((c) => (c.id === id ? { ...c, status } : c)) ?? null);
    else setError(result.error ?? "変更できませんでした。");
  }

  async function remove(contact: ContactRecord) {
    const preview = contact.message.length > 40 ? `${contact.message.slice(0, 40)}…` : contact.message;
    if (!window.confirm(`この問い合わせを削除します。元に戻せません。\n\n「${preview}」`)) return;
    setBusyId(contact.id);
    const result = await callApi(`/api/admin/contacts/${contact.id}`, { method: "DELETE" });
    setBusyId(null);
    if (result.ok) setContacts((list) => list?.filter((c) => c.id !== contact.id) ?? null);
    else setError(result.error ?? "削除できませんでした。");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => {
          const count =
            f === "すべて"
              ? (contacts?.length ?? 0)
              : f === "未完了"
                ? (contacts ?? []).filter((c) => !DONE.has(c.status)).length
                : (counts[f] ?? 0);
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1 text-sm ${
                filter === f
                  ? "border-red-600 bg-red-600 text-white"
                  : "border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              }`}
            >
              {f}（{count}）
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto rounded border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          ↻ 読み込み直す
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
          {error}
        </p>
      )}

      {contacts === null && !error && <p className="text-sm text-neutral-500">読み込み中…</p>}
      {contacts !== null && shown.length === 0 && (
        <p className="text-sm text-neutral-500">この条件の問い合わせはありません。</p>
      )}

      <ul className="flex flex-col gap-3">
        {shown.map((c) => (
          <li
            key={c.id}
            className={`flex flex-col gap-2 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800 ${
              busyId === c.id ? "opacity-50" : ""
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className={`rounded px-2 py-0.5 text-xs font-bold ${STATUS_COLOR[c.status] ?? STATUS_COLOR["見送り"]}`}>
                {c.status}
              </span>
              <span className="font-bold">{c.category}</span>
              <span className="text-neutral-500">{formatDate(c.createdAt)}</span>
              <span className="text-neutral-500">
                {c.page}・{c.device === "mobile" ? "スマホ" : c.device === "desktop" ? "パソコン" : "不明"}
              </span>
            </div>
            {/* 内容は文字としてそのまま出す（HTML として読まない） */}
            <p className="text-sm break-words whitespace-pre-wrap">{c.message}</p>
            {c.replyEmail && (
              <p className="text-sm">
                返信先：<span className="font-mono select-all">{c.replyEmail}</span>
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {CONTACT_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busyId === c.id || c.status === s}
                  onClick={() => void changeStatus(c.id, s)}
                  className="rounded border border-neutral-300 px-2 py-1 text-xs hover:bg-neutral-100 disabled:cursor-default disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  {s}にする
                </button>
              ))}
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => void remove(c)}
                className="ml-auto rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-40 dark:text-red-300 dark:hover:bg-red-950"
              >
                削除
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
