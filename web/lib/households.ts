/**
 * 世帯のメッシュの計算（人口・世帯・交通量のページと、飲食店マップの重ねるメッシュで使う）
 *
 * 割合は「一般世帯数（households）」に占める、その種類の世帯の割合（%）。
 */
import type { HouseholdColumn, PopulationMesh } from "./data";

/** 世帯の割合を地図に出すのは、一般世帯がこの数以上あるマスだけ（世帯が少ないマスは割合が大きくぶれるため） */
export const MIN_HOUSEHOLDS = 10;

/** 割合（%）。全体が0なら0 */
export function percent(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

/** 地図に出せるマス（一般世帯が MIN_HOUSEHOLDS 以上）だけ */
export function householdMeshes(population: PopulationMesh[]): PopulationMesh[] {
  return population.filter((m) => m.households >= MIN_HOUSEHOLDS);
}

/** マスの、その種類の世帯の割合（%） */
export function householdShare(mesh: PopulationMesh, column: HouseholdColumn): number {
  return percent(mesh[column], mesh.households);
}
