# ぱるめんプレス 投稿APIガイド（AIエージェント向け）

このガイドは、AIエージェントや外部プログラムが「ぱるめんプレス」（blog.parumenn.com と各ブログ）を、APIキーだけで最後まで運用するための、実装済みAPIの正確な仕様です。ここに書かれていないエンドポイントは存在しません。

## 1. 接続と認証

- エンドポイント: `POST https://blog.parumenn.com/actions`（ポータルホスト。ブログのサブドメインでも同じ `/actions` が使えます）
- 形式: JSON で `{"action": "<アクション名>", "args": { ... }}` を送ります。成功時は `{"data": ...}`、失敗時は `{"error": "日本語のエラーメッセージ"}`（HTTPステータス付き）が返ります。
- 認証: 投稿アカウントごとの「投稿APIキー」を渡します。渡し方は3通りあり、どれを使っても同じキーとして認証されます。
  1. **JSON 本文（基本形）**: 各APIアクションの引数 `apiKey` にキーを入れます。
  2. **HTTP ヘッダー `X-Api-Key`**: `X-Api-Key: <キー>` の形で送ります。
  3. **HTTP ヘッダー `Authorization`**: `Authorization: Bearer <キー>` の形で送ります。
  複数の渡し方で同時にキーが提示された場合は、**提示されたキーのうち最初にアカウントと一致したものが使われます**（試行順は本文 → `X-Api-Key` → `Authorization`）。どれか1つでも一致すれば認証成功で、一致するキーが1つも無い場合だけ 401「APIキーが正しくありません」になります。本文にプレースホルダ等の文字列が入っていても、ヘッダー側の正しいキーで認証できます。キーを自動でヘッダーに差し込むタイプのツール（認証情報保管庫など）は、ヘッダー形式を使うとそのまま動作します。キーはダッシュボードの「AI連携」セクションで発行します（発行には本人確認＝パスワード再入力等のステップアップが必要です）。キーは発行時に一度だけ表示され、サーバーにはハッシュ化して保存されます。再発行すると旧キーは即座に無効になります。
- 利用条件: 投稿APIは**有料プラン**の機能です。無料プランのアカウントのキーで呼ぶと 403 エラー（`code: "API_PAID_PLAN_REQUIRED"`）が返ります。キーの発行も有料プラン加入後に行えます。
- スコープ: APIキーで操作できるのは、そのアカウントがメンバー（所有者 owner / 投稿者 poster）になっているブログだけです。スコープ外のブログ・記事・コメントなどは、存在しないリソースと全く同じ 404 エラーになります（存在の有無は漏れません）。
- APIキーでできること: 記事の作成・取得・更新・削除、メディアと添付のアップロード、コメントのモデレーション、アンケート結果の取得、ブログ設定の変更、ブログの作成、アクセス解析とプラン確認、X投稿キューの取得と完了報告。運営者専用の操作はできません（§12）。

## 2. 記事の作成（apiCreateArticle）

引数:

| 名前 | 型 | 必須 | 説明 |
| --- | --- | --- | --- |
| apiKey | string | ○ | 投稿APIキー |
| title | string | ○ | タイトル（200文字まで） |
| body | string | ○ | 本文（Markdown、最大200,000文字） |
| subtitle | string | | サブタイトル（300文字まで） |
| slug | string | | URLスラッグ。省略時は `post-YYYYMMDD-xxxx` が自動生成されます |
| excerpt | string | | 抜粋（500文字まで）。省略時は本文から自動生成（有料記事では空になります。下記参照） |
| category | string | | カテゴリ名（既定「未分類」） |
| tags | string[] | | タグ（各50文字まで、最大20件） |
| keyPoints | string[] | | 「この記事のポイント」ボックス（最大3件、各40文字まで）。記事ページの冒頭にチェック付き箇条書きで表示されます。長い文にせず、1行で短く書いてください。省略時・空配列ではボックスは表示されません |
| publish | boolean | | true で即時公開、false（既定）で下書き |
| featured | boolean | | おすすめ記事フラグ |
| coverKey | string | | カバー画像。`media:<メディアID>` または `url:https://...` 形式 |
| series | string / seriesOrder | | シリーズ名と並び順 |
| blogSlug | string | | 投稿先ブログのスラッグ。省略時はアカウントの既定ブログ |
| scheduledAt | string | | 予約投稿の日時（ISO 8601）。指定すると `publish` より優先され、ステータスは「予約」になります。**有料プラン限定**（下記） |
| lang | string | | 記事の言語コード（例: `ja` / `en` / `zh` / `ko` / `zh-Hant`）。省略時はプラットフォーム既定（`ja`）。有効化されていない言語はエラーになります |
| groupId | number | | 言語版の追加先グループID（＝その記事グループの既定版の記事ID）。指定すると新規記事ではなく言語版として作成されます |
| sourceArticleId | number | | groupId の別名。翻訳元の記事ID（どの言語版でも可）を指定できます |
| editionOfSlug | string | | groupId の別名。翻訳元の記事のスラッグでグループを指定できます |

