# Koyomi for Google Calendar

> **自分で作った一つの画面から、いろいろなサービスに触れられるように。**

Googleカレンダーの予定を、Obsidianの好きなノートの好きな場所に置いて、見る・追加する・編集する・削除するためのプラグインです。

**English:** Show and edit your Google Calendar events inside your Obsidian notes, on desktop and mobile. The interface and documentation are in Japanese. You need a Google account and your own Google Cloud OAuth client (setup takes several steps). The plugin talks only to Google; your events are not sent to the developer or saved to your vault.

## なぜ作ったか

Obsidianは、画面もノートの構成も自分の好きなように作れます。そのObsidianを入口にしてほかのサービスとつながれば、自分に合わせて作った一つの画面から、さまざまな機能に触れられます。Koyomiは、その最初の一つとして、毎日使うカレンダーから始めました。

目指すのは、Googleカレンダーの置き換えではなく、Obsidianとつなぐことです。予定の正本はGoogleカレンダーに置いたまま、好きなノートの好きな場所で使えます。

思いの全文は[Koyomiの在り方](docs/philosophy.md)に書いています。

## 今できること（1.0.0）

| 機能 | 内容 | 実機での確認 |
|:--|:--|:--|
| 今日・明日の予定 | ノートに `gcal` ブロックを置いて表示 | iPhone |
| 月のカレンダー | 専用の画面か、ノートの `gcal-month` ブロックで表示。色と祝日、スワイプでの月の移動に対応 | iPhone |
| 予定の追加 | タイトル、日時・終日、場所、メモ、色 | iPhone |
| 自動更新 | ノートを開いたときと、アプリに戻ったとき | iPhone |
| 予定の編集・削除 | 時間などの変更と、予定の削除 | iPhone |
| 通知 | Obsidianで指定し、Googleカレンダーから届く | iPhone |
| 繰り返しの予定 | 毎日・毎週などの登録、その回だけの変更、その回だけ・すべての回の削除 | 未確認 |
| タイムゾーン | 予定を追加するときに指定 | 未確認 |

見た目はObsidianのテーマに合わせて変わります。細かい色や大きさは、ObsidianのCSSスニペットで変えられます。

「未確認」は、自動テストには通っていますが、実際のGoogleカレンダーではまだ確かめていない機能です。最初はテスト用の予定で試してください。WindowsとAndroidでも確認していません。

## まだできないこと

- Google以外のカレンダーとの連携
- 表示する日数や項目を、設定画面で選ぶこと
- 予定をノートに保存すること、検索やDataviewで集計すること
- 参加者の招待、ビデオ会議、Google ToDoの操作（Googleカレンダーで行ってください）
- 日本語以外での表示

