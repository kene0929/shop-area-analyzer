# コードの案内書

「出店エリア分析ツール（福岡市）」のプログラムが、どこで何をしているかをまとめた案内書です。
各ファイルの一番上にも、そのファイルの説明をコメントで書いています。細かい中身はそちらを見てください。

- サイト：https://demise-area.com
- 全体の説明・データの出典：[README.md](../README.md)

---

## 1. 全体の流れ

このツールは、大きく **「データを作る（Python）」** と **「サイトで見せる（Next.js）」** の2つに分かれています。
重い処理（元データの読み込み、住所から位置を出す、道路の照合など）は前もって Python で済ませ、
サイトは小さな JSON を読んで、ブラウザの中だけで集計します。

```mermaid
flowchart TD
    A["国・市のオープンデータ<br>（data/raw/ ※GitHubには上げない）"] --> B["scripts/build_fukuoka_*.py<br>福岡市の分を取り出して整える"]
    B --> C["data/processed/*.csv<br>前処理済みのデータ"]
    C --> D["scripts/export_web_data.py<br>サイト用の小さな JSON に変換"]
    D --> E["web/public/data/*.json"]
    E --> F["web/lib/<br>集計・スコアの計算"]
    F --> G["web/components/<br>地図・表・グラフの部品"]
    G --> H["web/app/<br>ページ"]
    H --> I["Cloudflare Pages で公開"]
    J["web/functions/ ・ web/server/<br>お問い合わせ・管理ページ"] --> I
```

| 部分 | 使っている技術 | 役割 |
|---|---|---|
| データを作る | Python（pandas） | 元データを読み、福岡市の分を整えて CSV にする |
| サイト | Next.js 16（静的書き出し）、React 19、Tailwind CSS | ページと画面 |
| 地図 | deck.gl ＋ MapLibre（背景地図は OpenFreeMap） | 店・メッシュ・地価などを地図に重ねる |
| グラフ | recharts | 棒グラフなど |
| サーバー側 | Cloudflare Pages Functions、D1（データベース）、Turnstile、Access | お問い合わせの受付と管理ページ |

---

## 2. フォルダの地図

```
shop-area-analyzer/
├─ README.md              … 全体の説明、データの出典、作り直し方
├─ docs/                  … この案内書、運用手順書（RUNBOOK.md）、障害の記録（INCIDENTS.md）
├─ .github/workflows/     … 自動で動かす作業（サイトの死活監視）
├─ requirements.txt       … Python で使うライブラリ
├─ scripts/               … ① データを作る「作業手順」（ここから実行する）
├─ src/                   … ① データを作るときの「部品」
│   ├─ data_sources/      …   元データの読み方（データ取得係）
│   ├─ analysis/          …   分類・集計・照合（計算係）
│   └─ charts/            …   地図・グラフ（見た目係。Streamlit 版で使用）
├─ data/
│   ├─ raw/               …   ダウンロードした元データ（GitHub には上げない）
│   ├─ processed/         …   前処理済みの CSV
│   └─ evaluation/        …   分類の正解率を測る表
├─ app.py, views/         … 最初に作った Streamlit 版の画面（今のサイトでは使っていない）
└─ web/                   … ② 公開しているサイト（Next.js）
    ├─ app/               …   ページ
    ├─ components/        …   画面の部品
    ├─ lib/               …   計算（ブラウザで動く）
    ├─ public/            …   データ（data/）、画像、_headers
    ├─ functions/         …   ③ サーバー側の入口（Cloudflare Pages Functions）
    ├─ server/            …   ③ サーバー側の処理の本体
    ├─ db/                …   データベースの表の作り方
    └─ scripts/           …   ビルドの準備
```

---

## 3. 読む順番（おすすめ）

1. [README.md](../README.md)：何を作ったか、データの出典
2. データを作る流れの代表：[scripts/build_fukuoka_restaurants.py](../scripts/build_fukuoka_restaurants.py) → [src/data_sources/food_permits.py](../src/data_sources/food_permits.py) → [src/analysis/cuisine.py](../src/analysis/cuisine.py)
3. サイトに渡すところ：[scripts/export_web_data.py](../scripts/export_web_data.py) → [web/lib/data.ts](../web/lib/data.ts)
4. 商圏レポートと総合スコア：[web/app/report/page.tsx](../web/app/report/page.tsx) → [web/components/ReportView.tsx](../web/components/ReportView.tsx) → [web/lib/area.ts](../web/lib/area.ts) → [web/lib/score.ts](../web/lib/score.ts)
5. お問い合わせと管理ページ（セキュリティ）：[web/functions/api/contact.ts](../web/functions/api/contact.ts) → [web/server/contact/handler.ts](../web/server/contact/handler.ts) → [web/server/admin/access.ts](../web/server/admin/access.ts)