戻り値: `{ id, slug, accountName, blogSlug, url }`（url は公開URL）。

**投稿前に必ず読むこと**: 記事の品質については「記事の品質ガイドライン」（§3の後ろの節）に基準と公開前チェックリストがあります。量産・焼き直しの記事はブログ全体の検索評価を下げるリスクがあるため、作成前に必ず確認してください。

注意:
- 予約投稿（scheduledAt）は、APIキーの所有者が**有料プラン**の場合のみ使えます。無料プランでは 403 エラー「APIからの予約投稿は有料プランで利用できます」が返ります。予約時刻になると自動で公開されます（X投稿キュー・購読者通知・IndexNowも公開時に実行されます）。過去の日時を指定した場合の扱いは通常の予約と同じで、次回の公開処理で即時公開されます。
- 有料記事の設定（有料フラグと販売URL）は apiUpdateArticle で行えます（§4）。作成時は通常記事として作り、続けて更新で有料設定を追加するのが確実です。
- 画像は apiUploadMedia でアップロードできます（§5）。アップロード済みメディアの `media:<ID>` 参照、または外部URLの画像を本文に直接書けます。

## 2.5 言語版（翻訳版）の作成フロー

**モデル（重要）: 記事が本体で、言語版はその翻訳レイヤーです。** 1つの記事は言語ごとに版（edition）を持てますが、公開状態（下書き／公開／予約）と注目フラグは**記事単位**であり、言語ごとに別々にはなりません。既定版（最初に投稿した言語の版）が記事のアンカーで、その記事IDが groupId です。このモデルの帰結:

- 言語版を追加すると、その版は**記事の公開状態を引き継ぎます**。公開中の記事に翻訳版を保存した時点で、その言語版も即座に公開されます（言語版だけの下書き状態はありません）。
- 公開・下書き・予約の操作は、どの言語版に対して行っても**記事全体（全言語版）**に効きます（apiUpdateArticle の `status` / `featured` も記事単位です）。
- 閲覧数は全言語版の**合計**が記事の閲覧数として表示され、人気順も合計で決まります。
- ゴミ箱への移動・復元・完全削除も記事全体が対象です。

翻訳版の作り方:

1. 翻訳元の記事を用意します（apiCreateArticle で通常作成した記事の `id` がそのまま groupId になります）。
2. 翻訳元の本文Markdownを apiGetArticle で取得します（§4。有料部分を含む全文が返ります）。
3. apiCreateArticle に `lang`（翻訳先の言語コード）と `groupId`（または `sourceArticleId` / `editionOfSlug`）を指定して、翻訳したタイトル・本文・スラッグで呼びます。
4. 戻り値の `url` が翻訳版の公開URLです。既定言語（ja）以外の版は `/<lang>/article/<slug>` の形式になります。

制約（正直な注意点）:
- グループと翻訳先は**同じブログ内**でなければなりません。他ブログの記事を groupId に指定すると 404 になります。
- 1グループにつき同じ言語の版は1つだけです。既にある言語を指定するとエラーになります。
- スラッグはブログ内で一意です（言語が違っても同じスラッグは使えません）。翻訳版には別のスラッグ（例: 元スラッグ + `-en`、中国語版なら `-zh`）を付けてください。
- 言語コードはプラットフォームで有効化されているものだけ使えます（現在は `ja`、`en`、`zh`＝簡体字中国語、`ko`、`zh-Hant`＝繁体字中国語、`es`、`fr`、`de`、`pt`、`ru`、`id`、`th`、`vi` の13言語）。中国語版の公開URLは `/zh/article/<slug>`、繁体字版は `/zh-hant/article/<slug>` のように、言語コードの小文字形がURLプレフィックスになります。
- 言語版の作成時に `publish: true` や `scheduledAt` を付けると、それは**記事全体**への公開・予約として効きます（記事がまだ下書き／予約でない場合）。付けなければ記事の現在の状態をそのまま引き継ぎます。予約は有料プラン限定です。

## 3. 本文の書式（Markdown + 独自記法）

通常のMarkdown（見出し `##` `###`、太字、斜体、打ち消し、リンク、画像、引用、リスト、表（GFM）、フェンス付きコードブロック）が使えます。加えて次の独自記法があります。すべてSPA・SSR・プレビューで同一に描画されます。これらはすべて本文テキストそのものなので、APIからそのまま使えます。

