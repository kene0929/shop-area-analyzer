"use client";

/**
 * コンビニ3社の陣取りマップ（ランキングページ用）
 *
 * 1km四方のマスを「そのマスに一番店舗が多い会社の色」で塗る。3社の合計が多いマスほど濃くする。
 * 1位が並んだマスは灰色、3社の店がないマスは枠だけにする。
 *
 * ※地図ライブラリは読み込むときにブラウザの機能を使うので、RankingsView から
 *   next/dynamic（ssr: false）でブラウザの中だけで読み込む
 */
import "maplibre-gl/dist/maplibre-gl.css";

import DeckGL from "@deck.gl/react";
import { PolygonLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { PickingInfo } from "@deck.gl/core";
import Map from "react-map-gl/maplibre";
import { useMemo, useState } from "react";

import { meshPolygon } from "@/lib/geo";
import { BASEMAP_STYLE, CITY_VIEW } from "@/lib/map";
import { CONVENIENCE_CHAINS, NONE, TIE, type TerritoryCell } from "@/lib/rankings";
import type { LocatedShop, RGB } from "@/lib/restaurants";
import TapInfo from "./TapInfo";

type Props = {
  cells: TerritoryCell[];
  stores: LocatedShop[];
  showStores: boolean;
};

const TIE_COLOR: RGB = [140, 140, 140];
const colorOf = (chain: string): RGB => CONVENIENCE_CHAINS.find((c) => c.name === chain)?.color ?? TIE_COLOR;

/** 3社の合計が多いマスほど濃く（不透明に）する */
function alphaFor(total: number): number {
  if (total === 0) return 0;
  return Math.min(80 + total * 30, 220); // 1店で110、5店以上で220
}

export default function TerritoryMap({ cells, stores, showStores }: Props) {
  const [tapped, setTapped] = useState<string | null>(null);

  const polygons = useMemo(
    () =>
      cells.map((c) => ({
        ...c,
        polygon: meshPolygon(c.mesh_code),
        color: [...colorOf(c.winner), alphaFor(c.total)],
      })),
    [cells],
  );

  const layers = [
    new PolygonLayer({
      id: "territory",
      data: polygons,
      getPolygon: (d) => d.polygon,
      getFillColor: (d) => d.color,
      getLineColor: [120, 120, 120, 80],
      lineWidthMinPixels: 0.5,
      pickable: true,
      autoHighlight: true,
    }),
    showStores &&
      new ScatterplotLayer<LocatedShop>({
        id: "stores",
        data: stores,
        getPosition: (s) => [s.lon, s.lat],
        getFillColor: (s) => colorOf(s.chain),
        getLineColor: [255, 255, 255],
        getRadius: 20,
        radiusMinPixels: 2.5,
        radiusMaxPixels: 8,
        stroked: true,
        lineWidthMinPixels: 1,
        pickable: true,
      }),
  ];

  /** マウスを乗せたとき・タップしたときの説明 */
  const describe = ({ object, layer }: PickingInfo): string | null => {
    if (!object) return null;
    if (layer?.id === "stores") {
      const s = object as LocatedShop;
      return `${s.name ?? "（店名なし）"}\n${s.area ?? ""}`;
    }
    if (layer?.id === "territory") {
      const c = object as TerritoryCell;
      const head = c.winner === NONE ? "3社の店なし" : c.winner === TIE ? "1位が同数" : `1位：${c.winner}`;
      return [
        `${c.area}（1km四方）`,
        head,
        ...CONVENIENCE_CHAINS.map((ch) => `${ch.name}：${c.counts[ch.name]} 店`),
        `合計：${c.total} 店`,
        `このマスの人口：${c.population.toLocaleString()} 人`,
      ].join("\n");
    }
    return null;
  };
  const getTooltip = (info: PickingInfo) => {
    const text = describe(info);
    return text ? { text } : null;
  };

  return (
    <div className="relative h-full w-full">
      <DeckGL
        initialViewState={CITY_VIEW}
        controller
        layers={layers}
        getTooltip={getTooltip}
        onClick={(info) => setTapped(describe(info))}
      >
        <Map mapStyle={BASEMAP_STYLE} />
      </DeckGL>
      <TapInfo text={tapped} onClose={() => setTapped(null)} />
    </div>
  );
}
