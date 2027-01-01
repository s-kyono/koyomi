import { MarkdownRenderChild } from "obsidian";
import { dayRange, type CalendarEvent } from "./calendar";
import { applyColor, eventColor } from "./colors";
import { formatDate, formatMonth, formatMonthDay, formatMonthName, formatTime } from "./format";
import { t } from "./i18n";
import { layoutWeek, monthDays } from "./month";
import { RefreshButton } from "./refresh-button";
import { addIconButton, renderError, renderEvents, statusText } from "./schedule-parts";
import type { DaySchedule, Schedules, ScheduleStore } from "./schedule-store";
import { handleSwipes } from "./swipe";
import { weekDayNames } from "./week-days";

const MAX_LANES = 3;
const MONTHS_PER_YEAR = 12;

export interface CalendarActions {
    add: (date?: string) => void;
    open: (event: CalendarEvent) => void;
}

/** Google カレンダー風の月表示。専用の画面と、ノートの gcal-month ブロックで使う */
export class MonthCalendar extends MarkdownRenderChild {
    /** 表示している月の 1 日 */
    /** Date で持つと、タイムゾーンが変わったときに前の月へずれることがある */
    private shown = { year: 0, index: 0 };
    private selectedDate: string | null = null;
    private store!: ScheduleStore;
    private unsubscribe: (() => void) | null = null;
    private periodButton!: HTMLButtonElement;
    private loadStatusEl!: HTMLElement;
    private refreshButton!: RefreshButton;
    private problemEl!: HTMLElement;
    private pickerEl!: HTMLElement;
    /** 月と、選んだ日の一覧をまとめてスクロールさせる */
    private scrollerEl!: HTMLElement;
    private monthEl!: HTMLElement;
    private selectedEl!: HTMLElement;

    constructor(
        containerEl: HTMLElement,
        private readonly schedules: Schedules,
        private readonly handlers: CalendarActions,
    ) {
        super(containerEl);
    }

    onload(): void {
        this.containerEl.empty();
        const root = this.containerEl.createDiv({ cls: "gcal-calendar" });
        handleSwipes(root, (step) => this.moveMonth(step));

        const toolbar = root.createDiv({ cls: "gcal-toolbar" });
        toolbar.createEl("button", { text: t("今日", "Today") }).addEventListener("click", () => this.showMonth(new Date()));
        addIconButton(toolbar, t("前の月", "Previous month"), "chevron-left", () => this.moveMonth(-1)).addClass("gcal-toolbar-arrow");
        addIconButton(toolbar, t("次の月", "Next month"), "chevron-right", () => this.moveMonth(1)).addClass("gcal-toolbar-arrow");
        this.periodButton = toolbar.createEl("button", { cls: "gcal-period", attr: { "aria-expanded": "false" } });
        this.periodButton.addEventListener("click", () => {
            if (this.pickerEl.hasChildNodes()) this.closePicker();
            else this.openPicker(this.shownMonth.getFullYear());
        });
        this.loadStatusEl = toolbar.createSpan({ cls: "gcal-status" });
        addIconButton(toolbar, t("予定を追加", "Add event"), "plus", () => this.startAdding()).addClass("gcal-toolbar-add");
        this.refreshButton = new RefreshButton(toolbar, () => this.store);

        this.pickerEl = root.createDiv({ cls: "gcal-picker" });
        root.addEventListener("click", (event) => {
            // 年を送ると押したボタンは描き直されて消えるため、押した時点の経路で判定する
            const path = event.composedPath();
            if (!path.includes(this.pickerEl) && !path.includes(this.periodButton)) this.closePicker();
        });
        root.addEventListener("keydown", (event) => {
            if (event.key !== "Escape" || !this.pickerEl.hasChildNodes()) return;
            this.closePicker();
            this.periodButton.focus();
        });

        this.problemEl = root.createDiv();
        const weekDays = root.createDiv({ cls: "gcal-week-days" });
        for (const name of weekDayNames()) weekDays.createSpan({ text: name });
        this.scrollerEl = root.createDiv({ cls: "gcal-scroller" });
        this.monthEl = this.scrollerEl.createDiv({ cls: "gcal-month" });
        this.selectedEl = this.scrollerEl.createDiv({ cls: "gcal-selected" });
        this.showMonth(new Date());
    }

    onunload(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
    }

    /** 選んでいる日があれば、その日の予定として追加を始める */
    startAdding(): void {
        this.handlers.add(this.selectedDate ?? undefined);
    }

    private get shownMonth(): Date {
        return new Date(this.shown.year, this.shown.index, 1);
    }

