import { t } from "./i18n";
import { weekDayNames } from "./week-days";

export type Repeat = "none" | "daily" | "weekly" | "weekdays" | "monthly" | "yearly";

/** Google に送る繰り返しの規則。曜日や日付は、開始日から決まる */
export const REPEAT_RULES: Record<Exclude<Repeat, "none">, string> = {
    daily: "RRULE:FREQ=DAILY",
    weekly: "RRULE:FREQ=WEEKLY",
    weekdays: "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    monthly: "RRULE:FREQ=MONTHLY",
    yearly: "RRULE:FREQ=YEARLY",
};

const weekDayInEnglish = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const dateInEnglish = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function isWeekend(date: string): boolean {
    return [0, 6].includes(dayOfWeek(date));
}

/** 選択肢と、開始日に合わせた表示名 */
export function repeatChoices(startDate: string): [Repeat, string][] {
    const [, month, day] = startDate.split("-").map(Number);
    const start = new Date(`${startDate}T00:00:00Z`);
    return [
        ["none", t("繰り返さない", "Does not repeat")],
        ["daily", t("毎日", "Daily")],
        ["weekly", t(`毎週 ${weekDayNames()[dayOfWeek(startDate)]}曜日`, `Weekly on ${weekDayInEnglish.format(start)}`)],
        ["weekdays", t("毎週 平日（月〜金）", "Every weekday (Monday to Friday)")],
        ["monthly", t(`毎月 ${day}日`, `Monthly on day ${day}`)],
        ["yearly", t(`毎年 ${month}月${day}日`, `Annually on ${dateInEnglish.format(start)}`)],
    ];
}
