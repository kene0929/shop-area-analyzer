import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 静的なファイル（HTML・CSS・JavaScript・データ）だけを書き出す。
  // サーバーなしで Cloudflare Pages などに置いて公開できる。
  // ※静的書き出しでは cacheComponents / partialPrefetching は使えない（Next.js のドキュメントより）
  output: "export",
  // /restaurants/ のように、URLの末尾を「/」にそろえる（書き出しは restaurants/index.html になる）。
  // サイト内のリンクを「/」付きで書いているので、公開先でも確実に開けるようにする
  trailingSlash: true,
  // 開発用サーバーを 127.0.0.1 で開いたときにも使えるようにする（開発中だけの設定。公開版には関係ない）
  allowedDevOrigins: ["127.0.0.1"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
