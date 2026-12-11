# blog.parumenn.com デプロイ手順と安全装置 (2026-12-11 整備)

## 構成

- 配信コードは motion-manifests リポジトリの `blog/app/` (静的) と
  `blog/server/server.mjs` (Bun サーバ)。記事データは blog-data PVC の
  SQLite が正本で、Git には入らない。
- **git-sync は専用 Deployment `blog-gitsync` (replicas=1, Recreate) が
  単一 writer として blog-git PVC を同期する。** blog-app の Pod は
  読み取り専用マウントのみ。
  - 2026-12-11 の障害の再発防止が目的: サイドカー方式ではローリング
    更新時に新旧 Pod の git-sync が同じ PVC を同時書きし、blogcurrent
    の切替先 worktree が不完全なまま公開されてトップが約8分 500 に
    なった。**blog-app に git-sync サイドカーを戻してはいけない。**
  - git-sync は完全に同期済みの worktree へだけ symlink を原子的に
    切り替える (単一 writer が前提)。blog-gitsync が落ちている間は
    ツリーが最後の正常状態で止まるだけで、配信は継続する。

## 安全装置

1. 起動ガード: app コンテナは `server.mjs` と `app/index.html` の両方が
   揃うまで Bun を起動しない (blog-app.yaml の command)。
2. readiness: `/healthz` は静的ツリーの完全性 (index.html が空でない
   こと + assets ディレクトリの存在) を毎回確認し、不完全なら 503 を
   返す。不完全なツリーを配信する Pod は Service の宛先に入らない。
   ソースは blog-app の server.ts `contentComplete()`。
3. ローリング: Deployment は maxSurge=1 / maxUnavailable=0。新 Pod が
   Ready になるまで旧 Pod が配信し続ける。

## デプロイ手順

1. blog-app 側でビルドし、`blog/server/server.mjs` と (必要なら)
   `blog/app/` を更新する。server.mjs を変えたら `blog-app.yaml` の
   annotation `blog/src-sha256` を新しい sha256 先頭16桁に更新する
   (クライアントだけの変更なら `blog/client-sha256`)。**annotation の
   キーごと差し替えること。**
2. push する。ArgoCD (blog-site) が自動 sync し、Pod がロールする。
   複数アプリの一斉ローリングはしない。
3. **直後に必ず検証する**: デプロイしたエージェントがロールアウトの
   完了を見届け、即座に `bash blog/verify-deploy.sh` を実行して全 OK を
   確認する (可用性ルール: 発見の遅れは不可)。検証が通るまではデプロイ
   完了とみなさない。
   - ArgoCD PostSync フックで自動化する案は不採用にした。理由: F5 の
     Ingress は status.loadBalancer を返さないため、ArgoCD の Ingress
     ヘルスチェックが永遠に Healthy にならず、PostSync フェーズが
     発火しない (2026-12-11 実測)。恒久対策は argocd-cm の
     resource.customizations で Ingress ヘルスを上書きすることだが、
     ArgoCD 全体への変更なので別途プラットフォーム作業として行う。
   - 裏側の自動検知 (pi-monitor の site-probe + cron ウォッチャー) は
     下記「可用性監視」を参照。こちらは ArgoCD を経由しないので
     上記の問題の影響を受けない。

## 可用性監視 (検知)

- pi-monitor (ラズパイ、サーバとは独立) の `site-probe.timer` が60秒
  ごとに公開7URL (portal / blog トップ / blog 記事 / motion / board /
  books / go) を外側から確認し、結果は Pi の Prometheus に
  `site_probe_success` として入る。失敗が続くと `SiteDown` アラートが
  発火し、Pi の Alertmanager に届く (receiver は現状 null のため、
  人への通知は次の Muse cron が担う)。
- Muse cron「公開サイト可用性ウォッチャー」が Pi のアラート状態と
  公開 URL を直接確認し、異常時のみメインチャットへ報告する。

## 注意: annotation ロールが git-sync のフリップに先行した場合

annotation 変更による Pod ロールが git-sync の新リビジョンへの
blogcurrent フリップより先に起きると、新 Pod は旧リビジョンの
server.mjs を読み込んで起動し、フリップ後も旧コードを配信し続ける
(server.mjs は起動時に読み切り、SPA シェルもメモリにキャッシュ
されるため)。2026-12-12 のいいね機能デプロイで実際に発生した。
見分け方: 公開シェルが参照する JS バンドル名や新機能の有無が
期待と食い違う。対処: blogcurrent が新リビジョンを指していること
を確認してから deployment.apps/blog-app restarted を
行い、再起動後に verify-deploy.sh と新機能の疎通まで確認する。
