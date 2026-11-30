// 投稿者コンソールの公開設定 (Phase 2)。
// ここに置くのは公開情報のみ（Turnstile のサイトキーはページに埋め込む
// 前提の公開キー。シークレットキーはサーバ側 Secret のみで保持する）。
// turnstileSiteKey が空文字の間はウィジェットを表示せず、従来動作になる。
window.GO_CONSOLE_CONFIG = {
  turnstileSiteKey: '0x4AAAAAAGZmRv-jbSIdOecE',
};
