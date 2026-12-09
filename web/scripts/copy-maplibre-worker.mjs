// MapLibre（背景地図のライブラリ）の Worker（地図タイルを描く裏方の処理）のファイルを、
// 公開用のフォルダ（public/maplibre/）にコピーする。
// 開発用サーバーの起動時とビルドの前に自動で実行される（package.json の predev / prebuild）。
// MapLibre を更新したときも、自動で新しいファイルに置き換わる。
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/maplibre", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre/maplibre-gl-worker.mjs");
console.log("MapLibre の Worker を public/maplibre/ にコピーしました");
