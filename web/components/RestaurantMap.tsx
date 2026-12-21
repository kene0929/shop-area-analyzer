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
import Map from "react-map-gl/maplibre";
import { useEffect, useMemo, useState } from "react";

import { formatChange, formatLandPrice, type Place } from "@/lib/area";
import type { HouseholdColumn, LandPrice, PopulationMesh, TrafficMesh } from "@/lib/data";
import { colorScaleMax, meshPolygon, valueToColor } from "@/lib/geo";
import { householdMeshes, householdShare } from "@/lib/households";
import { BASEMAP_STYLE, CITY_VIEW, JAPANESE_TEXT, type ViewState } from "@/lib/map";
import type { ColorColumn, LocatedShop, RGB } from "@/lib/restaurants";
import TapInfo from "./TapInfo";

export type Overlay = "none" | "population" | "households" | "traffic";

type Props = {
  shops: LocatedShop[];
  colorColumn: ColorColumn;
  colorMap: Record<string, RGB>;
  showChainNames: boolean;
  overlay: Overlay;
  population: PopulationMesh[];
  householdColumn: HouseholdColumn; // overlay が "households" のときに色分けする世帯の種類
  traffic: TrafficMesh[];
  place: Place | null; // 徒歩圏の円の中心（駅、または住所で検索した場所）
  radiusM: number;
  landPrices: LandPrice[]; // 表示する地価の地点（表示しないときは空）
};

/** 円の半径に合わせた拡大の度合い（円がちょうど地図に収まるくらい） */
function zoomForRadius(radiusM: number): number {
  if (radiusM <= 400) return 15;
  if (radiusM <= 800) return 14;
  return 13.5;
}

export default function RestaurantMap(props: Props) {
  const {
    shops,
    colorColumn,
    colorMap,
    showChainNames,
    overlay,
    population,
    householdColumn,
    traffic,
    place,
    radiusM,
    landPrices,
  } = props;
  /** 場所があればその場所を中心に拡大した表示、なければ市全体 */
  const viewFor = (v: ViewState): ViewState =>
    place ? { ...v, latitude: place.lat, longitude: place.lon, zoom: zoomForRadius(radiusM) } : { ...v, ...CITY_VIEW };
  // 最初から場所が決まっていれば（ページの上の検索窓から来たときなど）、最初からその場所を表示する。
  // 地図の準備中に表示を変えると、準備が終わったときに市全体の表示で上書きされてしまうため
  const [viewState, setViewState] = useState<ViewState>(() => viewFor(CITY_VIEW));
  const [tapped, setTapped] = useState<string | null>(null); // タップした店の説明

  // 駅や住所を選んだら、その場所を中心に拡大する。外したら市全体に戻す
  useEffect(() => {
    setViewState(viewFor);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- viewFor は place と radiusM だけで決まる
  }, [place, radiusM]);

  // メッシュの四角形と色は、データが変わらない限り作り直さない（useMemo で覚えておく）
  const populationPolygons = useMemo(() => {
    const max = colorScaleMax(population.map((m) => m.total));
    return population.map((m) => ({ polygon: meshPolygon(m.mesh_code), color: valueToColor(m.total, max) }));
  }, [population]);
  const householdPolygons = useMemo(() => {
    const meshes = householdMeshes(population);
    const max = colorScaleMax(meshes.map((m) => householdShare(m, householdColumn)));
    return meshes.map((m) => ({
      polygon: meshPolygon(m.mesh_code),
      color: valueToColor(householdShare(m, householdColumn), max),
    }));
  }, [population, householdColumn]);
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
        id: `overlay-${overlay}-${overlay === "households" ? householdColumn : ""}`,
        data:
          overlay === "population" ? populationPolygons : overlay === "households" ? householdPolygons : trafficPolygons,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => d.color,
        getLineColor: [255, 255, 255, 60],
        lineWidthMinPixels: 0.5,
      }),
    place &&
      new ScatterplotLayer({
        id: "walk-circle",
        data: [place],
        getPosition: (p: Place) => [p.lon, p.lat],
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
        ...JAPANESE_TEXT,
      }),
    // 地価の地点：白い四角に黒い枠で、店の点と見分けやすくする。上に「◯万円」を書く
    landPrices.length > 0 &&
      new ScatterplotLayer<LandPrice>({
        id: "land-prices",
        data: landPrices,
        getPosition: (p) => [p.lon, p.lat],
        getFillColor: [255, 255, 255],
        getLineColor: [20, 20, 20],
        getRadius: 30,
        radiusMinPixels: 6,
        radiusMaxPixels: 14,
        stroked: true,
        lineWidthMinPixels: 2,
        pickable: true,
        autoHighlight: true,
      }),
    landPrices.length > 0 &&
      new TextLayer<LandPrice>({
        id: "land-price-labels",
        data: landPrices,
        getPosition: (p) => [p.lon, p.lat],
        getText: (p) => formatLandPrice(p.price),
        getSize: 12,
        getColor: [20, 20, 20],
        getPixelOffset: [0, -16],
        background: true,
        getBackgroundColor: [255, 255, 255, 220],
        backgroundPadding: [3, 1],
        ...JAPANESE_TEXT,
      }),
    place &&
      new TextLayer<Place>({
        id: "place-name",
        data: [place],
        getPosition: (p) => [p.lon, p.lat],
        getText: (p) => `● ${p.label}`,
        getSize: 16,
        getColor: [20, 20, 20],
        ...JAPANESE_TEXT,
      }),
  ];

  /** 店の説明（マウスを乗せたとき・タップしたときに表示する） */
  const describe = ({ object, layer }: PickingInfo): string | null => {
    if (object && layer?.id === "land-prices") {
      const p = object as LandPrice;
      const date = `${p.as_of.slice(0, 4)}年${Number(p.as_of.slice(5, 7))}月1日時点`;
      return `【${p.use}の地価】1㎡あたり ${formatLandPrice(p.price)}（前年比 ${formatChange(p.change)}）\n${p.address}\n${p.source}・${date}\n最寄り駅：${p.station}（${p.station_m.toLocaleString()}m）`;
    }
    if (!object || layer?.id !== "shops") return null;
    const s = object as LocatedShop;
    return `${s.name ?? "（店名なし）"}\n${s.major} ＞ ${s.category} ＞ ${s.chain}\n${s.area ?? ""}`;
  };
  const getTooltip = (info: PickingInfo) => {
    const text = describe(info);
    return text ? { text } : null;
  };

  return (
    <div className="relative h-full w-full">
      <DeckGL
        viewState={viewState}
        onViewStateChange={({ viewState: v }) => setViewState(v as ViewState)}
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