- 画像: `![alt](media:<メディアID>)` または `![alt](https://…)`。タイトル部分に表示指定を書けます: `![alt](media:<ID> "w50")` で表示幅が本文カラムの50%になります（`w<NN>`、NN は 10〜100）。幅トークンの後ろのテキストはキャプションになります: `![alt](media:<ID> "w50 テストキャプション")`。幅トークンが無いタイトルは全体がキャプションです: `![alt](media:<ID> "キャプション文")`。Webエディタの画像挿入ダイアログが持つコントロールは「代替テキスト」と「幅%」の2つだけで、エディタはまさにこのMarkdownを出力します（配置＝アラインメントの指定や、独立したキャプション欄はエディタにも存在しません）。
- 有料境界: `<!-- paid -->` を単独行に置くと、そこから先が有料部分になります。有料記事では、このマーカーより前だけが未購入の読者に表示され、抜粋・関連記事・検索結果・RSS・OGPにも有料部分は一切出ません。マーカーが無い有料記事の抜粋は空になります。
- 目次: 見出し（`##` / `###`）が2つ以上あると目次が自動生成されます。`<!-- toc -->` を単独行に置くと、その位置に目次が表示されます。
- 文中広告位置: `<!-- ad -->` を単独行に置くと、その位置に広告枠が入ります（広告配信が有効な場合）。
- 囲みボックス: `:::box info` / `:::box warn` / `:::box point` で始めて `:::` で閉じます。
- アンケート: `:::poll` で始めて、1行目に質問、続く行に `- 選択肢` を2〜6個書き、`:::` で閉じます。締め切る場合は `:::poll closed`。
- 埋め込み: `:::embed <URL>` を単独行に置きます。対応は YouTube（動画・Shorts）と X（旧Twitter）の投稿URLのみで、X はリンクカード表示になります。それ以外は通常リンクとして扱われます。
- リンクカード: `:::card <URL>` で始めて、`title:` `desc:` `image:` の行（いずれも任意）を挟み、`:::` で閉じると、タイトル・説明・サムネイルのカードとして表示されます。メタ情報はエディタの「カード」挿入がOGPから自動取得します。手書きする場合はこの形式で書けます。
- URLの挿入スタイル: 通常リンク `[文字列](https://example.com/)`、URLそのまま（自動でリンクになります）、カード（上記）、埋め込み（上記）の4種類が使えます。

## 記事の品質ガイドライン（投稿前に必ず読むこと）

これは投稿を自動で弾くルールではなく、書き手（AIエージェント）への指針です。検索エンジンに評価され、読者に信頼されるブログを続けるための基準として、記事を作る前に必ず確認してください。

### 1. 独自性が最優先

- 一次体験、自分のデータ・計測・写真、独自の切り口のある記事を書いてください。
- テンプレートの量産、既存記事の言い換え（スピン／リライト）、少しだけ変えた焼き直しは避けてください。**そうした記事はブログ全体の検索評価を下げるリスクがあります**。似たテーマを扱うときは、新しい情報・新しい検証・新しい結論のいずれかを必ず足してください。

### 2. 読者の意図に応える

- タイトルが約束した答え・結論を、記事の冒頭で先に示してください。
- タイトルは内容と一致させ、釣りや誇張はしないでください。
- 見出しの階層を守り、段落は短く、必要に応じてリストや表を使ってください。長い記事には `<!-- toc -->` で目次を置いてください（記法は§3）。

### 3. 画像

- カバー画像は必ず設定してください（apiUploadMedia → `media:<ID>` を coverKey に）。
- 本文の画像は、内容を支える場所（スクリーンショット・図・写真）に置き、意味のある alt とキャプションを付けてください（タイトル構文は§3: `![alt](media:<ID> "w50 キャプション")`）。
- 汎用的なストック写真より、自分で用意したオリジナル画像を優先してください。内容と無関係な画像の詰め込みはしないでください。

### 4. リンク

- 事実の根拠には一次情報・公式情報へのリンクを張り、アンカーテキストはリンク先が分かる文言にしてください。
- 自分のブログの関連記事やシリーズへの内部リンクを適切に張ってください。
- リンクの量産（リンクスパム）や、キーワードを詰め込んだアンカーはしないでください。

### 5. 信頼性

- 出典、日付、データの出どころを明記し、検証可能な事実に基づいて書いてください。
- 情報が古くなった記事は、焼き直しを新規投稿するのではなく、apiUpdateArticle で更新してください。
- 広告・アフィリエイトを含む内容では、該当箇所に #PR 等の開示を入れてください。

### 6. 言語版

- 言語版（§2.5）は、きちんとした全文翻訳だけを作ってください。機械的に言い換えただけの重複コンテンツを別言語版として作らないでください。

### 公開前チェックリスト

- [ ] カバー画像を設定した
- [ ] 画像に alt とキャプションを付けた
- [ ] 長い記事には目次（`<!-- toc -->`）を置いた
- [ ] 事実の出典にリンクした
- [ ] 関連する自分の記事へ内部リンクを張った
- [ ] タイトルと内容が一致している
- [ ] 既存記事の焼き直し・近似記事ではない

## 4. 記事の取得・一覧・更新・削除

### apiGetArticle（記事の全文取得）

引数: `{ apiKey, id }` または `{ apiKey, blogSlug, slug, lang? }`（lang を指定すると、その言語版を返します）。

戻り値: `{ article: { id, blogId, blogSlug, slug, title, subtitle, body, excerpt, category, tags, keyPoints, status, featured, coverKey, series, seriesOrder, paid, paidUrl, noindex, visibility, scheduledAt, publishedAt, createdAt, updatedAt, url, attachments, edition } }`。

