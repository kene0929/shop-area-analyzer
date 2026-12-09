"use client";

/**
 * 飲食店の地図（deck.gl ＋ MapLibre）
 *
 * 地図ライブラリは読み込むときにブラウザの機能（window など）を使うので、
 * このファイルはブラウザの中だけで読み込みます（RestaurantsView から next/dynamic で ssr: false）。
 */
import "maplibre-gl/dist/maplibre-gl.css";

import DeckGL from "@deck.gl/react";
import { PolygonLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import type { PickingInfo } from "@deck.gl/core";
import { setWorkerUrl } from "maplibre-gl";
import Map from "react-map-gl/maplibre";
import { useEffect, useMemo, useState } from "react";

import type { PopulationMesh, Station, TrafficMesh } from "@/lib/data";
import { colorScaleMax, meshPolygon, valueToColor } from "@/lib/geo";
import type { ColorColumn, LocatedShop, RGB } from "@/lib/restaurants";

// MapLibre の Worker（地図タイルを描く裏方の処理）のファイルの場所を教える。
// ファイルは scripts/copy-maplibre-worker.mjs が public/maplibre/ にコピーしている
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

/** 背景地図（OpenFreeMap：商用利用OK・登録不要。出典は地図の右下に自動で表示される） */
const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

/** 福岡市の中心あたり */
const CITY_VIEW = { latitude: 33.59, longitude: 130.39, zoom: 11, pitch: 0, bearing: 0 };

export type Overlay = "none" | "population" | "traffic";

type Props = {
  shops: LocatedShop[];
  colorColumn: ColorColumn;
  colorMap: Record<string, RGB>;
  showChainNames: boolean;
  overlay: Overlay;
  population: PopulationMesh[];
  traffic: TrafficMesh[];
  station: Station | null;
  radiusM: number;
};

/** 円の半径に合わせた拡大の度合い（円がちょうど地図に収まるくらい） */
function zoomForRadius(radiusM: number): number {
  if (radiusM <= 400) return 15;
  if (radiusM <= 800) return 14;
  return 13.5;
}

export default function RestaurantMap(props: Props) {
  const { shops, colorColumn, colorMap, showChainNames, overlay, population, traffic, station, radiusM } = props;
  const [viewState, setViewState] = useState(CITY_VIEW);

  // 駅を選んだら、駅を中心に拡大する。駅を外したら市全体に戻す
  useEffect(() => {
    setViewState((v) =>
      station
        ? { ...v, latitude: station.lat, longitude: station.lon, zoom: zoomForRadius(radiusM) }
        : { ...v, ...CITY_VIEW },
    );
  }, [station, radiusM]);

  // メッシュの四角形と色は、データが変わらない限り作り直さない（useMemo で覚えておく）
  const populationPolygons = useMemo(() => {
    const max = colorScaleMax(population.map((m) => m.total));
    return population.map((m) => ({ polygon: meshPolygon(m.mesh_code), color: valueToColor(m.total, max) }));
  }, [population]);
  const trafficPolygons = useMemo(() => {
    const max = colorScaleMax(traffic.map((m) => m.total_24h));
    return traffic.map((m) => ({ polygon: meshPolygon(m.mesh_code), color: valueToColor(m.total_24h, max) }));
  }, [traffic]);

  // 灰色の点（「その他」「不明」）を先に描き、色の付いた点がその上に重なるように並べる
  const sortedShops = useMemo(() => {
    const gray = (s: LocatedShop) => s[colorColumn] === "その他" || s[colorColumn] === "不明";
    return [...shops].sort((a, b) => Number(gray(b)) - Number(gray(a)));
  }, [shops, colorColumn]);

  const layers = [
    overlay !== "none" &&
      new PolygonLayer({
        id: `overlay-${overlay}`,
        data: overlay === "population" ? populationPolygons : trafficPolygons,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => d.color,
        getLineColor: [255, 255, 255, 60],
        lineWidthMinPixels: 0.5,
      }),
    station &&
      new ScatterplotLayer({
        id: "walk-circle",
        data: [station],
        getPosition: (s: Station) => [s.lon, s.lat],
        getRadius: radiusM,
        getFillColor: [30, 30, 30, 25],
        getLineColor: [30, 30, 30, 200],
        stroked: true,
        lineWidthMinPixels: 2,
      }),
    new ScatterplotLayer<LocatedShop>({
      id: "shops",
      data: sortedShops,
      getPosition: (s) => [s.lon, s.lat],
      getFillColor: (s) => colorMap[s[colorColumn]] ?? [150, 150, 150],
      getLineColor: [255, 255, 255],
      getRadius: 25,
      radiusMinPixels: 3,
      radiusMaxPixels: 12,
      stroked: true,
      lineWidthMinPixels: 1,
      pickable: true,
      autoHighlight: true,
      updateTriggers: { getFillColor: [colorColumn, colorMap] },
    }),
    showChainNames &&
      new TextLayer<LocatedShop>({
        id: "chain-names",
        data: shops.filter((s) => s.chain !== "その他"),
        getPosition: (s) => [s.lon, s.lat],
        getText: (s) => s.chain,
        getSize: 12,
        getColor: (s) => colorMap[s.chain] ?? [60, 60, 60],
        getPixelOffset: [0, -14],
        characterSet: "auto", // 日本語を表示するため、使う文字を自動で集める
        fontFamily: '"Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif',
        fontWeight: "bold",
        fontSettings: { sdf: true },
        outlineWidth: 4,
        outlineColor: [255, 255, 255],
      }),
    station &&
      new TextLayer<Station>({
        id: "station-name",
        data: [station],
        getPosition: (s) => [s.lon, s.lat],
        getText: (s) => `● ${s.name}駅`,
        getSize: 16,
        getColor: [20, 20, 20],
        characterSet: "auto",
        fontFamily: '"Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif',
        fontWeight: "bold",
        fontSettings: { sdf: true },
        outlineWidth: 4,
        outlineColor: [255, 255, 255],
      }),
  ];

  /** マウスを乗せた店の説明 */
  const getTooltip = ({ object, layer }: PickingInfo) => {
    if (!object || layer?.id !== "shops") return null;
    const s = object as LocatedShop;
    return { text: `${s.name ?? "（店名なし）"}\n${s.major} ＞ ${s.category} ＞ ${s.chain}\n${s.area ?? ""}` };
  };

  return (
    <DeckGL
      viewState={viewState}
      onViewStateChange={({ viewState: v }) => setViewState(v as typeof CITY_VIEW)}
      controller
      layers={layers}
      getTooltip={getTooltip}
    >
      <Map mapStyle={BASEMAP_STYLE} />
    </DeckGL>
  );
}