---

## 4. ① データを作る（Python）

### 4-1. scripts/：作業手順（ここから実行する）

実行はプロジェクトのフォルダで `python -m scripts.ファイル名`（.py は付けない）。

| ファイル | 何をするか | 作るもの |
|---|---|---|
| [build_fukuoka_data.py](../scripts/build_fukuoka_data.py) | 国勢調査の250mメッシュ人口・世帯から、福岡市の分を取り出す | 人口メッシュの CSV |
| [build_fukuoka_restaurants.py](../scripts/build_fukuoka_restaurants.py) | 営業許可データから有効な飲食店を取り出し、ジャンルを推測し、位置がない店は住所から位置を出す | `fukuoka_restaurants.csv` |
| [build_fukuoka_stations.py](../scripts/build_fukuoka_stations.py) | 駅の位置と乗降客数を取り出し、乗り換え駅を1つにまとめる。駅のまわりの人口や、徒歩圏が市外にかかるかも調べる | 駅の CSV |
| [build_fukuoka_traffic.py](../scripts/build_fukuoka_traffic.py) | 道路交通センサスの区間を地図上の道路と照合し、250mメッシュの交通量にする | 交通量の CSV |
| [build_fukuoka_land_prices.py](../scripts/build_fukuoka_land_prices.py) | 地価公示と地価調査から、福岡市7区の地点を取り出す | `fukuoka_land_prices.csv` |
| [export_web_data.py](../scripts/export_web_data.py) | 上の CSV を、サイト用の小さな JSON（列名＋行の形）に変換する | `web/public/data/*.json` |
| [make_cuisine_sample.py](../scripts/make_cuisine_sample.py) | ジャンル分類が正しいかを人が確かめるため、無作為に100件を抜き出す | `data/evaluation/cuisine_sample.csv` |
| [evaluate_cuisine.py](../scripts/evaluate_cuisine.py) | 人が○×を付けた表から、分類の正解率を計算する | 画面に正解率を表示 |
| [monitor_site.py](../scripts/monitor_site.py) | 公開サイトが正しく動いているかを確かめる（死活監視）。[monitor.yml](../.github/workflows/monitor.yml) が約15分ごとに実行する | 確認の結果。異常なら GitHub の Issue |

### 4-2. src/data_sources/：元データの読み方（データ取得係）

| ファイル | 扱うデータ | ポイント |
|---|---|---|
| [estat_mesh.py](../src/data_sources/estat_mesh.py) | 国勢調査 250mメッシュ人口・世帯（e-Stat） | 市区町村別メッシュ一覧で福岡市のマスだけに絞る |
| [mesh_code.py](../src/data_sources/mesh_code.py) | 地域メッシュ・コード → 緯度・経度 | 10桁のコードを桁ごとに分解して位置を出す |
| [food_permits.py](../src/data_sources/food_permits.py) | 食品衛生の営業許可（厚生労働省） | 電話番号や法人情報は取り込まない（データの最小化） |
| [geocode.py](../src/data_sources/geocode.py) | 住所 → 緯度・経度（国土地理院の住所検索） | 1件ごとに1秒待つ。結果はキャッシュに保存（住所の一覧なので GitHub に上げない） |
| [stations.py](../src/data_sources/stations.py) | 駅別乗降客数（国土数値情報） | 路線ごとの行を、同じ駅で1つにまとめる |
| [road_census.py](../src/data_sources/road_census.py) | 道路交通センサス（国土交通省） | 区間に緯度・経度がないので、照合は analysis/road_matching.py で行う |
| [land_price.py](../src/data_sources/land_price.py) | 地価公示・都道府県地価調査（国土数値情報） | 2つで項目の番号が違うので、共通の列名にそろえる |

### 4-3. src/analysis/：分類・集計・照合（計算係）