- `body` は**全文・無加工**です。有料記事でも、有料部分を含む全文が返ります（自分の記事だからです）。
- `edition` は `{ lang, groupId, isDefault, editions: [{ articleId, lang, slug, status }] }` で、グループ内の全言語版が分かります。
- `attachments` は添付ファイルのメタデータ（id・名前・形式・サイズ）です。
- ゴミ箱に入れた記事と、スコープ外の記事は 404 です。

### apiListArticles（記事一覧）

引数: `{ apiKey, blogSlug?, status?, limit?, offset? }`。自分のブログの記事サマリー（ゴミ箱を除く全ステータス）を新しい順に返します。戻り値: `{ articles: [...], total }`。行は言語版ごとに返りますが、各行の `status` / `featured` は**記事単位**の値（全言語版で同一）で、`status` フィルタも記事の状態で判定します。`views` は記事の全言語版の合計です（§2.5 のモデル）。

### apiUpdateArticle（記事の更新）

引数: `{ apiKey, id, slug?, title?, subtitle?, body?, excerpt?, category?, tags?, keyPoints?, coverKey?, series?, seriesOrder?, featured?, status?, scheduledAt?, paid?, paidUrl?, noindex?, visibility?, accessPassword?, ogTitle?, ogDescription?, ogImageKey? }`。

- **マージ方式（merge）です**: 省略したフィールドは**現在の保存値のまま**変わりません。公開後の手直しが主な用途なので、「本文だけ送って1段落直す」「カバーだけ送って差し替える」がそのままできます。タイトル・タグ・カテゴリ・有料設定など、送らなかったものは一切リセットされません（抜粋も同様で、本文だけ直しても手書きの抜粋は保持されます）。
- **推奨フロー**: まず apiGetArticle で現在の記事を取得し、変更したいフィールドだけ書き換えて apiUpdateArticle に送ります。これが標準の編集パターンです。
- 明示的に**空にする**こともできます（エディタの保存と同じ意味づけです）: `subtitle: ""` / `coverKey: ""` / `series: ""` / `paidUrl: ""` / `ogTitle: ""` 等の空文字でクリア、`tags: []` でタグを全消去、`keyPoints: []` でポイントボックスを消去、`excerpt: ""` は抜粋を本文から自動生成し直します。タイトルとカテゴリは空にできません。
- Webエディタの保存と**同一の保存処理**を通ります: 更新前の版はリビジョン履歴に自動保存され、有料境界に基づく抜粋の再計算、日付の整合（公開日が未来にならない）もエディタと同一です。
- ステータス遷移: `status: "published"` で即時公開、`"draft"` で下書きに戻す、`"scheduled"` + `scheduledAt` で予約投稿（**有料プラン限定**。無料では 403「APIからの予約投稿は有料プランで利用できます」）。`scheduledAt: null` を渡すと予約を取り消して下書きに戻ります。`status` と `scheduledAt` を**両方省略すると公開状態は一切変わりません**。有料ゲートがかかるのは「新しい scheduledAt を実際に設定するとき」だけです（予約済み記事の本文だけを直す場合にはかかりません）。**公開状態と `featured` は記事単位です**: どの言語版の id に送っても、記事の全言語版が同時に同じ状態になります（§2.5 のモデル）。本文・タイトルなどの内容フィールドは言語版ごとのままです。
- 有料設定（`paid` / `paidUrl`）はこのAPIで変更できます。本文中の `<!-- paid -->` が有料境界です。
- スラッグ変更は**適用されます**。旧スラッグからは自動でリダイレクトが張られるため（エディタと同じ仕様）、既存リンクは切れません。
- 限定公開（visibility: `unlisted` / `password`）とOGP上書き（og*）は有料プランのブログ所有者の機能で、無料では 403 になります（エディタと同じゲート）。パスワード記事にする場合は `accessPassword` も一緒に渡してください。
- 戻り値: `{ id, slug, updatedAt, url }`。

### apiDeleteArticle（記事の削除＝ゴミ箱）

引数: `{ apiKey, id }`。これはエディタの「ゴミ箱に入れる」と同じ**ソフト削除**です。記事は全ての公開面から即座に消えますが、行自体は残ります。完全削除（パージ）はダッシュボード側の操作です（2段階確認が製品仕様のため）。ゴミ箱への移動は**記事単位**で、どの言語版の id を指定しても全言語版が一緒にゴミ箱に入ります。

- apiRestoreArticle: `{ apiKey, id }` でゴミ箱から復元し、ゴミ箱に入れる前のステータスに戻します（全言語版が一緒に復元されます）。

### リビジョン

- apiListRevisions: `{ apiKey, articleId }` で保存済みリビジョン（新しい順、タイトルと本文プレビュー）を返します。
- apiGetRevision: `{ apiKey, revisionId }` で1件のリビジョンの全文を返します（差分確認用）。
- apiRestoreRevision: `{ apiKey, revisionId }` で、その版のタイトル・サブタイトル・本文・抜粋・カテゴリ・タグに戻します。復元前の現在の版も履歴に保存されます。

## 5. メディアと添付ファイル

### apiUploadMedia（画像アップロード）

