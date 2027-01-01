import { Notice, PluginSettingTab, Setting, type App } from "obsidian";
import type GCalPlugin from "./main";
import { messageFor } from "./messages";
import { showSuccess } from "./notices";
import { isValidClientId, isValidRedirectUri } from "./validation";

/** data.json に保存する設定。Vault の同期で広がるため、秘密情報は入れない */
export interface GCalSettings {
    clientId: string;
    redirectUri: string;
    openOnStartup: boolean;
}

/** 認証コードを Obsidian へ渡すだけの公開ページ。自分で用意したページにも変えられる */
export const DEFAULT_REDIRECT_URI = "https://s-kyono.github.io/gcal-dashboard-auth/callback.html";

export const DEFAULT_SETTINGS: GCalSettings = {
    clientId: "",
    redirectUri: DEFAULT_REDIRECT_URI,
    openOnStartup: true,
};

export class GCalSettingTab extends PluginSettingTab {
    private changingSecret = false;

    constructor(
        app: App,
        private readonly plugin: GCalPlugin,
    ) {
        super(app, plugin);
    }

    display(): void {
        const { containerEl, plugin } = this;
        containerEl.empty();
        void plugin.auth.prepare();

        new Setting(containerEl)
            .setName("クライアントID")
            .setDesc("Google Cloudで作成した「ウェブ アプリケーション」のクライアントID")
            .addText((text) =>
                text
                    .setPlaceholder("xxxx.apps.googleusercontent.com")
                    .setValue(plugin.settings.clientId)
                    .onChange(async (value) => {
                        const clientId = value.trim();
                        text.inputEl.toggleClass("gcal-invalid", clientId !== "" && !isValidClientId(clientId));
                        plugin.settings.clientId = clientId;
                        await plugin.saveSettings();
                    }),
            );

        this.displayClientSecret();

        new Setting(containerEl)
            .setName("中継ページのURL")
            .setDesc("Google Cloudの「承認済みのリダイレクト URI」に、これと同じ文字列を登録してください。通常は変更不要です。")
            .addText((text) =>
                text
                    .setPlaceholder(DEFAULT_REDIRECT_URI)
                    .setValue(plugin.settings.redirectUri)
                    .onChange(async (value) => {
                        const redirectUri = value.trim();
                        text.inputEl.toggleClass("gcal-invalid", redirectUri !== "" && !isValidRedirectUri(redirectUri));
                        plugin.settings.redirectUri = redirectUri;
                        await plugin.saveSettings();
                    }),
            );

        new Setting(containerEl)
            .setName("起動時にカレンダーを開く")
            .setDesc("Obsidianを開いたとき、最初に今月のカレンダーを表示します。Googleに接続していないときは開きません。")
            .addToggle((toggle) =>
                toggle.setValue(plugin.settings.openOnStartup).onChange(async (value) => {
                    plugin.settings.openOnStartup = value;
                    await plugin.saveSettings();
                }),
            );

        if (plugin.auth.isConnected()) this.displayConnected();
        else this.displayDisconnected();
    }

    hide(): void {
        this.changingSecret = false;
        super.hide();
    }

    /** 保存済みなら空の入力欄を出さない。消えたように見え、入れ直しが必要だと誤解されるため */
    private displayClientSecret(): void {
        const { plugin } = this;
        const setting = new Setting(this.containerEl);
        if (plugin.hasClientSecret() && !this.changingSecret) {
            setting
                .setName("クライアントシークレット：保存済み")
                .setDesc("この端末に保存しています。再接続するときも、入力し直す必要はありません。")
                .addButton((button) =>
                    button.setButtonText("変更").onClick(() => {
                        this.changingSecret = true;
                        this.display();
                    }),
                );
            return;
        }
        setting
            .setName("クライアントシークレット")
            .setDesc("この端末だけに保存します。同期されないため、MacとiPhoneのそれぞれで最初に1回入力してください。")
            .addText((text) => {
                text.inputEl.type = "password";
                text.inputEl.autocomplete = "off";
                text.setPlaceholder(plugin.hasClientSecret() ? "新しいシークレットを入力" : "未入力").onChange((value) => {
                    if (value.trim()) plugin.setClientSecret(value.trim());
                });
            });
    }

    /** 予定を消し、表示中のノートを「未接続」の案内に切り替える */
    private refreshAfterDisconnect(): void {
        this.plugin.schedules.reset();
        this.plugin.schedules.refresh();
    }

    private displayDisconnected(): void {
        new Setting(this.containerEl)
            .setName("接続状態：未接続")
            .setDesc("ブラウザでGoogleにログインし、Obsidianに戻ると完了します。")
            .addButton((button) =>
                button
                    .setButtonText("Googleに接続")
                    .setCta()
                    // iOS のため、この処理に await を入れない
                    .onClick(() => this.plugin.signIn()),
            );
    }

    private displayConnected(): void {
        const { plugin } = this;
        if (!plugin.auth.canWrite() || !plugin.auth.canListCalendars()) {
            new Setting(this.containerEl)
                .setName("再接続が必要な機能があります")
                .setDesc("再接続すると、予定の追加・編集・削除と、カレンダーの色や祝日などの表示を許可できます。")
                .addButton((button) =>
                    button
                        .setButtonText("再接続")
                        .setCta()
                        // iOS のため、この処理に await を入れない
                        .onClick(() => plugin.signIn()),
                );
        }
        new Setting(this.containerEl)
            .setName("接続状態：接続済み")
            .setDesc("今日と明日の予定を取得できるか確認します。7日間使わないと、この端末の接続は自動で解除されます。")
            .addButton((button) =>
                button.setButtonText("接続テスト").onClick(async () => {
                    button.setDisabled(true);
                    await plugin.schedules.today.refresh();
                    const { days, error } = plugin.schedules.today.state;
                    if (error !== null) new Notice(messageFor(error));
                    else if (days) {
                        const [today, tomorrow] = days.map((day) => day.events.length);
                        showSuccess(`接続できています。今日の予定は${today ?? 0}件、明日の予定は${tomorrow ?? 0}件です。`);
                    }
                    button.setDisabled(false);
                    if (!plugin.auth.isConnected()) this.display();
                }),
            );

        new Setting(this.containerEl)
            .setName("この端末の接続を解除")
            .setDesc("この端末のログイン情報だけを消します。")
            .addButton((button) =>
                button.setButtonText("解除").onClick(() => {
                    plugin.auth.disconnect();
                    this.refreshAfterDisconnect();
                    this.display();
                }),
            );

        new Setting(this.containerEl)
            .setName("すべての端末の接続を解除")
            .setDesc("Google側の許可を取り消します。他の端末でも再接続が必要になります。")
            .addButton((button) =>
                button
                    .setButtonText("許可を取り消す")
                    // setDestructive は新しい版にしかないため、対応する最低版でも使える指定にする
                    .setClass("mod-warning")
                    .onClick(async () => {
                        try {
                            await plugin.auth.revoke();
                            this.refreshAfterDisconnect();
                        } catch (error) {
                            new Notice(messageFor(error));
                        }
                        this.display();
                    }),
            );
    }
}
