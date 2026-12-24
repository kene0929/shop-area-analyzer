"""公開サイトが正しく動いているかを確かめるスクリプト（死活監視）

GitHub Actions（.github/workflows/monitor.yml）が定期的に実行します。
Python の標準ライブラリだけで動くので、追加のインストールは不要です。

確かめること
- ページが開くか（200 が返り、サイトの名前が入っているか）
- データ（JSON）が読めて、中身が空でないか
- お問い合わせの受け付け口が動いているか
    空の内容を送り、「入力が足りない」と断られれば正常とみなす（問い合わせは保存されない）
- 管理ページと管理用 API が、ログインなしでは見られないか
- HTTPS の証明書の期限が近づいていないか

実行方法（プロジェクトのフォルダで）:
    python -m scripts.monitor_site
    python -m scripts.monitor_site --drill    … わざと1件失敗させる（通知の練習用）

終了コード：0 = すべて正常、3 = 異常あり（それ以外は、このスクリプト自体のエラー）
"""

import argparse
import http.client
import json
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import urlparse

BASE_URL = "https://demise-area.com"
SITE_NAME = "出店エリア分析ツール"
PAGES = ["/", "/report/", "/restaurants/", "/population/", "/rankings/", "/contact/"]
DATA_FILES = ["restaurants", "population", "stations", "land_prices"]  # {columns, rows} の形のデータ

TIMEOUT_SECONDS = 15
ATTEMPTS = 3  # 一時的な通信の失敗で騒がないよう、3回続けて失敗したときだけ異常とする
RETRY_WAIT_SECONDS = 10
CERT_WARNING_DAYS = 14
WORKERS = 5  # 同時に確かめる数（サイトが無反応のときも、数分で結果を出して知らせるため）

EXIT_OK = 0
EXIT_DOWN = 3  # Python のエラー（1）や引数の間違い（2）と区別する


class CheckError(Exception):
    """確かめた結果、期待と違ったとき"""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """転送先に進まない（管理ページがログイン画面に転送されることを確かめるため）"""

    def redirect_request(self, *args, **kwargs):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def fetch(url: str, body: bytes | None = None, headers: dict[str, str] | None = None):
    """URLを開き、（状態コード, ヘッダー, 中身）を返す。4xx・5xx もエラーにせず返す"""
    request = urllib.request.Request(
        url, data=body, headers={"User-Agent": "site-monitor/1.0", **(headers or {})}
    )
    try:
        with OPENER.open(request, timeout=TIMEOUT_SECONDS) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        with error:
            return error.code, error.headers, error.read()


def expect_status(actual: int, expected: int) -> None:
    if actual != expected:
        raise CheckError(f"状態コードが {actual}（正常なら {expected}）")


def check_page(url: str) -> None:
    status, _, body = fetch(url)
    expect_status(status, 200)
    if SITE_NAME not in body.decode("utf-8", errors="replace"):
        raise CheckError("ページにサイトの名前が見つからない")


def check_data(url: str) -> None:
    status, _, body = fetch(url)
    expect_status(status, 200)
    try:
        rows = json.loads(body)["rows"]
    except (ValueError, KeyError, TypeError) as error:
        raise CheckError("データの形が正しくない") from error
    if not rows:
        raise CheckError("データが空")


def check_meta(url: str) -> None:
    status, _, body = fetch(url)
    expect_status(status, 200)
    try:
        json.loads(body)["exportedAt"]
    except (ValueError, KeyError, TypeError) as error:
        raise CheckError("データの形が正しくない") from error


def check_contact_api(base_url: str) -> None:
    """空の内容を送る。入力チェックで断られる（400）のが正常。503 ならデータベースがつながっていない"""
    status, _, _ = fetch(
        f"{base_url}/api/contact",
        body=b"{}",
        headers={"Origin": base_url, "Content-Type": "application/json"},
    )
    expect_status(status, 400)


def check_login_required(url: str) -> None:
    """ログインなしで開くと、Cloudflare Access のログイン画面に転送されるのが正常"""
    status, headers, _ = fetch(url)
    expect_status(status, 302)
    host = urlparse(headers.get("Location", "")).hostname or ""
    if not host.endswith(".cloudflareaccess.com"):
        raise CheckError("ログイン画面ではない場所に転送された")


def check_certificate(host: str) -> None:
    context = ssl.create_default_context()
    with socket.create_connection((host, 443), timeout=TIMEOUT_SECONDS) as raw:
        with context.wrap_socket(raw, server_hostname=host) as connection:
            expires_at = ssl.cert_time_to_seconds(connection.getpeercert()["notAfter"])
    days_left = int((expires_at - time.time()) // 86400)
    if days_left < CERT_WARNING_DAYS:
        raise CheckError(f"証明書の期限まで残り {days_left} 日")


def build_checks(base_url: str, drill: bool) -> list[tuple[str, Callable[[], None]]]:
    checks: list[tuple[str, Callable[[], None]]] = []
    for path in PAGES:
        checks.append((f"ページ {path}", lambda p=path: check_page(base_url + p)))
    checks.append(("データ meta.json", lambda: check_meta(f"{base_url}/data/meta.json")))
    for name in DATA_FILES:
        checks.append((f"データ {name}.json", lambda n=name: check_data(f"{base_url}/data/{n}.json")))
    checks.append(("お問い合わせ API", lambda: check_contact_api(base_url)))
    for path in ["/admin/", "/api/admin/contacts"]:
        checks.append((f"ログインの守り {path}", lambda p=path: check_login_required(base_url + p)))
    checks.append(("HTTPS の証明書", lambda: check_certificate(urlparse(base_url).hostname or "")))
    if drill:
        checks.append(("【訓練】存在しないページ", lambda: check_page(f"{base_url}/monitor-drill/")))
    return checks


def run_check(check: Callable[[], None]) -> str | None:
    """正常なら None、ATTEMPTS 回続けて失敗したら最後の理由を返す"""
    reason = ""
    for attempt in range(ATTEMPTS):
        if attempt:
            time.sleep(RETRY_WAIT_SECONDS)
        try:
            check()
            return None
        except CheckError as error:
            reason = str(error)
        except (OSError, http.client.HTTPException) as error:  # 接続できない、時間切れ、途中で切れたなど
            reason = f"接続できない（{type(error).__name__}: {error}）"
    return reason


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="公開サイトの死活監視")
    parser.add_argument("--base-url", default=BASE_URL)
    parser.add_argument("--drill", action="store_true", help="わざと1件失敗させる（通知の練習用）")
    args = parser.parse_args()

    failed = 0
    print(f"確認した日時：{datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC")
    print(f"対象：{args.base_url}\n")
    checks = build_checks(args.base_url.rstrip("/"), args.drill)
    with ThreadPoolExecutor(max_workers=WORKERS) as pool:
        reasons = list(pool.map(run_check, [check for _, check in checks]))
    for (name, _), reason in zip(checks, reasons):
        failed += reason is not None
        print(f"- OK {name}" if reason is None else f"- **NG {name}**：{reason}")
    print(f"\n結果：{'すべて正常' if not failed else f'{failed} 件の異常'}")
    return EXIT_DOWN if failed else EXIT_OK


if __name__ == "__main__":
    sys.exit(main())
