import { isRecord } from "./http";
import { t } from "./i18n";

export interface Reminder {
    method: string;
    /** 開始の何分前か。終日の予定では、開始日の 0 時から数える */
    minutes: number;
}

/** Google カレンダーの上限 */
export const MAX_REMINDERS = 5;

const HOUR = 60;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export function reminderChoices(allDay: boolean): number[] {
    // 終日は、前日の 17:00 と 9:00、2 日前と 1 週間前の 9:00
    return allDay ? [7 * HOUR, 15 * HOUR, DAY + 15 * HOUR, 6 * DAY + 15 * HOUR] : [0, 5, 10, 15, 30, HOUR, DAY];
}

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;

const UNITS = [
    [WEEK, "週間", "week"],
    [DAY, "日", "day"],
    [HOUR, "時間", "hour"],
    [1, "分", "minute"],
] as const;

function beforeStart(minutes: number): string {
    if (minutes === 0) return t("予定の開始時刻", "At start time");
    const [size, ja, en] = UNITS.find(([unit]) => minutes % unit === 0) ?? UNITS[3];
    return t(`${minutes / size}${ja}前`, `${plural(minutes / size, en)} before`);
}

function beforeDay(minutes: number): string {
    const days = Math.ceil(minutes / DAY);
    const clock = days * DAY - minutes;
    const time = `${Math.floor(clock / HOUR)}:${String(clock % HOUR).padStart(2, "0")}`;
    if (days === 0) return t(`当日の${time}`, `On the day at ${time}`);
    return days % 7 === 0
        ? t(`${days / 7}週間前の${time}`, `${plural(days / 7, "week")} before at ${time}`)
        : t(`${days}日前の${time}`, `${plural(days, "day")} before at ${time}`);
}

export function reminderLabel({ method, minutes }: Reminder, allDay: boolean): string {
    return (allDay ? beforeDay(minutes) : beforeStart(minutes)) + (method === "email" ? t("（メール）", " (email)") : "");
}

export function parseReminders(value: unknown): Reminder[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item: unknown) =>
        isRecord(item) && typeof item.method === "string" && typeof item.minutes === "number"
            ? [{ method: item.method, minutes: item.minutes }]
            : [],
    );
}

/** 重複を除き、順番をそろえる。同じ内容かどうかの比較にも使う */
export function normalizeReminders(reminders: Reminder[]): Reminder[] {
    const unique = new Map(reminders.map(({ method, minutes }) => [`${method}/${minutes}`, { method, minutes }]));
    return [...unique.values()].sort((a, b) => a.minutes - b.minutes || a.method.localeCompare(b.method));
}
