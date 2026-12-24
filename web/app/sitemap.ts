/**
 * サイトマップ（/sitemap.xml）：検索サイトに「どんなページがあるか」を知らせる一覧
 *
 * - 公開ページを増やしたら、ここにも足す
 * - 管理ページ（/admin/）は載せない（誰でも見られるファイルのため）
 * - 最終更新日は載せない（ビルドした日を入れると、中身が変わっていなくても更新したことになるため）
 */
import type { MetadataRoute } from "next";

// 静的書き出し（output: "export"）でファイルとして書き出すために必要
export const dynamic = "force-static";

const SITE_URL = "https://demise-area.com";

// next.config.ts の trailingSlash に合わせて、末尾は「/」にそろえる
const PATHS = ["/", "/restaurants/", "/report/", "/population/", "/rankings/", "/contact/", "/privacy/"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((path) => ({ url: `${SITE_URL}${path}` }));
}
