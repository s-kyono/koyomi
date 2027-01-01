# 変更履歴

このプラグインの変更点を、新しい版から順に記録します。

版の番号は「大きな変更.機能の追加.不具合の修正」の順です。

## 1.1.2

- 時刻の列が動いている途中で別の欄を開くと、画面の表示と違う時刻（0:00）で予定が保存されることがある問題を修正
- 幅の狭いスマホで、繰り返しの予定を削除する画面のボタンがはみ出す問題を修正
- 画面の自動検査を追加

**English**

- Fixed events that could be saved at 0:00 instead of the time shown, if you opened another field while the time wheel was still moving
- Fixed buttons that ran off narrow phone screens when deleting a repeating event
- Added automated checks of the interface

## 1.1.1

- Obsidianを開いたまま端末のタイムゾーンが変わったとき、表示する月や、予定の並ぶ日がずれることがある問題を修正
- Obsidianを開いたまま日付が変わったとき、「今日」の表示が前の日のまま残ることがある問題を修正
- 公開前の検査に、複数のタイムゾーンでのテストを追加し、[品質の基準](https://github.com/s-kyono/koyomi/blob/main/docs/quality.md)を明文化

**English**

- Fixed the shown month and event days that could be wrong if the device's time zone changed while Obsidian was open
- Fixed "Today" staying on the previous day when the date changed while Obsidian was open
- Added tests in several time zones to the release checks, and documented the quality standards

## 1.1.0

- 画面を英語に対応。Obsidianの言語が日本語なら日本語、それ以外なら英語で表示
- 英語のREADMEと設定手順を追加
- Obsidian 1.13以降の「設定の検索」に対応
- カレンダー上部のボタンの見た目の指定を、動作が重くなりにくい書き方に変更
- Obsidianを開いたまま端末のタイムゾーンが変わると、日付や時刻の表示がずれることがある問題を修正
- 配布ファイルに、このリポジトリから作ったことの証明を付ける仕組みを追加

**English**

- The interface is now available in English. Koyomi uses Japanese when Obsidian is set to Japanese, and English for all other languages
- Added an English README and setup guide
- Koyomi's settings now appear in settings search in Obsidian 1.13 and later
- Improved the toolbar styles for better performance
- Fixed dates and times that could be wrong if the device's time zone changed while Obsidian was open
- Release files now include an attestation that they were built from this repository

## 1.0.0

最初の公開版です。Googleカレンダーの予定を、Obsidianの好きなノートの好きな場所に置いて使えます。

自分で作った一つの画面から、いろいろなサービスに触れられるように。そんな思いで作りました。くわしくは[Koyomiの在り方](https://github.com/s-kyono/koyomi/blob/main/docs/philosophy.md)をご覧ください。

### できること

- **今日・明日の予定**：ノートに `gcal` ブロックを置いて表示
- **月のカレンダー**：専用の画面か、ノートの `gcal-month` ブロックで表示。カレンダーごとの色と祝日、スワイプでの月の移動に対応
- **予定の追加・編集・削除**：日時・終日、場所、メモ、色、通知、繰り返し、タイムゾーンを指定可能
- **自動更新**：ノートを開いたときと、アプリに戻ったときに更新
- **iPhone対応**：カレンダーを開いている間は、右下の「＋」で予定を追加

### 使う前に

- Obsidian 1.11.4以降と、自分で作るGoogle CloudのOAuthクライアントが必要です。[設定手順](https://github.com/s-kyono/koyomi/blob/main/docs/google-setup.md)を見てください。
- 実機での確認状況と、まだできないことは[README](https://github.com/s-kyono/koyomi#readme)に書いています。最初はテスト用の予定で試してください。
- 画面の表示は日本語だけです。

### 安全のために

- 予定はObsidianとGoogleの間で直接やり取りし、開発者には届きません。
- クライアントシークレットとログイン情報は、端末ごとにObsidianのSecretStorageへ保存します。
- 7日間使わないと、その端末の接続を自動で解除します。
