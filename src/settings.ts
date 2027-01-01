import { Notice, PluginSettingTab, requireApiVersion, Setting, type App } from "obsidian";
import { t } from "./i18n";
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

/** 設定の 1 行。Obsidian 1.13 以降では、この名前と説明が設定の検索に出る */
interface Row {
    name: string;
    desc: string;
    visible?: () => boolean;
    render: (setting: Setting) => void;
}

export class GCalSettingTab extends PluginSettingTab {
    private changingSecret = false;

    constructor(
        app: App,
        private readonly plugin: GCalPlugin,
    ) {
        super(app, plugin);
    }

    /** Obsidian 1.13 以降は、この定義から画面を作る */
    getSettingDefinitions(): Row[] {
        return [...this.clientRows(), ...this.connectionRows()].map((row) => ({
            ...row,
            // 値を返すと、Obsidian が片付け用の関数として呼んでしまう
            render: (setting) => {
                row.render(setting);
            },
        }));
    }

    /** Obsidian 1.13 より前の版で使われる */
    display(): void {
        this.containerEl.empty();
        for (const { name, desc, visible, render } of this.getSettingDefinitions()) {
            if (visible && !visible()) continue;
            render(new Setting(this.containerEl).setName(name).setDesc(desc));
        }
    }

    hide(): void {
        this.changingSecret = false;
        super.hide();
    }

    /** 接続状態などが変わったときに、画面を作り直す */
    redraw(): void {
        if (requireApiVersion("1.13.0")) this.update();
        else this.display();
    }

    private clientRows(): Row[] {
        const { plugin } = this;
        const showsSavedSecret = () => plugin.hasClientSecret() && !this.changingSecret;
        return [
            {
                name: t("クライアントID", "Client ID"),
                desc: t("Google Cloudで作成した「ウェブ アプリケーション」のクライアントID", "The client ID of the web application you created in Google Cloud."),
                render: (setting) =>
                    setting.addText((text) =>
                        text
                            .setPlaceholder("xxxx.apps.googleusercontent.com")
                            .setValue(plugin.settings.clientId)
                            .onChange(async (value) => {
                                const clientId = value.trim();
                                text.inputEl.toggleClass("gcal-invalid", clientId !== "" && !isValidClientId(clientId));
                                plugin.settings.clientId = clientId;
                                await plugin.saveSettings();
                            }),
                    ),
            },
            // 保存済みなら空の入力欄を出さない。消えたように見え、入れ直しが必要だと誤解されるため
            {
                name: t("クライアントシークレット：保存済み", "Client secret: saved"),
                desc: t("この端末に保存しています。再接続するときも、入力し直す必要はありません。", "Saved on this device. You don't need to enter it again when you reconnect."),
                visible: showsSavedSecret,
                render: (setting) =>
                    setting.addButton((button) =>
                        button.setButtonText(t("変更", "Change")).onClick(() => {
                            this.changingSecret = true;
                            this.redraw();
                        }),
                    ),
            },
            {
                name: t("クライアントシークレット", "Client secret"),
                desc: t("この端末だけに保存します。同期されないため、MacとiPhoneのそれぞれで最初に1回入力してください。", "Saved only on this device. It doesn't sync, so enter it once on each device."),
                visible: () => !showsSavedSecret(),
                render: (setting) =>
                    setting.addText((text) => {
                        text.inputEl.type = "password";
                        text.inputEl.autocomplete = "off";
                        const placeholder = plugin.hasClientSecret() ? t("新しいシークレットを入力", "Enter a new secret") : t("未入力", "Not entered");
                        text.setPlaceholder(placeholder).onChange((value) => {
                            if (value.trim()) plugin.setClientSecret(value.trim());
                        });
                    }),
            },
            {
                name: t("中継ページのURL", "Redirect page URL"),
                desc: t("Google Cloudの「承認済みのリダイレクト URI」に、これと同じ文字列を登録してください。通常は変更不要です。", "Add this exact URL to the authorized redirect URIs in Google Cloud. You usually don't need to change it."),
                render: (setting) =>
                    setting.addText((text) =>
                        text
                            .setPlaceholder(DEFAULT_REDIRECT_URI)
                            .setValue(plugin.settings.redirectUri)
                            .onChange(async (value) => {
                                const redirectUri = value.trim();
                                text.inputEl.toggleClass("gcal-invalid", redirectUri !== "" && !isValidRedirectUri(redirectUri));
                                plugin.settings.redirectUri = redirectUri;
                                await plugin.saveSettings();
                            }),
                    ),
            },
            {
                name: t("起動時にカレンダーを開く", "Open calendar on startup"),
                desc: t("Obsidianを開いたとき、最初に今月のカレンダーを表示します。Googleに接続していないときは開きません。", "Show this month's calendar when Obsidian opens. It doesn't open if you're not connected to Google."),
                render: (setting) =>
                    setting.addToggle((toggle) =>
                        toggle.setValue(plugin.settings.openOnStartup).onChange(async (value) => {
                            plugin.settings.openOnStartup = value;
                            await plugin.saveSettings();
                        }),
                    ),
            },
        ];
    }

