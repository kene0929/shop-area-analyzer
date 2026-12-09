"use client";

/**
 * 250mメッシュを量で色分けした地図（人口・交通量のページ用）
 *
 * ※地図ライブラリは読み込むときにブラウザの機能を使うので、PopulationView から
 *   next/dynamic（ssr: false）でブラウザの中だけで読み込む
 */
import "maplibre-gl/dist/maplibre-gl.css";

import DeckGL from "@deck.gl/react";
import { PolygonLayer, TextLayer } from "@deck.gl/layers";
import type { PickingInfo } from "@deck.gl/core";
import Map from "react-map-gl/maplibre";
import { useMemo, useState } from "react";

import type { PopulationMesh } from "@/lib/data";
import { colorScaleMax, meshCenter, meshPolygon, valueToColor } from "@/lib/geo";
import { BASEMAP_STYLE, CITY_VIEW, JAPANESE_TEXT, areaLabels } from "@/lib/map";
import TapInfo from "./TapInfo";

/** 地図に描くメッシュ1つ分 */
export type MeshCell = {
  mesh_code: string;
  value: number; // 色の濃さに使う値
  tooltip: string; // マウスを乗せたときに表示する文字（改行で区切る）
};

type Props = {
  cells: MeshCell[];
  population: PopulationMesh[]; // 区の名前を置く位置の計算に使う
};

export default function MeshMap({ cells, population }: Props) {
  const [tapped, setTapped] = useState<string | null>(null); // タップしたマスの説明
  // 四角形と色は、データが変わったときだけ作り直す
  const polygons = useMemo(() => {
    const max = colorScaleMax(cells.map((c) => c.value));
    return cells.map((c) => ({ ...c, polygon: meshPolygon(c.mesh_code), color: valueToColor(c.value, max) }));
  }, [cells]);
  const labels = useMemo(() => areaLabels(population, meshCenter), [population]);

  const layers = [
    new PolygonLayer({
      id: "mesh",
      data: polygons,
      getPolygon: (d) => d.polygon,
      getFillColor: (d) => d.color,
      getLineColor: [255, 255, 255, 60], // マスの境目に薄い白線
      lineWidthMinPixels: 0.5,
      pickable: true, // マウスを乗せたときにツールチップを出す
      autoHighlight: true,
    }),
    new TextLayer({
      id: "area-names",
      data: labels,
      getPosition: (d) => d.position,
      getText: (d) => d.area,
      getSize: 18,
      getColor: [40, 40, 40],
      ...JAPANESE_TEXT,
    }),
  ];

  /** マスの説明（マウスを乗せたとき・タップしたときに表示する） */
  const describe = ({ object, layer }: PickingInfo): string | null =>
    object && layer?.id === "mesh" ? (object as MeshCell).tooltip : null;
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
        onClick={(info) => setTapped(describe(info))} // 何もないところをタップしたら閉じる
      >
        <Map mapStyle={BASEMAP_STYLE} />
      </DeckGL>
      <TapInfo text={tapped} onClose={() => setTapped(null)} />
    </div>
  );
}
