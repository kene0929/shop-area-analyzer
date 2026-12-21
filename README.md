# shop-area-analyzer
中小事業者向け 新規出店エリア分析ツール（Streamlit）

> 🚧 開発中です。現在は福岡市を対象にしています。

## 機能
- **人口マップ**：福岡市の人口を250m四方のマスごとに色分けして地図に表示（年齢層の切り替え、区名の表示、マウスを乗せると区名と年齢別人口を表示）
- **年齢別グラフ**：エリアの年齢層ごとの人口割合と高齢化率を表示
- **交通量マップ**：国道が通る250m四方のマスを、1日の交通量で色分けして表示（人口マップと切り替え、マウスを乗せると国道ごとの上り・下りの交通量を表示、飲食店マップにも重ねられる）
- **飲食店マップ**：飲食店を大分類・中分類のプルダウンで絞り込み、地図に色分けして表示（中分類まで選ぶと、大手チェーンごとに色分けしてチェーン名を表示）。区ごとの店舗数グラフ、人口メッシュとの重ね合わせ
- **駅からの距離**：駅を選ぶと、駅から徒歩◯分以内（直線距離、徒歩1分＝80m）の店に絞り込み、駅の1日の乗降客数を表示。駅ごとの店舗数ランキング

## 使用技術
- Python / Streamlit
- pandas（データ集計）
- pydeck（地図・ヒートマップ）、背景地図は OpenFreeMap
- plotly（グラフ）

## フォルダ構成
```
shop-area-analyzer/
├── app.py              # アプリの入口（ページ一覧）
├── views/              # 各ページの画面
├── src/
│   ├── data_sources/   # データの取得（e-Stat、メッシュ・コード変換）
│   ├── analysis/       # 集計・分析
│   └── charts/         # 地図・グラフの作成
├── scripts/            # データの前処理スクリプト
├── data/processed/     # 前処理済みのデータ
└── requirements.txt    # 必要なライブラリ
```

## データ

### 人口データ
- 出典：政府統計の総合窓口（e-Stat）「令和2年国勢調査 5次メッシュ（250mメッシュ）人口及び世帯」、総務省統計局「市区町村別メッシュ・コード一覧」を加工して作成
- 市区町村の絞り込みは3次メッシュ（約1km四方）単位で行っているため、市の境界にかかるメッシュは隣接市町村の人口も一部含みます（公式の福岡市人口 約161万人に対し、本データの合計は約176万人）
- 人口が少ないメッシュは、統計の秘匿処理により年齢別の人数が隣接メッシュに合算されています

### データを作り直す場合
1. e-Statの「統計データダウンロード」から、国勢調査2020・5次メッシュ（250m）「人口及び世帯」の第1次地域区画 `5030` をダウンロードし、`data/raw/estat_5030/` に解凍
2. 総務省統計局「市区町村別メッシュ・コード一覧」から `40.csv`（福岡県）を `data/raw/mesh_list/` に保存
3. 次を実行
```powershell
python -m scripts.build_fukuoka_data
```