今後も改良を続けます。版ごとの変更点は[変更履歴](CHANGELOG.md)に書いています。不具合や要望は[Issues](https://github.com/s-kyono/koyomi/issues)で受け付けます。シークレットや予定の内容は書き込まないでください。

## 使い方

> 最初の設定は少し大変です。Google Cloudで、自分専用のOAuthクライアントを作る必要があります。作るのは1回だけで、2台目からはクライアントシークレットの入力と接続だけで使えます。

1. [Googleの設定手順](docs/google-setup.md)に沿って接続する
2. ノートに次のコードブロックを書く

````markdown
```gcal
```
````

月のカレンダーをノートに埋め込むときは、次のように書きます。

````markdown
```gcal-month
```
````

ノートを開いたときは、ブロックの文字ではなく予定が出るように、カーソルをブロックの外へ移します。ブロックを書き換えるときは、矢印キーでカーソルをブロックに入れるか、ソースモードに切り替えてください。

## カレンダー画面

左のリボンのカレンダーのアイコンか、`gcal` 表示の右上のボタン、コマンド「カレンダーを開く」で開きます。Obsidianの起動時にも自動で開きます（設定の「起動時にカレンダーを開く」でオフにできます）。

- 1か月分を表示します。月をまたぐ週は、前後の月の日も含めて日曜から土曜まで出します。
- 「‹」「›」か、左右のスワイプで前後の月へ移ります。年月を押すと、年と月を選んで移れます。
- 日付を押すと、カレンダーの下に、その日の予定の一覧と追加ボタンが出ます。予定を押すと、詳細が開きます。
- カレンダー画面の上では、スワイプでコマンドパレットやサイドバーを開くObsidianの動きを止めています。サイドバーは上のボタンで開けます。
- iPhoneでは、カレンダー画面か、`gcal-month` を埋め込んだノートを開いている間、右下の「＋」で予定を追加できます。他の画面では、Obsidian本来の動き（新規ノートなど）に戻ります。
- Googleカレンダーの画面で表示しているカレンダー（祝日など）を、それぞれの色で表示します。予定ごとに選んだ色があれば、そちらを優先します。

## 予定の更新

- ノートを開いたときと、アプリに戻ったときに自動で更新します。前回の更新から1分以内なら通信しません。
- 右上のボタンか、コマンド「予定を更新」ですぐに更新できます。
- 更新中はボタンが回り、終わると✓が出ます。
- 更新に失敗したときは、同じ日に取得した予定を残して表示します。

## 予定の追加・編集・削除

予定の右上の「＋」か、カレンダー画面で選んだ日の「＋」、コマンド「予定を追加」から登録します。タイトル、日時（または終日）、タイムゾーン、繰り返し、場所、メモ、通知、色を指定できます。

予定を押すと詳細が開き、そこから編集・削除できます。

- 繰り返しは、毎日・毎週・平日・毎月・毎年から選べます。新しく追加するときだけ指定でき、終わりの日は指定できません。
- 登録済みの繰り返しの予定は、その回だけを変更します。削除は、その回だけか、すべての回かを選べます。
- 通知は5件まで指定できます。通知を出すのはGoogleカレンダーで、Obsidianからは出ません。
- 太字やリンクを含むメモは、ここでは編集できません。
- 表示したあとに他の端末で変更された予定は、上書きも削除もしません。
- 参加者のいる予定、誕生日などの特別な予定、編集権限のないカレンダーの予定は、Googleカレンダーで変更してください。

以前の版で接続した端末では、設定の「再接続」が端末ごとに1回必要です。再接続するまでも、メインのカレンダーは表示できます。

## 接続の期限

最後に予定を取得してから7日を超えると、その端末のログイン情報を消します。使っている間は自動で延びるため、再ログインは要りません。消すのは次にObsidianを開いたときです。

端末の紛失や盗難のときは、設定の「すべての端末の接続を解除」か、[Googleアカウントの管理画面](https://myaccount.google.com/connections)で許可を取り消してください。

## 通信と保存

- 通信先はGoogle（`accounts.google.com`、`oauth2.googleapis.com`、`www.googleapis.com`）だけです。ログイン時は、ブラウザで中継ページ（初期設定は `s-kyono.github.io` のGitHub Pages）も開きます。Googleから受け取った認証コードをObsidianへ渡すだけのページで、[中身](docs/callback.html)は公開しています。
- 利用状況の収集や広告はありません。開発者に予定やログイン情報は届きません。
- クライアントシークレットとログイン情報は、Obsidianの `SecretStorage` に保存します。`data.json` には書きません。
- クライアントIDと中継ページのURLは `data.json` に保存します。
- 予定の内容はメモリだけに置き、ファイルには保存しません。

## Obsidianの非公開の部品

iPhoneの右下の「＋」の差し替えには、Obsidianの公開されていない部品を使っています。Obsidianの更新で使えなくなった場合は、本来の「＋」の動きに戻ります。

## ライセンス

[MIT](LICENSE)

Google Calendar™はGoogle LLCの商標です。このプラグインは、GoogleおよびObsidianの公式製品ではありません。

## 使っている技術

| 分野 | 技術 |
|:--|:--|
| 言語 | TypeScript |
| 画面 | Obsidian API、CSS（UIフレームワークは不使用） |
| 予定の連携 | Google Calendar API（REST） |
| ログイン | OAuth 2.0＋PKCE |
| 中継ページ | HTML、JavaScript（GitHub Pages） |
| 秘密情報の保存 | ObsidianのSecretStorage |
| パッケージ管理 | pnpm |
| ビルド | esbuild |
| テスト | Vitest |
| コードの検査 | ESLint、eslint-plugin-obsidianmd |

配布する `main.js` に、外部のライブラリは入っていません。自前のサーバーやデータベースも使いません。

## 開発

```bash
pnpm install
pnpm dev     # 変更を監視してビルド
pnpm check   # lint・テスト・型検査・本番ビルド
```

Obsidian 1.11.4以降が必要です。

| 場所 | 役割 |
|:--|:--|
| `src/google-auth.ts` | ログイン、トークンの更新と失効 |
| `src/calendar.ts` | 予定の取得・登録・変更・削除と日付の判定 |
| `src/event-draft.ts` | 入力内容の確認と、Googleへ送る形への変換 |
| `src/event-modal.ts` | 予定を追加・編集する画面 |
| `src/mobile-add-button.ts` | iPhoneの右下の「＋」の差し替え（Obsidianの非公開の部品を使う） |
| `src/block-cursor.ts` | ノートを開いたとき、カーソルをブロックの外へ移す |
| `src/refresh-button.ts` | 更新中と完了を示す更新ボタン |
| `src/pickers.ts` | 日付のカレンダーと、回して選ぶ時刻 |
| `src/time-zone.ts`、`src/time-zone-modal.ts` | タイムゾーンの計算と選択 |
| `src/recurrence.ts`、`src/reminders.ts` | 繰り返しと通知の選択肢 |
| `src/schedule-store.ts` | 今日・明日と月ごとの予定の保持、自動更新の間隔 |
| `src/month-calendar.ts` | 月表示。カレンダー画面と `gcal-month` ブロックで共通 |
| `src/calendar-view.ts` | カレンダー画面 |
| `src/event-detail-modal.ts` | 予定の詳細 |
| `src/month.ts` | 月の日付と、予定の帯の並べ方 |
| `src/colors.ts` | 予定の色と文字色 |
| `src/schedule-view.ts` | `gcal` コードブロックの表示 |
| `docs/callback.html` | Googleから `obsidian://` へ戻す中継ページ |