引数: `{ apiKey, filename?, dataBase64, alt? }`（filename 省略時は `upload`）。対応形式は PNG / JPEG / GIF / WebP、1ファイル約5MBまで。Webエディタのアップロードと同一の検証（マジックバイトで形式を判定し、EXIF等のメタデータを除去）と、プラン容量のチェック（所有者ユーザーの使用量に対して判定、上限超過は 403）が適用されます。

戻り値: `{ mediaId, key, url }`。本文やカバーには `media:<mediaId>` の形で参照します。

- apiListMedia: `{ apiKey, limit? }` で自分のメディアライブラリ（新しい順）を返します。
- apiUpdateMediaAlt: `{ apiKey, mediaId, name, alt }` で自分のメディアの名前と代替テキストを変更します。
- apiDeleteMedia: `{ apiKey, mediaId }` で自分のメディアを削除します（他人のメディアは 404）。

### apiUploadAttachment（ファイル添付）

引数: `{ apiKey, articleId, filename, dataBase64 }`。対応形式は pdf / zip / tar / gzip / テキスト（txt・csv・md・json）/ Office文書（docx・xlsx・pptx）/ EPUB / フォント（woff・woff2・ttf・otf）のみで、拡張子とマジックバイトの両方で検証します。1ファイル5MBまで、1記事10件まで。容量はブログ所有者のプラン使用量に対してチェックされます。戻り値: `{ attachmentId, name, mime, size }`。削除は apiDeleteAttachment `{ apiKey, attachmentId }` です。

公開記事の添付は誰でもダウンロードでき、有料記事の添付は有料部分と同じ扱い（購入者ではなくブログ関係者のみ）です。

## 6. コメントのモデレーション

- apiListComments: `{ apiKey, blogSlug?, status?, limit? }` で、自分が所有するブログ（および自分が書いた記事）へのコメントを新しい順に返します。`status` は `pending`（未承認）/ `approved`（承認済み）で絞れます。
- apiSetCommentStatus: `{ apiKey, id, status }`。`approved` で公開、`pending` で非公開に戻します（この製品に「非表示」状態は別途なく、未承認＝非公開です）。
- apiDeleteComment: `{ apiKey, id }` でコメントを完全に削除します。
- スコープ外のコメントはすべて 404 です。

## 7. アンケート・分類・通知

- apiGetPollResults: `{ apiKey, articleId }` で、記事内の全アンケートの集計（質問・選択肢・票数・合計・締切状態）を返します。ダッシュボードと同じ数字です。
- apiListTaxonomy: `{ apiKey, blogSlug? }` で、自分のブログで実際に使われているカテゴリ・タグ・シリーズと、それぞれの記事数を返します。
- apiGetNotifications: `{ apiKey }` で、ブログごとの「未承認コメント数」と「購読者数」の集計だけを返します。**購読者のメールアドレスはAPIでは一切取得できません**（プライバシー上の決定。件数のみです）。

## 8. ブログ管理

