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
check top     https://blog.parumenn.com/                              "ぱるめんプレス"
check article https://coconyas.parumenn.com/article/muse-orchestration "MuseでMuseを操作した話"
redir=$(curl -s -o /dev/null --max-time 15 -w "%{http_code} %{redirect_url}" https://blog.parumenn.com/article/muse-orchestration)
if [ "$redir" = "301 https://coconyas.parumenn.com/article/muse-orchestration" ]; then echo "OK   apex-redirect"; else echo "FAIL apex-redirect: $redir"; fail=1; fi
check about   https://blog.parumenn.com/about
check sitemap https://blog.parumenn.com/sitemap.xml                   "<urlset"
check robots  https://blog.parumenn.com/robots.txt                    "User-agent"
check healthz https://blog.parumenn.com/healthz                       "ok"
# --- J-154 (§27): 稼働プロセスの鮮度チェック ---------------------------------
# J-98 レース対策。Pod が git-sync の blogcurrent 切替より前に起動すると、
# 稼働プロセスは起動時点の旧 server.mjs を読み込んだままになり、静的
# クライアント (切替後の新版) とサーバ応答の形状がずれてコンソールが
# 落ちる (J-153 デプロイで articleViews 欠落により再発)。各 blog-app
# Pod について次を確認し、どちらか満たさなければ FAIL とする:
#   (a) PID 1 の開始時刻 (/proc/1 の mtime) が、blogcurrent の指す
#       worktree の作成時刻 (ディレクトリ mtime) より新しいこと
#   (b) blogcurrent 経由で解決される server.mjs の sha256 先頭16桁が
#       Deployment の annotation blog/src-sha256 と一致すること
# FAIL 時の復旧は kubectl rollout restart deployment/blog-app。
# 注意: blog と無関係なコミットで blogcurrent が切り替わった場合も (a) は
# FAIL になり得る (バンドルが同一でもプロセス起動が worktree より古い)。
# その場合も rollout restart で解消する。Pod 内の busybox stat は %W
# (作成時刻) を返さないため、作成時刻の近似としてディレクトリ mtime を使う。
NS_BLOG=$(kubectl get deploy blog-app -o jsonpath='{.metadata.namespace}' 2>/dev/null)
if [ -z "$NS_BLOG" ]; then
  echo "FAIL process-freshness: kubectl unavailable"; fail=1
else
  EXPECTED_SHA=$(kubectl -n "$NS_BLOG" get deploy blog-app -o jsonpath='{.spec.template.metadata.annotations.blog/src-sha256}' 2>/dev/null)
  if [ -z "$EXPECTED_SHA" ]; then
    EXPECTED_SHA=$(kubectl -n "$NS_BLOG" get deploy blog-app -o yaml 2>/dev/null | grep 'blog/src-sha256' | head -1 | sed 's/.*: *//; s/"//g')
  fi
  PODS=$(kubectl -n "$NS_BLOG" get pods --field-selector=status.phase=Running -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}' 2>/dev/null | grep '^blog-app-')
  if [ -z "$PODS" ]; then
    echo "FAIL process-freshness: no running blog-app pods"; fail=1
  fi
  for POD in $PODS; do
    read -r PID1_EPOCH WT_EPOCH POD_SHA <<<"$(kubectl -n "$NS_BLOG" exec "$POD" -- sh -c '
      WT=$(readlink -f /git/blogcurrent 2>/dev/null)
      echo "$(stat -c %Y /proc/1 2>/dev/null) $(stat -c %Y "$WT" 2>/dev/null) $(sha256sum "$WT/blog/server/server.mjs" 2>/dev/null | cut -c1-16)"
    ' 2>/dev/null)"
    if [ -z "$PID1_EPOCH" ] || [ -z "$WT_EPOCH" ] || [ -z "$POD_SHA" ]; then
      echo "FAIL process-freshness $POD: could not inspect pod"; fail=1; continue
    fi
    if [ "$POD_SHA" != "$EXPECTED_SHA" ]; then
      echo "FAIL process-freshness $POD: server.mjs sha $POD_SHA != annotation $EXPECTED_SHA"; fail=1; continue
    fi
    if [ "$PID1_EPOCH" -le "$WT_EPOCH" ]; then
      echo "FAIL process-freshness $POD: PID 1 predates the current worktree (J-98 race; rollout restart required)"; fail=1; continue
    fi
    echo "OK   process-freshness $POD"
  done
fi
if [ $fail -eq 0 ]; then echo "ALL CHECKS PASSED"; else echo "SOME CHECKS FAILED"; fi
exit $fail
