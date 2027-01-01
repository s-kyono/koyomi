import { getLanguage, MarkdownView, Notice, Plugin } from "obsidian";
import { moveCursorOutOfBlock } from "./block-cursor";
import { CalendarClient, dayRange, type CalendarEvent } from "./calendar";
import { CALENDAR_VIEW, CalendarView } from "./calendar-view";
import { EventDetailModal } from "./event-detail-modal";
import { draftFromEvent, moveStart, newDraft, newEventId } from "./event-draft";
import { EventModal } from "./event-modal";
import { draftLabel } from "./format";
import { AuthError, GoogleAuth, type CallbackParams } from "./google-auth";
import { isRecord } from "./http";
import { setLanguage, t } from "./i18n";
import { messageFor } from "./messages";
import { MobileAddButton } from "./mobile-add-button";
import { MonthCalendar, type CalendarActions } from "./month-calendar";
import { showSuccess } from "./notices";
import { obsidianHttp } from "./obsidian-http";
import { Schedules } from "./schedule-store";
import { ScheduleView } from "./schedule-view";
import { DEFAULT_SETTINGS, GCalSettingTab, type GCalSettings } from "./settings";

/** docs/callback.html の転送先と一致させる */
/** 公開済みの中継ページと、保存済みの接続情報を使い続けるため、改名前の名前のままにする */
const PROTOCOL_ACTION = "gcal-dashboard";
const CLIENT_SECRET_KEY = "gcal-dashboard-client-secret";
/** 日付が変わったかを確かめる間隔。通信は、変わったときだけ行う */
const DAY_CHECK_MS = 60_000;

export default class GCalPlugin extends Plugin {
    settings: GCalSettings = { ...DEFAULT_SETTINGS };
    auth!: GoogleAuth;
    schedules!: Schedules;
    private calendar!: CalendarClient;
    private settingTab!: GCalSettingTab;

    async onload(): Promise<void> {
        setLanguage(getLanguage());
        // 起動後にプラグインを有効化・更新したときは false になる
        const isStartup = !this.app.workspace.layoutReady;
        await this.loadSettings();

        const secrets = this.app.secretStorage;
        this.auth = new GoogleAuth(
            obsidianHttp,
            () => ({ ...this.settings, clientSecret: secrets.getSecret(CLIENT_SECRET_KEY) ?? "" }),
            {
                get: (key) => secrets.getSecret(key),
                set: (key, value) => secrets.setSecret(key, value),
            },
        );
        this.calendar = new CalendarClient(obsidianHttp, this.auth);
        this.schedules = new Schedules(async (days) => {
            const events = await this.calendar.listDays(days);
            this.auth.markUsed();
            return events;
        });
        this.expireIdleSession();
        void this.auth.prepare();

        this.settingTab = new GCalSettingTab(this.app, this);
        this.addSettingTab(this.settingTab);

        this.registerObsidianProtocolHandler(PROTOCOL_ACTION, (params) => {
            void this.finishSignIn({ code: params.code, state: params.state, error: params.error });
        });
        this.registerMarkdownCodeBlockProcessor("gcal", (_source, el, ctx) => {
            ctx.addChild(
                new ScheduleView(el, this.schedules.today, {
                    add: () => this.openEventModal(),
                    openCalendar: () => void this.openCalendar(),
                    open: (event) => this.openDetail(event),
                }),
            );
        });
        const calendarActions: CalendarActions = {
            add: (date) => this.openEventModal(date),
            open: (event) => this.openDetail(event),
        };
        this.registerView(CALENDAR_VIEW, (leaf) => new CalendarView(leaf, this.schedules, calendarActions));
        /** 月表示を埋め込んだノートのパス */
        const embedded = new Map<MonthCalendar, string>();
        this.registerMarkdownCodeBlockProcessor("gcal-month", (_source, el, ctx) => {
            el.addClass("gcal-embed");
            const calendar = new MonthCalendar(el, this.schedules, calendarActions);
            embedded.set(calendar, ctx.sourcePath);
            calendar.register(() => {
                embedded.delete(calendar);
                updateAddButton();
            });
            ctx.addChild(calendar);
            updateAddButton();
        });
        this.addRibbonIcon("calendar-days", t("カレンダーを開く", "Open calendar"), () => void this.openCalendar());
        this.addCommand({
            id: "open-calendar",
            name: t("カレンダーを開く", "Open calendar"),
            callback: () => void this.openCalendar(),
        });
        this.addCommand({
            id: "refresh",
            name: t("予定を更新", "Refresh events"),
            callback: () => this.schedules.refresh(),
        });
        this.addCommand({
            id: "add-event",
            name: t("予定を追加", "Add event"),
            callback: () => this.openEventModal(),
        });

        const addButton = new MobileAddButton(this.app);
        const updateAddButton = () => {
            const { workspace } = this.app;
            const path = workspace.getActiveViewOfType(MarkdownView)?.file?.path;
            const calendar =
                workspace.getActiveViewOfType(CalendarView) ?? [...embedded].find(([, source]) => source === path)?.[0];
            addButton.use(calendar ? () => calendar.startAdding() : null);
        };
        this.registerEvent(this.app.workspace.on("active-leaf-change", updateAddButton));
        // 同じタブの中で別のノートへ移ったとき
        this.registerEvent(this.app.workspace.on("file-open", updateAddButton));
        this.app.workspace.onLayoutReady(updateAddButton);

        // 前回のカーソル位置はノートを開いた直後に戻されるので、それを待ってから動かす
        const showBlocks = () =>
            window.setTimeout(() => {
                const view = this.app.workspace.getActiveViewOfType(MarkdownView);
                if (view) moveCursorOutOfBlock(view);
            });
        this.registerEvent(this.app.workspace.on("file-open", showBlocks));
        this.app.workspace.onLayoutReady(showBlocks);
        this.register(() => addButton.use(null));

        // iPhone は表示状態、Mac は他のアプリから戻ったときのフォーカスで復帰を検知する
        const mainDocument = activeDocument;
        this.registerDomEvent(mainDocument, "visibilitychange", () => {
            if (mainDocument.visibilityState === "visible") this.refreshOnResume();
        });
        this.registerDomEvent(window, "focus", () => this.refreshOnResume());
        this.registerDomEvent(window, "online", () => this.refreshOnResume());
        // 開いたまま日付やタイムゾーンが変わっても、前の日を「今日」として見せ続けない
        const startOfToday = () => dayRange(new Date()).start.getTime();
        let shownToday = startOfToday();
        this.registerInterval(
            window.setInterval(() => {
                if (shownToday === startOfToday() || mainDocument.visibilityState !== "visible") return;
                shownToday = startOfToday();
                this.refreshOnResume();
            }, DAY_CHECK_MS),
        );

        if (isStartup) {
            this.app.workspace.onLayoutReady(() => {
                if (this.settings.openOnStartup && this.auth.isConnected()) void this.openCalendar();
            });
        }
    }

