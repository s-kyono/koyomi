import { t } from "./i18n";
/** 端末のタイムゾーン */
export function localTimeZone(): string {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function isTimeZone(value: string): boolean {
    if (!value) return false;
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

/** そのタイムゾーンの時計が指す日付（YYYY-MM-DD）と時刻（HH:mm） */
export function wallClock(value: Date, timeZone: string): { date: string; time: string } {
    const format = new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    });
    const parts = Object.fromEntries(format.formatToParts(value).map(({ type, value: text }) => [type, text]));
    return {
        date: `${(parts.year ?? "").padStart(4, "0")}-${parts.month}-${parts.day}`,
        time: `${parts.hour}:${parts.minute}`,
    };
}

/** 例：日本標準時、Japan Standard Time */
export function timeZoneName(timeZone: string): string {
    const parts = new Intl.DateTimeFormat(t("ja-JP", "en-US"), { timeZone, timeZoneName: "long" }).formatToParts(new Date());
    return parts.find(({ type }) => type === "timeZoneName")?.value ?? timeZone;
}

/** 選べるタイムゾーン。端末のものを先頭にする */
export function timeZones(): string[] {
    return [...new Set([localTimeZone(), "UTC", ...Intl.supportedValuesOf("timeZone")])];
}
