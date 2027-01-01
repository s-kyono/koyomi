import { ItemView, type WorkspaceLeaf } from "obsidian";
import { t } from "./i18n";
import { MonthCalendar, type CalendarActions } from "./month-calendar";
import type { Schedules } from "./schedule-store";

export const CALENDAR_VIEW = "gcal-calendar";

/** 月表示だけを出す専用の画面 */
export class CalendarView extends ItemView {
    private monthCalendar: MonthCalendar | null = null;

    constructor(
        leaf: WorkspaceLeaf,
        private readonly schedules: Schedules,
        private readonly handlers: CalendarActions,
    ) {
        super(leaf);
    }

    getViewType(): string {
        return CALENDAR_VIEW;
    }

    getDisplayText(): string {
        return t("カレンダー", "Calendar");
    }

    getIcon(): string {
        return "calendar-days";
    }

    onOpen(): Promise<void> {
        this.contentEl.addClass("gcal-view");
        this.monthCalendar = this.addChild(new MonthCalendar(this.contentEl, this.schedules, this.handlers));
        return Promise.resolve();
    }

    onClose(): Promise<void> {
        if (this.monthCalendar) this.removeChild(this.monthCalendar);
        this.monthCalendar = null;
        return Promise.resolve();
    }

    startAdding(): void {
        this.monthCalendar?.startAdding();
    }
}