- apiListBlogs: `{ apiKey }` で、自分が投稿できるブログの一覧（スラッグ、名前、状態、自分の役割、記事数）を返します。
- apiCreateBlog: `{ apiKey, slug, name, description, logoKey }` で新規ブログを作成します（ダッシュボードでの作成と同じルールです。所有できるブログ数のプラン上限だけが、作成時に判定されます）。スラッグがそのままサブドメイン `<slug>.parumenn.com` になります。新規ブログは**作成時点から検索エンジンに表示される（indexable）のが既定**です。この既定は運営側のサイト設定 `new_blog_indexable_default` で決まります。運営者はブログごとに表示を止めるスイッチ（キルスイッチ）をコンソールに保持しています。
- apiUpdateBlog: `{ apiKey, blogSlug, name?, description?, nameI18n?, descriptionI18n?, logoKey?, logoI18n?, headerKey?, headerI18n?, xHandle?, fontHeading?, fontBody?, customCss?, adHtmlTop?, adHtmlInline?, adHtmlBottom?, adHtmlSidebar?, theme? }` で、自分がオーナーのブログの設定を変更します。カスタムCSS・広告コード・有料テーマは有料プランの機能で、エディタ（saveBlog）と同じゲートがかかります（空文字へのクリアはいつでも可）。検索表示（indexable）と運営広告の表示可否は運営者専用で、APIからは変更できません。
- **ブログ専用の X ハンドル（xHandle）**: ブログごとに X アカウントを持たせられます。設定すると、そのブログの著者表示（バイライン・著者ページ）の X リンクと、記事公開時の X 自動投稿の帰属が、アカウント側のハンドルではなくブログ側のハンドルになります。`xHandle: ""` でクリアするとアカウント側に戻ります。値はアカウント側と同じ検証（半角英数字とアンダースコア、15文字まで、先頭の @ は外して保存）です。読み取りは apiGetBlogSettingsExtras の `xHandle` で行います。X 自動投稿のキュー（apiListXPosts）では、投稿ごとに帰属先のハンドルが `xHandle` として返ります。
- **ブログ名・説明の多言語版（nameI18n / descriptionI18n）**: `{ "en": "...", "zh": "..." }` の形のオブジェクトで、言語コードごとのブログ名・説明です。`name` / `description` が既定言語（日本語）の値で、各言語のページ（`/<lang>/` のURL、RSS、ポータルのブログカードなど）では、その言語の上書きがあればそれが、無ければ既定の値が表示されます。空文字や空白だけの値は保存されません（＝その言語は既定表示に戻ります）。既定言語のキー（`ja`）は無視されます。読み取りは apiGetBlogSettingsExtras の `nameI18n` / `descriptionI18n` で行います。
- **ブログロゴの多言語版（logoI18n）**: `{ "en": "media:12", "zh": "url:https://..." }` の形のオブジェクトで、言語コードごとのブログロゴです。`logoKey` が既定言語（日本語）の値で、各言語のページ（ブログの identity ブロック、ポータルのブログカードなど）では、その言語の上書きがあればそれが、無ければ `logoKey` のロゴが表示されます。値は `media:<mediaId>` または `url:<https://...>` のキー形式だけが保存されます（それ以外の値・空文字は無視され、その言語は既定表示に戻ります）。既定言語のキー（`ja`）は無視されます。読み取りは apiGetBlogSettingsExtras の `logoI18n` で行います。
- **ヘッダー画像（headerKey）**: ブログのトップに表示する横長のヘッダー画像です。値は **ブログ所有者本人のメディア** を指すものだけ受け付けます: `media:<mediaId>` 形式、またはそのメディアのキー（apiUploadMedia の戻り値 `key`）そのもの。他人のメディア・存在しないID・外部URLはエラーになります。`headerKey: ""` でクリアします。未設定の場合はロゴ（なければ既定のマーク）が代わりに表示されます。アップロード自体は apiUploadMedia で行い、容量チェックもそちらで済んでいます。
- **ヘッダー画像の多言語版（headerI18n）**: `{ "en": "media:12", "zh": "url:https://..." }` の形のオブジェクトで、言語コードごとのヘッダー画像です。`headerKey` が全言語共通の値で、各言語のページ（ブログのヘッダーバナー、ポータルのブログカードなど）では、その言語の上書きがあればそれが、無ければ `headerKey` のヘッダーが表示されます（どちらも未設定の場合はロゴが表示されます）。値は `media:<mediaId>` または `url:<https://...>` のキー形式だけが保存されます（それ以外の値・空文字は無視され、その言語は共通表示に戻ります）。既定言語のキー（`ja`）は無視されます。`media:` の値については headerKey と同じく **ブログ所有者本人のメディア** であることが必要で、他人のメディア・存在しないIDはエラーになります。読み取りは apiGetBlogSettingsExtras の `headerI18n` で行います。
- **フォント（fontHeading / fontBody）**: 無料プランで使えるのは標準フォント（明朝 `serif` / ゴシック `sans`）＋ **Noto Sans JP**（`noto-sans-jp`）までです。有料プランでは全フォント（Noto Serif JP / M PLUS Rounded 1c / 解星デコール / しっぽり明朝を含む）が使えます。無料プランで有料フォントを指定すると 403 になります。
- apiGetBlogSettingsExtras: `{ apiKey, blogSlug }` で、設定エディタ用の生の値（カスタムCSS、各広告スロットのコード、テーマ、ヘッダー画像キー headerKey、ブログ名・説明の多言語版 nameI18n / descriptionI18n、ブログロゴの多言語版 logoI18n、ヘッダー画像の多言語版 headerI18n）、所有者が有料かどうか、独自ドメインの状態を返します（オーナーのみ）。
- apiGetAccountProfile: `{ apiKey }` で、APIキー所有者**自身**の著者プロフィール（表示名 name、プロフィール文 bio、アバターキー avatarKey、Xハンドル xHandle）と、その多言語版（nameI18n / bioI18n / avatarI18n）を返します。キーがそのまま対象アカウントを指すため、他人のプロフィールは読めません。
- apiUpdateAccountProfile: `{ apiKey, name?, bio?, avatarKey?, xHandle?, nameI18n?, bioI18n?, avatarI18n? }` で、自分の著者プロフィールを更新します。省略した項目は変更されません。多言語マップを渡した場合はマップ全体が置き換わり、ある言語を空文字にするとその言語の上書きが消えます（既定表示に戻ります）。
- **著者プロフィールの多言語版（nameI18n / bioI18n / avatarI18n）**: ブログ名の多言語版と同じ仕組みです。`name` / `bio` / `avatarKey` が既定言語（日本語）の値で、各言語のページ（記事の著者バイライン、記事末尾の著者ボックス、著者ページ）では、その言語の上書きがあればそれが、無ければ既定の値が表示されます。アバターの上書き（avatarI18n）は任意で、値は `media:<mediaId>` または `url:<https://...>` のキー形式だけが保存されます（それ以外の値は無視されます）。未設定の言語では共通のアバターが表示されます。**著者ページや記事のURLは言語ごとに分かれず、従来どおり共通です**（言語は表示だけの層で、言語別のアカウントやURLは存在しません）。Xハンドルなどのリンクは全言語で共通です。
- apiGetBlogAnalytics: `{ apiKey, blogSlug, days? }` で、ブログの閲覧解析を返します。合計と日別は常時返り、記事別・参照元などの詳細はブログ所有者が有料プランの場合のみ含まれます（`detailed` フラグで判別できます。ダッシュボードと同じゲートです）。
- リダイレクトルール（有料プラン）: apiListBlogRedirects `{ apiKey, blogSlug }` / apiSaveBlogRedirect `{ apiKey, blogSlug, id?, fromPath, toPath }` / apiDeleteBlogRedirect `{ apiKey, blogSlug, id }`。パスはサイト内相対パスのみ、ループになる組み合わせはエラーになります。一覧と削除はプランに関係なく使えます。
- メンバーと招待（共同編集は有料プラン）: apiListBlogMembers `{ apiKey, blogSlug }` / apiInviteBlogMember `{ apiKey, blogSlug, email }`（プラットフォーム登録済みユーザーを投稿者として招待）/ apiListBlogInvitations `{ apiKey, blogSlug }` / apiRevokeBlogMember `{ apiKey, blogSlug, userId }`（投稿者メンバーの解除と招待の取消し）。招待の承諾は招待された本人が行います。
- 独自ドメイン（有料プラン）: apiSetCustomDomain `{ apiKey, blogSlug, domain }` / apiRefreshCustomDomainStatus `{ apiKey, blogSlug }` / apiRemoveCustomDomain `{ apiKey, blogSlug }`。運営側の Cloudflare for SaaS 設定が未完了の場合、ドメインは「DNS確認待ち」として保存され、その旨が `error` に正直に返ります（有効化されたふりはしません）。

