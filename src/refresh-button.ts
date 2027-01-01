import { setIcon } from "obsidian";
import { t } from "./i18n";
import { addIconButton } from "./schedule-parts";
import type { ScheduleStore } from "./schedule-store";

/** 通信がすぐ終わっても、押したことが分かるように回す時間。styles.css の 1 回転と一致させる */
const MIN_SPIN_MS = 700;
const DONE_MS = 1500;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** 押すと更新し、更新中は回り、成功すると✓を出すボタン。失敗の内容は、画面側のエラー表示に任せる */
export class RefreshButton {
    private readonly el: HTMLButtonElement;
    private pressed = false;
    private loading = false;

    constructor(
        parent: HTMLElement,
        private readonly getStore: () => ScheduleStore,
    ) {
        this.el = addIconButton(parent, t("予定を更新", "Refresh events"), "refresh-cw", () => void this.press());
    }

    /** 自動更新のときも回す */
    setLoading(loading: boolean): void {
        this.loading = loading;
        this.draw();
    }

    private draw(): void {
        const busy = this.pressed || this.loading;
        this.el.disabled = busy;
        this.el.toggleClass("is-spinning", busy);
    }

    private async press(): Promise<void> {
        const store = this.getStore();
        this.showDone(false);
        this.pressed = true;
        this.draw();
        await Promise.all([store.refresh(), wait(MIN_SPIN_MS)]);
        this.pressed = false;
        this.draw();
        const { days, error } = store.state;
        if (!days || error !== null) return;
        this.showDone(true);
        await wait(DONE_MS);
        // 表示中にもう一度押されていたら、次の結果に任せる
        if (!this.pressed) this.showDone(false);
    }

    private showDone(done: boolean): void {
        this.el.toggleClass("is-done", done);
        this.el.setAttribute("aria-label", done ? t("更新しました", "Refreshed") : t("予定を更新", "Refresh events"));
        setIcon(this.el, done ? "check" : "refresh-cw");
    }
}