    private moveMonth(offset: number): void {
        this.showMonth(new Date(this.shownMonth.getFullYear(), this.shownMonth.getMonth() + offset, 1));
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        // どちらの月へ移ったか分かるように、進む向きから滑り込ませる
        const from = { opacity: 0.3, transform: `translateX(${offset * 40}px)` };
        this.monthEl.animate([from, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
    }

    private showMonth(month: Date): void {
        const today = new Date();
        const isThisMonth = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
        this.selectedDate = isThisMonth ? dayRange(today).date : null;
        this.shown = { year: month.getFullYear(), index: month.getMonth() };
        this.closePicker();
        this.unsubscribe?.();
        this.store = this.schedules.month(this.shownMonth);
        this.unsubscribe = this.store.subscribe(() => this.render());
        this.render();
        this.scrollerEl.scrollTop = 0;
        void this.store.refreshIfStale();
    }

    /** 年を切り替えて、1〜12 月から選ぶ */
    private openPicker(year: number): void {
        this.pickerEl.empty();
        this.periodButton.setAttribute("aria-expanded", "true");
        const header = this.pickerEl.createDiv({ cls: "gcal-header" });
        const changeYear = (next: number, label: string) => {
            this.openPicker(next);
            // 描き直しても、続けて年を送れるようにする
            this.pickerEl.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus();
        };
        addIconButton(header, t("前の年", "Previous year"), "chevron-left", () => changeYear(year - 1, t("前の年", "Previous year")));
        header.createDiv({ cls: "gcal-heading", text: t(`${year}年`, `${year}`), attr: { "aria-live": "polite" } });
        addIconButton(header, t("次の年", "Next year"), "chevron-right", () => changeYear(year + 1, t("次の年", "Next year")));

        const today = new Date();
        const months = this.pickerEl.createDiv({ cls: "gcal-picker-months" });
        for (let index = 0; index < MONTHS_PER_YEAR; index++) {
            const isShown = year === this.shownMonth.getFullYear() && index === this.shownMonth.getMonth();
            const month = new Date(year, index, 1);
            const button = months.createEl("button", {
                text: formatMonthName(month),
                attr: { "aria-label": formatMonth(month), "aria-pressed": String(isShown) },
            });
            button.toggleClass("is-this-month", year === today.getFullYear() && index === today.getMonth());
            button.addEventListener("click", () => this.showMonth(month));
        }
    }

    private closePicker(): void {
        this.pickerEl.empty();
        this.periodButton.setAttribute("aria-expanded", "false");
    }

    private render(): void {
        const { state } = this.store;
        this.periodButton.setText(`${formatMonth(this.shownMonth)} ▾`);
        this.loadStatusEl.setText(statusText(state));
        this.refreshButton.setLoading(state.loading);
        this.problemEl.empty();
        renderError(this.problemEl, state);

        // 描き直しても、キーボードで選んでいた日からフォーカスを外さない
        const focused = this.monthEl.querySelector<HTMLElement>(".gcal-cell:focus")?.dataset.date;
        this.monthEl.empty();
        const days = state.days ?? monthDays(this.shownMonth).map((day) => ({ day, events: [] }));
        for (let index = 0; index < days.length; index += 7) {
            this.renderWeek(this.monthEl, days.slice(index, index + 7));
        }
        this.renderSelected(days, state.days !== null);
        if (focused) this.monthEl.querySelector<HTMLElement>(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
    }

    private select(date: string): void {
        this.selectedDate = date === this.selectedDate ? null : date;
        this.render();
        // 週の多い月では一覧が画面の外に出るため、見える位置まで動かす
        if (this.selectedDate) this.selectedEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    private renderWeek(parent: HTMLElement, days: DaySchedule[]): void {
        const week = parent.createDiv({ cls: "gcal-week" });
        const { bars, hidden } = layoutWeek(days, MAX_LANES);
        const today = dayRange(new Date()).date;

        days.forEach(({ day, events }, column) => {
            const isToday = day.date === today;
            const cell = week.createEl("button", {
                cls: "gcal-cell",
                attr: {
                    "data-date": day.date,
                    "aria-label": t(
                        `${isToday ? "今日 " : ""}${formatDate(day.start)} 予定${events.length}件`,
                        `${isToday ? "Today, " : ""}${formatDate(day.start)}, ${events.length} ${events.length === 1 ? "event" : "events"}`,
                    ),
                    "aria-pressed": String(day.date === this.selectedDate),
                },
            });
            cell.toggleClass("is-today", isToday);
            cell.toggleClass("is-outside", day.start.getMonth() !== this.shownMonth.getMonth());
            cell.style.gridColumn = String(column + 1);
            const isFirst = day.start.getDate() === 1;
            const label = isFirst ? formatMonthDay(day.start) : String(day.start.getDate());
            cell.createSpan({ cls: "gcal-cell-date", text: label });
            cell.addEventListener("click", () => this.select(day.date));
        });

        for (const { event, column, span, lane } of bars) {
            const title = event.title || t("（タイトルなし）", "(No title)");
            const bar = week.createEl("button", { cls: "gcal-bar", attr: { "aria-label": t(`${title} の詳細`, `Details of ${title}`) } });
            applyColor(bar, eventColor(event));
            bar.toggleClass("is-timed", !event.time.allDay && span === 1);
            bar.style.gridColumn = `${column + 1} / span ${span}`;
            bar.style.gridRow = String(lane + 2);
            if (!event.time.allDay && event.time.start >= days[column]!.day.start) {
                bar.createSpan({ cls: "gcal-bar-time", text: formatTime(event.time.start) });
            }
            bar.createSpan({ text: title });
            bar.addEventListener("click", () => this.handlers.open(event));
        }
        hidden.forEach((count, column) => {
            if (count === 0) return;
            const more = week.createDiv({ cls: "gcal-more", text: `+${count}`, attr: { "aria-hidden": "true" } });
            more.style.gridColumn = String(column + 1);
        });
    }

    /** 選んだ日の一覧を、カレンダーの下に出す */
    private renderSelected(days: DaySchedule[], loaded: boolean): void {
        this.selectedEl.empty();
        const schedule = days.find(({ day }) => day.date === this.selectedDate);
        if (!schedule) return;
        const header = this.selectedEl.createDiv({ cls: "gcal-header" });
        header.createDiv({ cls: "gcal-heading", text: formatDate(schedule.day.start) });
        if (!loaded) return;
        const { date } = schedule.day;
        addIconButton(header, t("この日に予定を追加", "Add event on this day"), "plus", () => this.handlers.add(date));
        renderEvents(this.selectedEl, schedule, this.handlers.open);
    }
}