### 飲食店データ（`data/processed/fukuoka_restaurants.csv`）
- 出典：「食品衛生申請等システム」（厚生労働省）（https://i2fas.mhlw.go.jp/）のオープンデータ「食品等営業許可・届出一覧」（福岡市、2026年10月末現在）を加工して作成（公共データ利用規約 PDL1.0）
- 有効な「飲食店営業」の許可 23,128件（うち緯度・経度あり 72%）
- 公開するデータは、アプリで使う項目（許可番号・店名・業態・緯度経度・区・種類・メッシュ）だけにしています。住所は区の判定にだけ使い、自宅で営業する個人店もあるため保存していません。電話番号・法人情報・許可日も含めていません
- 飲食店営業の許可には、コンビニ・スーパー・給食施設・ホテル、イベントの仮設店舗やキッチンカーも含まれるため、種類（`category`）で区別しています
- 分類は3階層です：大分類（`major`、例：麺類）→ 中分類（`category`、例：うどん・そば）→ 小分類（`chain`、福岡市内に5店舗以上ある大手チェーン名、それ以外は「その他」）。仮設・移動の店は地図に表示しません
- 種類は、店名と業態のキーワード・チェーン名から推測しています（`src/analysis/cuisine.py`）。店名だけでは判断できない店は「不明」とし、店舗（仮設・移動を除く 19,760件）のうち約5割（54%）が「不明」です（店名が空欄の約3,700件を含む）
- **分類の正解率**：地図に表示する飲食店から無作為に選んだ100件を人が確認したところ、正解率は91%（95%信頼区間 84〜95%）でした（`data/evaluation/cuisine_sample.csv`、`python -m scripts.evaluate_cuisine`）。見つかった間違い（「焼そば」の「そば」、「アンパンマン」の「パン」に反応するなど）はルールを直して対応済みです。直したあとの正解率は、別の100件で測り直す予定です
- 2021年5月以前に許可を取った施設（約3千件）は、福岡市のオープンデータ（[BODIK](https://data.bodik.jp/dataset/401307_insyokuteneigyoutoueigyoukyokasisetuitiran)）にあり、緯度・経度がないため未収録です
- 許可があっても、実際には営業していない店が含まれる場合があります

#### データを作り直す場合
1. 「食品衛生申請等システム」→ オープンデータ → 食品等営業許可・届出一覧 で「福岡市」のCSVをダウンロードし、`data/raw/food_permit_mhlw/40130_food_business_all.csv` として保存
2. 次を実行
```powershell
python -m scripts.build_fukuoka_restaurants
```

### 駅データ（`data/processed/fukuoka_stations.csv`）
- 出典：「国土数値情報（駅別乗降客数データ）」（国土交通省）（https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-S12-2024.html ）をもとに作成（CC BY 4.0）。福岡市内の駅を抽出し、乗り換え駅は路線ごとの乗降客数を合計
- 乗降客数は2024年度の1日あたりの人数です。鉄道会社ごとに数え方が違うため、会社をまたいだ比較は目安です
- 駅からの距離は直線距離です。実際に歩く時間は、表示よりも長くなります

#### データを作り直す場合
1. 国土数値情報 → 駅別乗降客数データ から最新版のZIPをダウンロードし、`data/raw/station_s12/S12-25_GML.zip` として保存（解凍は不要）
2. 次を実行
```powershell
python -m scripts.build_fukuoka_stations
```

### 土地の値段のデータ（`data/processed/fukuoka_land_prices.csv`）
- 出典：「国土数値情報（地価公示データ）」（https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L01-2026.html ）、「国土数値情報（都道府県地価調査データ）」（https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L02-2026.html ）（国土交通省）をもとに作成（CC BY 4.0）
- 地価公示（2026年1月1日時点）と都道府県地価調査（2026年7月1日時点）の、福岡市内の地点です。2つは項目の番号が違うので、`src/data_sources/land_price.py` で共通の形にそろえています
- 土地の値段で、家賃（テナントの賃料）そのものではありません。画面では「高め・安め」の目安として表示しています

#### データを作り直す場合
1. 国土数値情報 → 地価公示・都道府県地価調査 から福岡県（40）のZIPをダウンロードし、`data/raw/land_price/` に保存（解凍は不要）。年が変わったら `scripts/build_fukuoka_land_prices.py` の `RAW_FILES` も変える
2. 次を実行
```powershell
python -m scripts.build_fukuoka_land_prices
python -m scripts.export_web_data
```

### 交通量データ（`data/processed/fukuoka_traffic_mesh.csv`、`fukuoka_traffic_sections.csv`）
- 出典：「令和3年度 全国道路・街路交通情勢調査 一般交通量調査 箇所別基本表」（国土交通省）（https://www.mlit.go.jp/road/census/r3/index.html ）を加工して作成（PDL1.0）
- 区間の位置：センサスの区間には緯度・経度がないため、区間の両端の交差道路と区間の長さをもとに、OpenStreetMap の道路（© OpenStreetMap contributors、ODbL）と照合して決めています（`src/analysis/road_matching.py`）。交通量メッシュはOSMをもとに作ったデータなので、ODbL にしたがいます
- 対象：福岡市内の一般国道 145区間（自動車専用道路の西九州自動車道は、沿道の店に関係しないため除外）。県道・市道はまだ入っていません
- 照合の結果は `fukuoka_traffic_sections.csv` の `status` 列で確認できます。交差点の位置を手がかりにした区間では、OSMの道のりとセンサスの区間の長さの差は±17%以内でした
- メッシュの値は、そのマスを通る国道の24時間交通量（上下合計）の最大値です

#### データを作り直す場合
1. 国土交通省「道路交通センサス」令和3年度の 箇所別基本表（CSV版）の福岡県（`kasyo40.csv`）を `data/raw/road_census/` に保存
2. OpenStreetMap の福岡市周辺の主な道路（highway が motorway / trunk / primary / secondary / tertiary）を Overpass API で取得し、`data/raw/osm_roads/fukuoka_major_roads.json` として保存
3. 次を実行（人口データ `fukuoka_city_mesh.csv` を先に作っておく）
```powershell
python -m scripts.build_fukuoka_traffic
```

### 背景地図
- [OpenFreeMap](https://openfreemap.org/)（© [OpenMapTiles](https://www.openmaptiles.org/)、Data from © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors）
- 商用利用が可能で、登録・APIキーは不要です

## 起動方法
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
streamlit run app.py
```