    private connectionRows(): Row[] {
        const { auth } = this.plugin;
        const isConnected = () => auth.isConnected();
        return [
            {
                name: t("接続状態：未接続", "Status: not connected"),
                desc: t("ブラウザでGoogleにログインし、Obsidianに戻ると完了します。", "Sign in to Google in your browser, then return to Obsidian."),
                visible: () => !isConnected(),
                render: (setting) => this.addSignInButton(setting, t("Googleに接続", "Connect to Google")),
            },
            {
                name: t("再接続が必要な機能があります", "Some features need you to reconnect"),
                desc: t("再接続すると、予定の追加・編集・削除と、カレンダーの色や祝日などの表示を許可できます。", "Reconnect to allow adding, editing, and deleting events, and showing calendar colors and holidays."),
                visible: () => isConnected() && !(auth.canWrite() && auth.canListCalendars()),
                render: (setting) => this.addSignInButton(setting, t("再接続", "Reconnect")),
            },
            {
                name: t("接続状態：接続済み", "Status: connected"),
                desc: t("今日と明日の予定を取得できるか確認します。7日間使わないと、この端末の接続は自動で解除されます。", "Check that today's and tomorrow's events can be loaded. This device is disconnected automatically after seven days without use."),
                visible: isConnected,
                render: (setting) =>
                    setting.addButton((button) =>
                        button.setButtonText(t("接続テスト", "Test connection")).onClick(async () => {
                            button.setDisabled(true);
                            await this.testConnection();
                            button.setDisabled(false);
                            if (!isConnected()) this.redraw();
                        }),
                    ),
            },
            {
                name: t("この端末の接続を解除", "Disconnect this device"),
                desc: t("この端末のログイン情報だけを消します。", "Removes the sign-in information from this device only."),
                visible: isConnected,
                render: (setting) =>
                    setting.addButton((button) =>
                        button.setButtonText(t("解除", "Disconnect")).onClick(() => {
                            auth.disconnect();
                            this.refreshAfterDisconnect();
                            this.redraw();
                        }),
                    ),
            },
            {
                name: t("すべての端末の接続を解除", "Disconnect all devices"),
                desc: t("Google側の許可を取り消します。他の端末でも再接続が必要になります。", "Revokes access in Google. You'll need to reconnect on your other devices too."),
                visible: isConnected,
                render: (setting) =>
                    setting.addButton((button) =>
                        button
                            .setButtonText(t("許可を取り消す", "Revoke access"))
                            // setDestructive は新しい版にしかないため、対応する最低版でも使える指定にする
                            .setClass("mod-warning")
                            .onClick(async () => {
                                try {
                                    await auth.revoke();
                                    this.refreshAfterDisconnect();
                                } catch (error) {
                                    new Notice(messageFor(error));
                                }
                                this.redraw();
                            }),
                    ),
            },
        ];
    }

    private addSignInButton(setting: Setting, label: string): void {
        void this.plugin.auth.prepare();
        setting.addButton((button) =>
            button
                .setButtonText(label)
                .setCta()
                // iOS のため、この処理に await を入れない
                .onClick(() => this.plugin.signIn()),
        );
    }

    private async testConnection(): Promise<void> {
        const store = this.plugin.schedules.today;
        await store.refresh();
        const { days, error } = store.state;
        if (error !== null) {
            new Notice(messageFor(error));
            return;
        }
        if (!days) return;
        const [today, tomorrow] = days.map((day) => day.events.length);
        showSuccess(t(`接続できています。今日の予定は${today ?? 0}件、明日の予定は${tomorrow ?? 0}件です。`, `Connected. Events today: ${today ?? 0}, tomorrow: ${tomorrow ?? 0}.`));
    }

    /** 予定を消し、表示中のノートを「未接続」の案内に切り替える */
    private refreshAfterDisconnect(): void {
        this.plugin.schedules.reset();
        this.plugin.schedules.refresh();
    }
}