| ファイル | 何をするか |
|---|---|
| [cuisine.py](../src/analysis/cuisine.py) | 店名と業態のキーワード・チェーン名から、大分類・中分類・チェーンを推測する。当てはまらない店は「不明」にする（無理に決めない） |
| [restaurants.py](../src/analysis/restaurants.py) | 店の絞り込みと、「選んだ階層の1つ下」で色分けする決まり |
| [stations.py](../src/analysis/stations.py) | 駅から徒歩◯分（1分＝80m、直線距離）以内の店を数える |
| [population.py](../src/analysis/population.py) | 人口メッシュの集計 |
| [road_matching.py](../src/analysis/road_matching.py) | センサスの区間（「◯◯交差点から△△交差点まで」）を、OpenStreetMap の道路のつながりから探して位置を決める。このツールで一番複雑な処理 |

### 4-4. src/charts/、app.py、views/：Streamlit 版（今は使っていない）

最初に Streamlit で作った版です。Next.js のサイトに移ったので、今の公開サイトでは使っていません。
考え方（色分けの決まり、距離の計算など）は web/lib/ に同じ形で移してあります。

| ファイル | 何をするか |
|---|---|
| [app.py](../app.py) | Streamlit 版の入口（`streamlit run app.py`） |
| [views/home.py](../views/home.py)、[views/population.py](../views/population.py)、[views/restaurants.py](../views/restaurants.py) | 各ページの画面 |
| [src/charts/maps.py](../src/charts/maps.py)、[src/charts/graphs.py](../src/charts/graphs.py) | pydeck の地図と plotly のグラフ |

---

## 5. ② サイト（web/、Next.js）

### 5-1. web/app/：ページ

Next.js では、フォルダの名前がそのまま URL になります（例：`app/report/page.tsx` → `/report/`）。
ページのファイルは、タイトル（検索結果に出る文）を決めて、中身の部品（components/）を呼ぶだけの短い作りです。

| ファイル | URL | 中身 |
|---|---|---|
| [layout.tsx](../web/app/layout.tsx) | 全ページ共通 | 上のメニュー（SiteHeader）と下（SiteFooter）で囲む |
| [page.tsx](../web/app/page.tsx) | `/` | トップページ。住所の検索窓と、機能の紹介カード。数字は home-stats.ts でデータから数える |
| [report/page.tsx](../web/app/report/page.tsx) | `/report/` | 商圏レポート（総合スコア）→ ReportView |
| [restaurants/page.tsx](../web/app/restaurants/page.tsx) | `/restaurants/` | 飲食店マップ → RestaurantsView |
| [population/page.tsx](../web/app/population/page.tsx) | `/population/` | 人口・世帯・交通量 → PopulationView |
| [rankings/page.tsx](../web/app/rankings/page.tsx) | `/rankings/` | ランキング（コンビニ陣取り、ランチ難民駅など）→ RankingsView |
| [contact/page.tsx](../web/app/contact/page.tsx) | `/contact/` | お問い合わせ → ContactForm |
| [privacy/page.tsx](../web/app/privacy/page.tsx) | `/privacy/` | プライバシーポリシー |
| [admin/page.tsx](../web/app/admin/page.tsx) | `/admin/` | 管理ページ（検索エンジンに載せない）→ AdminContacts |
| [sitemap.ts](../web/app/sitemap.ts) | `/sitemap.xml` | 検索サイトに公開ページの一覧を知らせる。公開ページを増やしたらここにも足す |
| [globals.css](../web/app/globals.css) | 全ページ共通 | 色や文字の基本の見た目 |

### 5-2. web/components/：画面の部品

**ページの中身（大きな部品）**

| ファイル | 何をするか |
|---|---|
| [ReportView.tsx](../web/components/ReportView.tsx) | 商圏レポートのページ。場所を選ぶ → 総合スコアと内訳 → 「上位◯％」のカード → 小さな地図 → 競合・世帯・駅・地価の説明 → スコアが高い駅のおすすめ、の順に並べる |
| [RestaurantsView.tsx](../web/components/RestaurantsView.tsx) | 飲食店マップのページ。絞り込みを変えると、ブラウザの中だけで集計をやり直す。地図の下のタブ（商圏レポート・区ごと・駅ごと・2駅比較）を切り替える |
| [PopulationView.tsx](../web/components/PopulationView.tsx) | 人口・世帯・交通量のページ。メッシュ地図と年齢別のグラフ |
| [RankingsView.tsx](../web/components/RankingsView.tsx) | ランキングのページ |
| [AdminContacts.tsx](../web/components/AdminContacts.tsx) | 管理ページ。届いた問い合わせの一覧、対応状況の変更、削除 |
| [ContactForm.tsx](../web/components/ContactForm.tsx) | お問い合わせフォーム。入力チェックとボット確認（Turnstile） |

