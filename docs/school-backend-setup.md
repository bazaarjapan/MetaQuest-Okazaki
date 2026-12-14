# 学校向け共有ワールド：バックエンド構築手順（開発中）

## 1.8への更新（2026-10-17）

最新の利用手順は [SCHOOL_GUIDE.md](SCHOOL_GUIDE.md)。以下の1.7資料の個別教室・生徒Googleログインは旧方式です。共通ワールドは `SINGLE_CLASSROOM=true` を使い、先生は登録済みのGoogleアカウント、生徒は先生発行のIDと数字4桁のパスワードで入ります。`0002_single_classroom.sql` を追加適用してからWorkerを公開します。旧データは削除しません。固定IDの新共通ワールドを最初の先生ログインで作成します。先生4人＋生徒30人、各自10作品です。元ファイルの容量や作品の寸法、合計容量・合計三角形数に固定の上限はありません。大きなファイルは端末で読み込み、承認後に教室用データだけを保存します。Workerに送るデータは1点6MiB・2万三角形以内に保ちます。生徒枠削除・再割当て・旧作品自動移行はありません。

更新はPR・レビュー・CIを経由し、最終mainの成功を確認してCodexからローカル公開します。Actionsは公開しません。D1移行は加算のみ、旧Workerへのロールバックでは新しいテーブルを残します。教師の許可リストsecretをソースやログへ出さないでください。