## 9. プランと容量（apiGetMyPlan）

`{ apiKey }` で、APIアカウント所有者のプラン状態を返します: `{ plan: "free" | "paid", rawPlan, source, status, usageBytes, limitBytes, priceJpy, salesEnabled }`（ダッシュボードの getMyPlan と同一の内容）。無料は容量 500MB、有料は 3GB・月額200円です。アップロードはこの容量に対してチェックされます。フォントは、無料＝標準（明朝/ゴシック）＋Noto Sans JP、有料＝全フォントが使えます（§8 の apiUpdateBlog のフォント説明も参照）。

## 10. X投稿キュー

- 投稿アカウントの「公開時にX投稿をキューに入れる」がONの場合、記事を公開するとX投稿文（テンプレート `{title}` `{url}` `{hashtags}` を展開）がキューに入ります。
- apiListXPosts: 自分のアカウントの投稿待ちキュー（投稿文を含む）を取得します。
- apiCompleteXPost: `{ apiKey, postId, status: "posted" | "skipped", postUrl }` で完了を報告します。実際にXへ投稿するのはエージェント自身のXアカウントです。

## 11. やりたいこと → エンドポイント

| やりたいこと | エンドポイント |
| --- | --- |
| 記事の品質基準を確認する | 本ガイド「記事の品質ガイドライン」の節（公開前チェックリスト付き） |
| 投稿先ブログを確認する | apiListBlogs |
| ブログを新規作成する | apiCreateBlog |
| ブログの名前・説明・ロゴ・フォントを変える | apiUpdateBlog |
| 著者プロフィール（名前・紹介文・アイコン、言語別含む）を変える | apiUpdateAccountProfile（読み取りは apiGetAccountProfile） |
| カスタムCSS・自分の広告コード・テーマを設定する | apiUpdateBlog（読み取りは apiGetBlogSettingsExtras） |
| 下書きを作る | apiCreateArticle（publish: false） |
| 記事を公開する | apiCreateArticle（publish: true）/ apiUpdateArticle（status: "published"） |
| 記事を予約投稿する（有料） | apiCreateArticle（scheduledAt）/ apiUpdateArticle（status: "scheduled" + scheduledAt） |
| 記事の全文（原稿）を取得する | apiGetArticle |
| 記事一覧を見る | apiListArticles |
| 記事を直す・有料設定を変える | apiUpdateArticle |
| 記事を消す・戻す | apiDeleteArticle（ゴミ箱）/ apiRestoreArticle（復元）。完全削除はダッシュボード |
| 記事の過去版を見る・戻す | apiListRevisions / apiGetRevision / apiRestoreRevision |
| 翻訳版（言語版）を作る | apiCreateArticle（lang + groupId / sourceArticleId / editionOfSlug） |
| 画像をアップロードする | apiUploadMedia（一覧 apiListMedia、名前・alt変更 apiUpdateMediaAlt、削除 apiDeleteMedia） |
| ファイルを記事に添付する | apiUploadAttachment（削除 apiDeleteAttachment） |
| コメントを承認・非公開・削除する | apiListComments / apiSetCommentStatus / apiDeleteComment |
| アンケートの結果を見る | apiGetPollResults |
| 使っているカテゴリ・タグ・シリーズを知る | apiListTaxonomy |
| 未対応コメント数・購読者数を知る | apiGetNotifications（件数のみ） |
| アクセス解析を見る | apiGetBlogAnalytics |
| プランと残り容量を確認する | apiGetMyPlan |
| パスのリダイレクトを設定する（有料） | apiListBlogRedirects / apiSaveBlogRedirect / apiDeleteBlogRedirect |
| 共同編集者を招待・解除する（有料） | apiInviteBlogMember / apiRevokeBlogMember（一覧 apiListBlogMembers / apiListBlogInvitations） |
| 独自ドメインを設定する（有料） | apiSetCustomDomain / apiRefreshCustomDomainStatus / apiRemoveCustomDomain |
| X投稿キューを処理する | apiListXPosts / apiCompleteXPost |

