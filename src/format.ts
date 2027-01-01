import type { CalendarEvent, DayRange } from "./calendar";
import type { EventDraft } from "./event-draft";
import { dateFormat, t } from "./i18n";
import { localTimeZone, timeZoneName } from "./time-zone";

export const formatTime = dateFormat({ hour: "2-digit", minute: "2-digit" });
/** 英語は、スマホの幅に収まるよう短い月名にする */
export const formatDate = dateFormat(
    { month: "long", day: "numeric", weekday: "short" },
    { month: "short", day: "numeric", weekday: "short" },
);
export const formatMonthDay = dateFormat({ month: "long", day: "numeric" }, { month: "short", day: "numeric" });
export const formatMonth = dateFormat({ year: "numeric", month: "long" }, { year: "numeric", month: "short" });
export const formatMonthName = dateFormat({ month: "long" }, { month: "short" });

export function timeLabel(event: CalendarEvent, day: DayRange): string {
    if (event.time.allDay) return t("終日", "All day");
    const { start, end } = event.time;
    const from = start < day.start ? t("前日から", "Prev day") : formatTime(start);
    const to = end > day.end ? t("翌日まで", "next day") : formatTime(end);
    return `${from}–${to}`;
}

/** 追加した予定の日時。例：1月7日(木) 11:00–12:00 */
export function draftLabel(draft: EventDraft): string {
    const start = formatDate(new Date(`${draft.startDate}T00:00`));
    const end = draft.endDate === draft.startDate ? "" : formatDate(new Date(`${draft.endDate}T00:00`));
    if (draft.allDay) return end ? t(`${start}–${end} 終日`, `${start} – ${end}, all day`) : t(`${start} 終日`, `${start}, all day`);
    const zone = draft.timeZone === localTimeZone() ? "" : t(`（${timeZoneName(draft.timeZone)}）`, ` (${timeZoneName(draft.timeZone)})`);
    const space = t(" ", ", ");
    return `${start}${space}${draft.startTime}–${end ? `${end}${space}` : ""}${draft.endTime}${zone}`;
}
