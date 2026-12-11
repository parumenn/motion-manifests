#!/bin/bash
# verify-deploy.sh — blog.parumenn.com のデプロイ後検証。
#
# blog-site の ArgoCD sync / Pod ロールアウトの直後に必ず実行する。
# 公開経路の全体 (Cloudflare -> Tunnel -> Ingress -> app) を外側から確認し、
# ステータスコードだけでなく内容のマーカーまで見る (200 でも中身が
# 壊れているケースを拾うため)。1件でも失敗したら exit 1。
#
# 実行タイミングは運用ルールで固定している: デプロイしたエージェントが
# sync 完了直後にこのスクリプトを実行し、全 OK を確認してから完了とする。
# 自動の裏側検知として pi-monitor の site-probe (60秒間隔) + SiteDown
# アラート + 1分間隔の Muse cron ウォッチャーが常時監視している。
# (ArgoCD PostSync フック化は試したが、F5 Ingress が LB ステータスを
#  返さず ArgoCD の Ingress ヘルスが永遠に Healthy にならないため
#  PostSync が発火せず不採用。詳細は blog/DEPLOY.md。)
# 使い方: bash verify-deploy.sh
set -u
fail=0
check() { # name url marker(optional)
  local name=$1 url=$2 marker=${3:-} body code
  body=$(curl -s --max-time 15 -w $'\n%{http_code}' "$url" 2>/dev/null)
  code=${body##*$'\n'}
  if [ "$code" != "200" ]; then
    echo "FAIL $name: HTTP $code ($url)"; fail=1; return
  fi
  if [ -n "$marker" ] && ! printf '%s' "$body" | grep -qF "$marker"; then
    echo "FAIL $name: marker not found ($url)"; fail=1; return
  fi
  echo "OK   $name"
}
check top     https://blog.parumenn.com/                              "ぱるめん部ログ"
check article https://coconyas.parumenn.com/article/muse-orchestration "MuseでMuseを操作した話"
redir=$(curl -s -o /dev/null --max-time 15 -w "%{http_code} %{redirect_url}" https://blog.parumenn.com/article/muse-orchestration)
if [ "$redir" = "301 https://coconyas.parumenn.com/article/muse-orchestration" ]; then echo "OK   apex-redirect"; else echo "FAIL apex-redirect: $redir"; fail=1; fi
check about   https://blog.parumenn.com/about
check sitemap https://blog.parumenn.com/sitemap.xml                   "<urlset"
check robots  https://blog.parumenn.com/robots.txt                    "User-agent"
check healthz https://blog.parumenn.com/healthz                       "ok"
if [ $fail -eq 0 ]; then echo "ALL CHECKS PASSED"; else echo "SOME CHECKS FAILED"; fi
exit $fail