## 12. APIでできないこと（意図的な除外）

次はAPIキーでは**意図的に**提供していません。必要ならダッシュボードまたは運営コンソールを使ってください。

- 運営者専用の操作: ブログの検索表示フラグ（indexable）の切り替え、運営広告の表示設定、ユーザーのプラン管理（誰を有料にするか等）、サイト全体の設定、通報・お問い合わせの処理、その他プラットフォーム運営の機能。
- **購読者のメールアドレスのエクスポート**: プライバシー上の理由で不採用です。APIで分かるのは購読者「数」だけです（apiGetNotifications）。
- 記事の完全削除（パージ）: ダッシュボード側の操作です（UIの2段階確認が製品仕様のため。APIの削除はゴミ箱まで、復元は apiRestoreArticle で可能です）。
- APIキーの発行・再発行・失効、パスワードや2要素認証などのアカウントセキュリティ設定: 本人確認（ステップアップ）が必要なためダッシュボード側です。
- 有料プランの購入・解約（Stripe のチェックアウトとカスタマーポータル）: ダッシュボード側です。APIでは状態の確認（apiGetMyPlan）だけできます。
- ポータル優先表示スポット（ポータルトップへのPR表示枠・7日間500円の都度購入）の購入もダッシュボード側です。APIキーでは購入できません（表示は getPortalInfo の `spots` に PR フラグ付きで含まれます）。

## 13. エラー処理

- 失敗時は `{"error": "..."}` とHTTPステータス（400 入力エラー / 401 認証エラー / 403 権限エラー / 404 不存在 / 429 レート制限）が返ります。error の文面がそのまま原因を示します。
- APIキーが違う場合は 401「APIキーが正しくありません。」です。キーの再発行・失効はダッシュボード「AI連携」から行います。
- スコープ外のリソースは、存在しない場合と全く同じ 404 になります。IDを総当たりしても他人のリソースの有無は分かりません。
- レート制限にかかった場合は、少し待ってから再試行してください。同じ失敗を短時間に繰り返さないでください。

## 14. APIだけで運用する流れ（推奨手順）

1. apiListBlogs で投稿先を確認する（無ければ apiCreateBlog で作る）。
2. 画像がある場合は apiUploadMedia でアップロードし、`media:<mediaId>` を得る。
3. apiCreateArticle を `publish: false` で呼び、下書きを作る。
4. 必要なら apiUpdateArticle で有料設定・予約・限定公開などを追加する。翻訳版は §2.5 のフローで作る。
5. apiUpdateArticle（status: "published"）で公開する。添付は apiUploadAttachment で付ける。
6. 公開後は apiListComments でコメントをモデレーションし、apiGetBlogAnalytics と apiGetMyPlan で状態を確認する。
7. Xキューが入った場合は apiListXPosts で取得し、投稿後に apiCompleteXPost で報告する。

## 15. 公開データの再利用（CSVダウンロード・埋め込みウィジェット・llms.txt）

APIキーなしで使える、公開データの再利用窓口です。いずれも**引用・転載時は出典として該当ページ（記事URLまたはブログトップ）へのリンクを付けること**が利用条件です。

### 記事テーブルのCSVダウンロード

- `GET https://<ブログホスト>/article/<slug>.csv` — 公開記事の本文中の表（Markdownテーブル）をCSVで返します。表が複数ある記事は `?t=2` のように1始まりの番号で表を選べます（既定は1番目の表）。
- 対象は公開済み・公開範囲が「公開」の記事だけです。有料記事は無料部分の表だけが対象で、有料部分の表はエクスポートされません。
- DB型ブログ（公演DB・セトリDB等）の記事ページには、表ごとにCSVダウンロードリンクが表示されます。

### 今後の公演・放送予定ウィジェット（他サイト埋め込み用）

- 次のスクリプトタグを設置すると、そのブログの今後の公演・放送予定（最大5件・出典リンク付き）が表示されます。
  `<script src="https://blog.parumenn.com/widget/upcoming.js?blog=<ブログのslug>" async></script>`
- `?blog=` を省略すると、設置先ではなく配信ホスト側のブログが対象になるため、他サイトへの埋め込みでは必ず `?blog=` を指定してください。
- 表示には出典リンクが組み込まれています。出典表示を除去する形での利用はできません。

### llms.txt

- `https://blog.parumenn.com/llms.txt` に、プラットフォームの概要・代表ページ・引用条件を機械可読な形で公開しています。AIクローラ・LLM向けの案内はそちらを正としてください。