    /** iOS でブラウザを開けるよう、タップから window.open まで同期で進める */
    signIn(): void {
        try {
            window.open(this.auth.startSignIn());
        } catch (error) {
            new Notice(messageFor(error));
        }
        void this.auth.prepare();
    }

    /** 予定を表示していなくても、起動時と復帰時に期限を確かめる */
    private expireIdleSession(): void {
        if (!this.auth.expireIfIdle()) return;
        new Notice(messageFor(new AuthError("idle_expired")));
        this.schedules.reset();
    }

    /** 予定を表示しているノートがなければ通信しない */
    private refreshOnResume(): void {
        this.expireIdleSession();
        this.schedules.refreshIfStale();
    }

    /** すでに開いていれば、その画面に移る */
    private async openCalendar(): Promise<void> {
        const { workspace } = this.app;
        let leaf = workspace.getLeavesOfType(CALENDAR_VIEW)[0];
        if (!leaf) {
            leaf = workspace.getLeaf("tab");
            await leaf.setViewState({ type: CALENDAR_VIEW, active: true });
        }
        await workspace.revealLeaf(leaf);
    }

    private openDetail(event: CalendarEvent): void {
        new EventDetailModal(this.app, event, {
            edit: () => this.openEditModal(event),
            remove: async () => {
                await this.change(() => this.calendar.deleteEvent(event));
                showSuccess(t("予定を削除しました。", "Event deleted."));
            },
            removeSeries: async () => {
                await this.change(() => this.calendar.deleteSeries(event));
                showSuccess(t("繰り返しの予定を、すべて削除しました。", "All repeating events deleted."));
            },
        }).open();
    }

    private openEventModal(date?: string): void {
        if (!this.checkCanWrite()) return;
        const draft = newDraft(new Date());
        const id = newEventId();
        new EventModal(this.app, {
            title: t("予定を追加", "Add event"),
            draft: date ? moveStart(draft, date, draft.startTime) : draft,
            calendar: this.calendar.primary,
            canRepeat: true,
            save: async (input) => {
                await this.change(() => this.calendar.createEvent(id, input));
                showSuccess(t(`${draftLabel(input)} に追加しました。`, `Event added: ${draftLabel(input)}`));
            },
        }).open();
    }

    private openEditModal(event: CalendarEvent): void {
        if (!this.checkCanWrite()) return;
        new EventModal(this.app, {
            title: t("予定を編集", "Edit event"),
            draft: draftFromEvent(event),
            calendar: event.calendar,
            canRepeat: false,
            ...(event.seriesId ? { note: t("繰り返しの予定のうち、この回だけを変更します。", "Only this event in the series will change.") } : {}),
            save: async (input) => {
                await this.change(() => this.calendar.updateEvent(event, input));
                showSuccess(t("予定を保存しました。", "Event saved."));
            },
        }).open();
    }

    /** 失敗しても反映済みや変更済みのことがあるため、必ず最新の予定を取り直す */
    private async change(action: () => Promise<void>): Promise<void> {
        try {
            await action();
        } finally {
            this.schedules.refreshAfterChange();
        }
    }

    /** 入力し終えてから失敗しないよう、許可がなければ先に案内する */
    private checkCanWrite(): boolean {
        if (this.auth.canWrite()) return true;
        new Notice(messageFor(new AuthError(this.auth.isConnected() ? "write_not_allowed" : "not_connected")));
        return false;
    }

    hasClientSecret(): boolean {
        return Boolean(this.app.secretStorage.getSecret(CLIENT_SECRET_KEY));
    }

    setClientSecret(value: string): void {
        this.app.secretStorage.setSecret(CLIENT_SECRET_KEY, value);
    }

    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
    }

    private async loadSettings(): Promise<void> {
        const data: unknown = await this.loadData();
        if (!isRecord(data)) return;
        if (typeof data.clientId === "string") this.settings.clientId = data.clientId;
        if (typeof data.redirectUri === "string" && data.redirectUri) this.settings.redirectUri = data.redirectUri;
        if (typeof data.openOnStartup === "boolean") this.settings.openOnStartup = data.openOnStartup;
    }

    private async finishSignIn(params: CallbackParams): Promise<void> {
        try {
            if (!(await this.auth.completeSignIn(params))) return;
            showSuccess(t("Googleに接続しました。", "Connected to Google."));
            this.schedules.reset();
            this.schedules.refresh();
        } catch (error) {
            new Notice(messageFor(error));
        }
        if (this.settingTab.containerEl.isShown()) this.settingTab.redraw();
    }
}
