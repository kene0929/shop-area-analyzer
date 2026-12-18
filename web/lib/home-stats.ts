/**
 * トップページに出す数字（サイトを書き出すときに public/data/ のデータから数える）
 *
 * サーバー側（書き出しのとき）だけで使う。データを更新して書き出し直せば、数字も自動で変わる。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Taxonomy } from "./data";

type Table = { columns: string[]; rows: unknown[][] };

async function readData<T>(name: string): Promise<T> {
  const text = await readFile(path.join(process.cwd(), "public", "data", name), "utf-8");
  return JSON.parse(text) as T;
}

export async function homeStats() {
  const [taxonomy, restaurants, stations, population] = await Promise.all([
    readData<Taxonomy>("taxonomy.json"),
    readData<Table>("restaurants.json"),
    readData<Table>("stations.json"),
    readData<Table>("population.json"),
  ]);
  // 飲食店の数：飲食店マップの「すべて（飲食店）」と同じ数え方（給食施設などを除く）
  const major = restaurants.columns.indexOf("major");
  const restaurantCount = restaurants.rows.filter((r) => !taxonomy.excludedFromAll.includes(String(r[major]))).length;
  const total = population.columns.indexOf("total");
  const people = population.rows.reduce((sum, r) => sum + Number(r[total]), 0);
  return {
    restaurants: restaurantCount,
    stations: stations.rows.length,
    people,
    meshes: population.rows.length,
  };
}
