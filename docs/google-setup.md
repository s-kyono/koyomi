# Googleの設定手順

[English](google-setup.en.md) | **日本語**

Google Cloudの設定は最初の1回だけです。作ったクライアントは、MacとiPhoneの両方で使います。画面の名前は、Googleの変更で少し違うことがあります。

## 1. プラグインを入れる

Obsidianの **設定 → コミュニティプラグイン → 閲覧** で「Koyomi for Google Calendar」を検索し、インストールして有効にします。

手動で入れる場合は、次の手順です。

1. [リリースページ](https://github.com/s-kyono/koyomi/releases/latest)から `main.js`・`manifest.json`・`styles.css` をダウンロードする
2. Vaultの `.obsidian/plugins/koyomi/` フォルダを作り、3つのファイルを入れる
3. Obsidianを再起動し、**設定 → コミュニティプラグイン** で有効にする

iPhoneでは `.obsidian` フォルダを直接操作しにくいため、VaultをiCloud Driveなどで同期し、Mac側でファイルを入れるのが簡単です。

## 2. Google Cloudでクライアントを作る

### 自分だけで使う場合（Personal mode）

カレンダーを使うGoogleアカウントで <https://console.cloud.google.com/auth/overview/personal> を開き、新しいプロジェクトを作ります。

Personal modeは審査や未確認アプリの警告がなく、テスト用アプリの7日間の期限も対象外です（[Googleのヘルプ](https://support.google.com/cloud/answer/15549945?hl=en)）。画面が表示されない場合は、次の方法を使います。

### Personal modeを使えない場合

**Google Auth Platform** で対象ユーザーを選びます。

- Google Workspace：**内部**
- 個人のGmail：**外部**。「テスト中」のままだと7日ごとに再接続が必要になるため、継続して使うときは「本番環境」に切り替えます。未確認アプリの警告が表示されます。

### 共通の設定

1. クライアントの種類は **ウェブ アプリケーション** にする
2. **承認済みのリダイレクト URI** に、次のURLをそのまま登録する

   ```text
   https://s-kyono.github.io/gcal-dashboard-auth/callback.html
   ```

3. **クライアントID** と **クライアントシークレット** を控える
4. **APIとサービス → ライブラリ** で **Google Calendar API** を有効にする

クライアントシークレットは、チャットやGitに貼り付けないでください。

## 3. 接続する（端末ごと）

1. **設定 → Koyomi for Google Calendar** に、クライアントIDとクライアントシークレットを入力する（中継ページのURLは入力済み）
2. **Googleに接続** を押し、ブラウザで許可する
3. Obsidianに戻り、「Googleに接続しました」と表示されることを確認する

クライアントシークレットは同期されないため、iPhoneでも入力が必要です。

## 中継ページを自分で用意する場合

通常は不要です。初期設定の中継ページは、認証コードをObsidianへ渡すだけで、保存や送信はしません。自分で管理したいときは、`docs/callback.html` をHTTPSで開ける場所に置き、そのURLをGoogle Cloudとプラグインの設定の両方に登録してください。

## うまくいかないとき

| 表示 | 確認すること |
|:--|:--|
| `redirect_uri_mismatch` | 登録したURLとプラグインのURLが完全に一致しているか |
| 7日ほどで接続が切れる | 対象ユーザーが「外部・テスト中」のままになっていないか |
| Calendar APIが有効か確認 | 手順2の4を行ったか。有効化の直後は数分待つ |
| 別のVaultが開く | 他のVaultを閉じ、接続したいVaultだけを開いて試す |
