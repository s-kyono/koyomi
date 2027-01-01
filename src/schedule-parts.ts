import { setIcon } from "obsidian";
import type { CalendarEvent } from "./calendar";
import { applyColor, eventColor } from "./colors";
import { formatTime, timeLabel } from "./format";
import { messageFor } from "./messages";
import type { DaySchedule, ScheduleState } from "./schedule-store";

/** 今日・明日の表示とカレンダー画面で共通の部品 */

export function addIconButton(
    parent: HTMLElement,
    label: string,
    icon: string,
    onClick: () => void,
): HTMLButtonElement {
    const button = parent.createEl("button", { cls: "clickable-icon gcal-icon-button", attr: { "aria-label": label } });
    setIcon(button, icon);
    button.addEventListener("click", onClick);
    return button;
}

export function statusText({ loading, loadedAt }: ScheduleState): string {
    if (loading) return "更新中…";
    return loadedAt === null ? "" : `${formatTime(loadedAt)} 更新`;
}

export function renderError(parent: HTMLElement, { error, days }: ScheduleState): void {
    if (error === null) return;
    parent.createDiv({ cls: "gcal-error", text: `⚠ ${messageFor(error)}` });
    if (days) parent.createDiv({ cls: "gcal-note", text: "前回取得した予定を表示しています。" });
}

export function renderEvents(
    parent: HTMLElement,
    { day, events }: DaySchedule,
    onOpen: (event: CalendarEvent) => void,
): void {
    if (events.length === 0) {
        parent.createDiv({ cls: "gcal-note", text: "予定はありません。" });
        return;
    }
    const list = parent.createEl("ul", { cls: "gcal-list" });
    for (const event of events) {
        const item = list.createEl("li").createEl("button", { cls: "gcal-event" });
        item.addEventListener("click", () => onOpen(event));
        applyColor(item.createSpan({ cls: "gcal-dot" }), eventColor(event));
        item.createSpan({ cls: "gcal-time", text: timeLabel(event, day) });
        const body = item.createDiv({ cls: "gcal-body" });
        body.createDiv({ text: event.title || "（タイトルなし）" });
        if (event.location) body.createDiv({ cls: "gcal-location", text: event.location });
    }
}