**地図**

| ファイル | 何をするか |
|---|---|
| [RestaurantMap.tsx](../web/components/RestaurantMap.tsx) | 飲食店の地図。店の点、人口などのヒートマップ、駅、地価の点、徒歩圏の円を重ねる |
| [MeshMap.tsx](../web/components/MeshMap.tsx) | 250mメッシュを色分けした地図（人口・交通量のページ） |
| [TerritoryMap.tsx](../web/components/TerritoryMap.tsx) | コンビニ3社の陣取りマップ（1km四方） |
| [TapInfo.tsx](../web/components/TapInfo.tsx) | スマホで地図をタップしたときに出す情報の枠（スマホにはマウスがないため） |

**表・グラフ**

| ファイル | 何をするか |
|---|---|
| [AreaReport.tsx](../web/components/AreaReport.tsx) | 飲食店マップの「商圏レポート」タブ。世帯の棒（HouseholdBars）、駅の表（StationTable）、地価の表（LandPriceTable）は ReportView でも使う |
| [StationCompare.tsx](../web/components/StationCompare.tsx) | 2駅を左右に並べて比べる |
| [StackedBars.tsx](../web/components/StackedBars.tsx) | ジャンルごとに色分けした積み上げ棒グラフ |

**検索・共通の部品**

| ファイル | 何をするか |
|---|---|
| [AddressSearch.tsx](../web/components/AddressSearch.tsx) | 住所の検索窓（商圏レポート・飲食店マップの中） |
| [HeaderSearch.tsx](../web/components/HeaderSearch.tsx) | ページの上の虫眼鏡。押すと検索窓が開く |
| [HomeSearch.tsx](../web/components/HomeSearch.tsx) | トップページの大きな検索窓 |
| [useAddressSearch.ts](../web/components/useAddressSearch.ts) | 上の2つの共通の処理。検索して商圏レポートを開く（住所は URL に入れない） |
| [SiteHeader.tsx](../web/components/SiteHeader.tsx)、[SiteFooter.tsx](../web/components/SiteFooter.tsx) | 上のメニューと一番下のリンク |
| [FilterPanel.tsx](../web/components/FilterPanel.tsx) | 操作パネルの枠（PC は左に固定、スマホは開閉） |

### 5-3. web/lib/：計算（ブラウザで動く）

画面とは切り離して、計算だけをまとめています。Python 側と同じ計算は、ファイルの説明にどれと同じかを書いています。

| ファイル | 何をするか |
|---|---|
| [data.ts](../web/lib/data.ts) | データの型と、public/data/ の JSON の読み込み |
| [area.ts](../web/lib/area.ts) | 地点のまわり（徒歩◯分）の集計：店の数、人口・世帯、近くの駅、交通量、近くの地価 |
| [score.ts](../web/lib/score.ts) | 総合スコア。市内の全駅のまわりと比べた位置を、5項目の重みで平均する。順位とおすすめの駅もここ |
| [restaurants.ts](../web/lib/restaurants.ts) | 店の絞り込みと色分け（Python の analysis/restaurants.py と同じ考え方） |
| [households.ts](../web/lib/households.ts) | 世帯の種類ごとの割合 |
| [rankings.ts](../web/lib/rankings.ts) | ランキングの計算（コンビニ陣取り、ランチ難民駅など） |
| [geo.ts](../web/lib/geo.ts) | メッシュ・コードと緯度・経度、距離、色の計算 |
| [geocode.ts](../web/lib/geocode.ts) | 住所 → 緯度・経度（国土地理院の住所検索） |
| [place-request.ts](../web/lib/place-request.ts) | ページの上の検索窓から、商圏レポートに「この場所を出して」と伝える仕組み |
| [map.ts](../web/lib/map.ts) | 地図の共通の設定（背景地図、福岡市の中心、地名を日本語にする） |
| [home-stats.ts](../web/lib/home-stats.ts) | トップページに出す数字（書き出すときに数える） |
| [contact.ts](../web/lib/contact.ts) | お問い合わせの入力の決まり（画面とサーバーの両方で使う） |