2026-10-01 時点の構築資料です。1.7ではGoogleログイン・教室参加・共有STL・複数アバター・先生の保存復元を画面へ接続しています。指定プロジェクトの公開WebクライアントIDを設定し、先生の許可情報はCloudflare secretのみへ登録します。**構築・ローカル検証と、本番Google認証・30台実機の授業受入は別です。** 公開結果は [VALIDATION.md](../VALIDATION.md)、参加手順は [SCHOOL_GUIDE.md](SCHOOL_GUIDE.md) を確認してください。パスキーは [Issue #8](https://github.com/bazaarjapan/MetaQuest-Okazaki/issues/8) の別機能で、まだ実装していません。

## 1. データの保存先と権限

| 接続名 | 用途・設定するリソース |
| --- | --- |
| `DB` | 専用 D1 `okazaki-school-worlds`。ID `a6dae057-d386-42a8-b37e-1298ee4656e5`。ユーザー、ログインセッション、参加者、STL 情報、先生の保存スナップショットを格納 |
| `STL_BUCKET` | private R2 `okazaki-school-assets`。STL 原本を格納。公開バケットや誰でも読める URL にしない |
| `SCHOOL_ROOMS` | Durable Object `SchoolRoom`。教室ごとの接続、アバターの姿勢、編集順序、作業中のワールドを同期・永続化 |
| `ASSETS` | `cf build` の静的ファイル（`.cloudflare/output/v1/workers/default/assets/`）。岡崎駅周辺のPLATEAUモデルを配信し、配置判定でも同じ原本のSHA-256を検証 |

D1 と R2 の専用リソースは作成済みです。Worker への本番接続、最新 SQL 適用、本番での読み書き確認は、それぞれ別の検証が必要です。入口コードは `worker/index.mjs`、テーブル定義は `migrations/0001_school_worlds.sql` です。

先生だけが、自分のワールドを作成・保存・復元できます。生徒は参加コードで入室し、自分の STL だけを使って自分のオブジェクトを作成・変更・削除します。他の生徒の作品は閲覧できますが編集できません。先生にも生徒の所有者を偽装する編集権限はありません。先生の「保存」は教室全体のチェックポイントです。

旧方式の参加者枠は先生1人＋生徒30人です。STLの保存・表示については冒頭の現行手順を参照してください。現在のブラウザーは作品の配置位置を教室に送ります。地形の読込状況や他の作品との重なりにかかわらず、サーバーで座標を確認して保存します。

## 2. Google ログインの準備

1. Google Cloud の Google Auth Platform で OAuth クライアントを作成します。種類は **Web application** です。
2. Authorized JavaScript origins に **`https://metaquest001.gigach.net`** を登録します。パスや末尾の `/` は付けません。
3. アプリ名、サポート先、プライバシーポリシー等の同意画面を設定します。学校アカウントと個人 Gmail の両方を想定した利用範囲にし、学校側のログイン制限も確認します。
4. 発行された `...apps.googleusercontent.com` を `GOOGLE_CLIENT_ID` に設定します。

クライアント ID は公開識別子で、ブラウザから取得できる設計です。この実装は Google Identity Services の ID トークンをサーバーで検証する方式で、**OAuth クライアントシークレットは不要**です。Google Drive や Gmail のデータ取得権限は要求しません。GISはログインボタン操作時にだけ読み込み、CSPで公式GSIのscript/frame/style/connectを許可し、COOPはsame-origin-allow-popupsです。詳細は [Google 公式セットアップ](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) を参照してください。共有GCPプロジェクトの共通ブランド・Audienceを本アプリのために無断変更しません。現在の共通同意名「教職員異動検索」は画面で説明しています。

先生は、サーバー側の `TEACHER_GOOGLE_SUBS` または `TEACHER_GOOGLE_EMAILS` の許可リストで指定します。変更されにくい Google `sub` による指定を推奨します。メール指定は署名検証後の Gmail／Google Workspace の権威あるメールに限り使用されます。生徒のブラウザから送られた `role` や `ownerId` で先生にはなれません。

先生の個人情報はCloudflareのWorkerシークレットに登録し、コード、PR、公開資料には書きません。シークレット変更と本番公開の両方が依頼された場合は、[公開手順](../CONTRIBUTING.md#codexによる本番公開)で検証したビルドを使い、公開コマンドに `--secrets-file` を渡せます。例は `npm run deploy -- --secrets-file .cache/school-secrets.json` です。秘密ファイルはGit管理とビルド出力の外に置き、認証用の値をGitHub Secretsやログへコピーしません。[Cloudflare公式の公開手順](https://developers.cloudflare.com/cf/projects/)

生徒の4桁パスワードを発行・照合する Worker には、暗号学的乱数32バイトをパディングなしのbase64urlにした43文字の秘密値を `STUDENT_PIN_PEPPER` として登録します。初回デプロイでコードと同時に設定し、次回以降も同じ値を使います。管理者は一括再発行に備えて、この値をアクセス制限付きの秘密保管場所に保存してください。キーを変更すると発行済みの4桁パスワードすべてに再発行が必要になります。一括切り替えと照合の手順は[生徒ログイン情報の一括再発行](STUDENT_LOGIN_ROTATION.md)を参照してください。

## 3. Worker 接続と SQL の適用

`cloudflare.config.ts` に `worker.entrypoint`（`worker/index.mjs`）、`APP_ORIGIN`（`https://metaquest001.gigach.net`）、上表の接続先と公開GoogleクライアントIDを設定します。`/api/*` はWorker優先で、存在しない静的ページは404です。`SchoolRoom` はSQLiteを使うDurable Objectとして `worker.exports` に宣言し、Workerとローカル試験で使う `env.SCHOOL_ROOMS` を維持します。旧形式のDO移行履歴は加えません。

`npm run check:worker` は検証のみで、公開やリソース作成、D1の変更は行いません。教室の設定が不足すると学校APIは `school_not_configured` を返します。試験アカウントでの操作は[隔離したローカル試験](../README.md#17のローカル共同教室ブラウザー検証)を利用します。

**D1は `--local` を省くとリモートが対象になります。** `cf` はデータベースIDを引数に取り、SQLファイルの場所は `--dir` で指定します。次はリポジトリのルートでローカルDBだけを初期化する手順です。

```powershell
$db = node --input-type=module -e "import c from './cloudflare.config.ts'; console.log(c.worker.env.DB.id)"
npx cf d1 migrations list $db --dir ./migrations --local
npx cf d1 migrations apply $db --dir ./migrations --local
npx cf d1 migrations list $db --dir ./migrations --local
```

本番D1の変更を依頼された場合のみ、`npx cf auth whoami` と `npx cf d1 get $db` でアカウントと対象を照合し、`npx cf d1 migrations list $db --dir ./migrations` で未適用分を確認します。バックアップと変更内容を確認してから `npx cf d1 migrations apply $db --dir ./migrations` を実行し、再度一覧を確認します。適用済みSQLの書き換えやリソースの再作成は避けます。[D1の公式移行手順](https://developers.cloudflare.com/d1/reference/migrations/)

## 4. API の流れ

| API | 役割 |
| --- | --- |
| `GET /api/config` | 接続設定の有無、公開クライアント ID、上限を返す。`configured:false` は授業利用の準備未完了 |
| `GET /api/session` → `POST /api/auth/google` | nonce／CSRF を取得し、Google credential を交換。署名・発行元・対象クライアント・有効期限・nonce を検証して HttpOnly セッションを発行 |
| `POST /api/auth/logout`、`PATCH /api/avatar` | 当該ブラウザのログアウト、本人のアバター名・色の変更 |
| `GET/POST /api/worlds`、`POST /api/worlds/join` | 参加ワールド一覧、先生の作成、配布コードによる参加 |
| `GET /api/worlds/{worldId}/state`、`GET …/socket` | 現在のワールド取得、WebSocket 同期。socket は同一 Origin の接続のみ |
| `POST/GET …/assets`、`GET …/assets/{assetId}` | STL 原本の登録・一覧・private 取得。登録時と配置時に厳密検証 |
| `POST …/save`、`POST …/restore` | 先生だけのスナップショット保存・復元。復元には `snapshotId` と最新 `revision` が必要 |

`…` は `/api/worlds/{worldId}` です。認証後の書込みにはセッションの `X-CSRF-Token` が必要です。WebSocket は pose と本人の `object.create`／`object.update`／`object.delete` を扱い、revision 競合、重複依頼、所有者違反、速度超過をサーバーで拒否します。Google の同じ `sub` で再ログインすると同じユーザー・アバター・STL 所有権に戻ります。

## 5. 検証と完成の判断

```powershell
npm ci
npm test
npm run test:school-runtime
npm run check:assets
npm run build
npm run check:production
npm run check:worker
```

単体は全255件、うち学校基盤17・設定3・認証制限15・復元失敗回復10件です。実際に生成した RSA 鍵で JWT 署名を検証しますが、**実 Google アカウントでログインした証明ではありません**。runtimeはローカル workerd、D1／R2 と31本の TCP WebSocket を用いる別の10統合検証です。ローカルの試験用セッションを使い、本番の認証、Cloudflare 本番、Quest での性能を代替しません。最終結果は当該コミットの実行ログと PR に記録します。

不正な鍵IDでもGoogleへの鍵取得は初回/失敗を含め60秒のクールダウンと並列取得共有で制限し、事前ログインごとの毎分8試行をD1で原子的に制限します。復元ではDOを正本とした永続recovery journalを使い、D1/DO間の失敗・再起動を補償/前進回復します。回復未完了は503で明示し後続操作を止めます。通知中に1接続が失敗しても、残りの接続へ継続します。これらも本番の障害・負荷をすべて保証する試験ではありません。

完成には、少なくとも次の確認が残っています。

- Google 公開クライアント ID と先生の許可情報の設定。
- ログイン UI、共有ワールド、STL 操作画面、複数アバターの接続とブラウザ検証。
- 本番 Cloudflare 上で認証、private STL、先生の保存・復元、教室隔離を通しで確認。
- 学校ネットワークで先生＋生徒30人の参加、再接続、端末のフレームレート／Quest 実機操作を確認。
- パスキーは別 Issue として実装・検証。Google ログインが動いてもパスキー完成にはならない。

公開は既定の **Issue → PR → レビュー → CI → squash merge** の後、Codex が検証済み main をローカルから公開します。GitHub Actions は検証だけで、自動公開しません。コミット SHA、PR、最終 CI、本番バージョン、公開後の検証結果が揃うまで、本番完成と報告しません。
