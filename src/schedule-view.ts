import { MarkdownRenderChild } from "obsidian";
import type { CalendarEvent } from "./calendar";
import { formatDate } from "./format";
import { t } from "./i18n";
import { RefreshButton } from "./refresh-button";
import { addIconButton, renderError, renderEvents, statusText } from "./schedule-parts";
import type { DaySchedule, ScheduleStore } from "./schedule-store";

interface ScheduleActions {
    add: () => void;
    openCalendar: () => void;
    open: (event: CalendarEvent) => void;
}

/** ```gcal コードブロックの表示 */
export class ScheduleView extends MarkdownRenderChild {
    constructor(
        containerEl: HTMLElement,
        private readonly store: ScheduleStore,
        private readonly actions: ScheduleActions,
    ) {
        super(containerEl);
    }

    onload(): void {
        this.containerEl.empty();
        const root = this.containerEl.createDiv({ cls: "gcal" });
        // 更新中の動きが途切れないよう、見出しは作り直さない
        const header = root.createDiv({ cls: "gcal-header" });
        const statusEl = header.createSpan({ cls: "gcal-status" });
        const buttons = header.createDiv({ cls: "gcal-buttons" });
        const others = [
            addIconButton(buttons, t("予定を追加", "Add event"), "plus", this.actions.add),
            addIconButton(buttons, t("カレンダーを開く", "Open calendar"), "calendar-days", this.actions.openCalendar),
        ];
        const refreshButton = new RefreshButton(buttons, () => this.store);
        const body = root.createDiv();

        const render = () => {
            const { state } = this.store;
            statusEl.setText(statusText(state));
            for (const button of others) button.toggleClass("gcal-hidden", state.days === null);
            refreshButton.setLoading(state.loading);
            body.empty();
            renderError(body, state);
            const names = [t("今日", "Today"), t("明日", "Tomorrow")];
            state.days?.forEach((schedule, index) => this.renderDay(body, schedule, names[index] ?? ""));
        };
        this.register(this.store.subscribe(render));
        render();
        void this.store.refreshIfStale();
    }

    private renderDay(root: HTMLElement, schedule: DaySchedule, name: string): void {
        const section = root.createDiv({ cls: "gcal-day" });
        const heading = section.createDiv({ cls: "gcal-heading", text: name });
        heading.createSpan({ cls: "gcal-date", text: formatDate(schedule.day.start) });
        renderEvents(section, schedule, this.actions.open);
    }
}