### 5-4. web/public/：そのまま公開するファイル

| ファイル | 何か |
|---|---|
| `data/*.json` | export_web_data.py が書き出したデータ。`meta.json` は毎回最新を読み、ほかは書き出した日時を付けて読む（古いデータが残らないように） |
| `images/home/*.webp` | トップページのカードの画像 |
| [_headers](../web/public/_headers) | セキュリティ用の決まり（管理ページを検索エンジンに載せない・保存させない など） |

### 5-5. web/scripts/

| ファイル | 何をするか |
|---|---|
| [copy-maplibre-worker.mjs](../web/scripts/copy-maplibre-worker.mjs) | 背景地図ライブラリの裏方のファイルを public/ にコピーする（`npm run dev` と `npm run build` の前に自動で動く） |

---

## 6. ③ サーバー側（お問い合わせ・管理ページ）

サイトは静的なファイルですが、お問い合わせの受付と管理ページだけはサーバーで動かします。
**入口（functions/）** は Cloudflare 専用、**本体（server/）** はほかのサーバーでも動く書き方に分けています。

```mermaid
flowchart LR
    U["お問い合わせフォーム"] -->|POST /api/contact| F["functions/api/contact.ts"]
    F --> H["server/contact/handler.ts<br>入力チェック"]
    H --> T["server/contact/turnstile.ts<br>ボット確認"]
    H --> D["server/contact/d1-store.ts<br>D1 に保存"]
    A["管理ページ /admin/"] -->|Cloudflare Access でログイン| G["server/admin/guard.ts<br>ログインの証明を確かめる"]
    G --> S["server/admin/contacts-store.ts<br>一覧・変更・削除"]
```

| ファイル | 何をするか |
|---|---|
| [functions/api/contact.ts](../web/functions/api/contact.ts) | `POST /api/contact` の入口 |
| [server/contact/handler.ts](../web/server/contact/handler.ts) | 受け取る処理の本体。入力チェック → ボット確認 → 保存 |
| [server/contact/turnstile.ts](../web/server/contact/turnstile.ts) | ボット確認の印が本物かを Cloudflare に問い合わせる |
| [server/contact/d1-store.ts](../web/server/contact/d1-store.ts) | 問い合わせを D1（SQLite）に保存する |
| [db/contact-schema.sql](../web/db/contact-schema.sql) | 問い合わせの表の作り方 |
| [functions/api/admin/contacts.ts](../web/functions/api/admin/contacts.ts) | `GET /api/admin/contacts`：一覧 |
| [functions/api/admin/contacts/[id].ts](../web/functions/api/admin/contacts/[id].ts) | `PATCH`・`DELETE`：対応状況の変更、削除 |
| [server/admin/access.ts](../web/server/admin/access.ts) | Cloudflare Access のログインの証明（JWT）を、公開鍵で確かめる |
| [server/admin/guard.ts](../web/server/admin/guard.ts) | 管理用 API の共通の入口。ログインと管理者のメールアドレスを確かめる |
| [server/admin/contacts-store.ts](../web/server/admin/contacts-store.ts) | 一覧・変更・削除の SQL（値は「?」に入れて SQL インジェクションを防ぐ） |

**守り方のポイント**
- 管理ページは Cloudflare Access（ログイン）で守り、API 側でももう一度ログインの証明を確かめる（二重の守り）
- 秘密の値（Turnstile の秘密鍵、Access の設定、管理者のメールアドレス）はコードに書かず、Cloudflare の環境変数に置く
- 個人情報が入るファイル（住所の一覧、元データ）は GitHub に上げない（.gitignore）

---

## 7. よくある作業

| やりたいこと | 手順 |
|---|---|
| サイトを手元で動かす | `web` フォルダで `npm run dev` → http://localhost:3000 |
| データを新しくする | 元データを `data/raw/` に置く → `python -m scripts.build_fukuoka_◯◯` → `python -m scripts.export_web_data` |
| 公開する | GitHub の main にマージすると、Cloudflare Pages が自動で書き出して公開する |
| サイトに異常が起きた | [運用手順書](RUNBOOK.md) を見る |
| 本番と同じ形で確かめる | `web` フォルダで `npm run build`（エラーがないか確かめる） |
