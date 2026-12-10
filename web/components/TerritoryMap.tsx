"use client";

/**
 * コンビニ3社の陣取りマップ（ランキングページ用）
 *
 * 250mのマスを「一番近いコンビニの会社の色」で塗る。近いほど濃く、遠いほど薄くし、
 * 徒歩10分（800m）より遠いマスは灰色にする（コンビニ砂漠）。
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
import { CONVENIENCE_CHAINS, DESERT_M, type TerritoryCell } from "@/lib/rankings";
import type { LocatedShop, RGB } from "@/lib/restaurants";
import TapInfo from "./TapInfo";

type Props = {
  cells: TerritoryCell[];
  stores: LocatedShop[];
  showStores: boolean;
};

const GRAY: RGB = [160, 160, 160];
const colorOf = (chain: string): RGB => CONVENIENCE_CHAINS.find((c) => c.name === chain)?.color ?? GRAY;

/** 近いほど濃く（不透明に）する */
function alphaFor(distance: number): number {
  if (distance > DESERT_M) return 90;
  return Math.round(200 - (distance / DESERT_M) * 110); // 0m で 200、800m で 90
}

export default function TerritoryMap({ cells, stores, showStores }: Props) {
  const [tapped, setTapped] = useState<string | null>(null);

  const polygons = useMemo(
    () =>
      cells.map((c) => {
        const color = c.distanceM > DESERT_M ? GRAY : colorOf(c.chain);
        return { ...c, polygon: meshPolygon(c.mesh_code), color: [...color, alphaFor(c.distanceM)] };
      }),
    [cells],
  );

  const layers = [
    new PolygonLayer({
      id: "territory",
      data: polygons,
      getPolygon: (d) => d.polygon,
      getFillColor: (d) => d.color,
      getLineColor: [255, 255, 255, 60],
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
      const minutes = Math.ceil(c.distanceM / 80);
      return [
        c.area,
        `一番近いコンビニ：${c.chain}`,
        `${c.storeName ?? ""}`,
        `直線で約${Math.round(c.distanceM).toLocaleString()}m（徒歩${minutes}分くらい）`,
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
