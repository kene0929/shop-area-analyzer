"""アプリの入口（ここから起動する）

起動方法:
    streamlit run app.py

新しい機能（ページ）を増やすときは、
1. views/ フォルダにファイルを追加する
2. 下の pages のリストに1行追加する
だけで、左のメニューに自動で表示されます。
"""

import streamlit as st

# ブラウザのタブに表示されるタイトルや、画面の横幅の設定
st.set_page_config(
    page_title="出店エリア分析ツール",
    page_icon="🗺️",
    layout="wide",
)

# アプリのページ一覧（上から順にメニューに並ぶ）
pages = [
    st.Page("views/home.py", title="ホーム", icon="🏠", default=True),
    st.Page("views/population.py", title="人口・交通量", icon="👥"),
    st.Page("views/restaurants.py", title="飲食店マップ", icon="🍜"),
]

st.navigation(pages).run()
