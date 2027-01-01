import { WEEK_DAYS } from "./week-days";

export type Repeat = "none" | "daily" | "weekly" | "weekdays" | "monthly" | "yearly";

/** Google に送る繰り返しの規則。曜日や日付は、開始日から決まる */
export const REPEAT_RULES: Record<Exclude<Repeat, "none">, string> = {
    daily: "RRULE:FREQ=DAILY",
    weekly: "RRULE:FREQ=WEEKLY",
    weekdays: "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR",
    monthly: "RRULE:FREQ=MONTHLY",
    yearly: "RRULE:FREQ=YEARLY",
};

const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

export function isWeekend(date: string): boolean {
    return [0, 6].includes(dayOfWeek(date));
}

/** 選択肢と、開始日に合わせた表示名 */
export function repeatChoices(startDate: string): [Repeat, string][] {
    const [, month, day] = startDate.split("-").map(Number);
    return [
        ["none", "繰り返さない"],
        ["daily", "毎日"],
        ["weekly", `毎週 ${WEEK_DAYS[dayOfWeek(startDate)]}曜日`],
        ["weekdays", "毎週 平日（月〜金）"],
        ["monthly", `毎月 ${day}日`],
        ["yearly", `毎年 ${month}月${day}日`],
    ];
}
