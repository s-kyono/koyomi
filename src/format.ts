import type { CalendarEvent, DayRange } from "./calendar";
import type { EventDraft } from "./event-draft";
import { localTimeZone, timeZoneName } from "./time-zone";

const TIME = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit" });
const DATE = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" });
const MONTH_DAY = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric" });
const MONTH = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });

export const formatTime = (value: Date | number) => TIME.format(value);
export const formatDate = (value: Date) => DATE.format(value);
export const formatMonthDay = (value: Date) => MONTH_DAY.format(value);
export const formatMonth = (value: Date) => MONTH.format(value);

export function timeLabel(event: CalendarEvent, day: DayRange): string {
    if (event.time.allDay) return "終日";
    const { start, end } = event.time;
    const from = start < day.start ? "前日から" : formatTime(start);
    const to = end > day.end ? "翌日まで" : formatTime(end);
    return `${from}–${to}`;
}

/** 追加した予定の日時。例：1月7日(木) 11:00–12:00 */
export function draftLabel(draft: EventDraft): string {
    const start = formatDate(new Date(`${draft.startDate}T00:00`));
    const end = draft.endDate === draft.startDate ? "" : formatDate(new Date(`${draft.endDate}T00:00`));
    if (draft.allDay) return end ? `${start}–${end} 終日` : `${start} 終日`;
    const zone = draft.timeZone === localTimeZone() ? "" : `（${timeZoneName(draft.timeZone)}）`;
    return `${start} ${draft.startTime}–${end ? `${end} ` : ""}${draft.endTime}${zone}`;
}
