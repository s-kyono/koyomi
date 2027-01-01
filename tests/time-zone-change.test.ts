import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayRange, type CalendarEvent, type DayRange } from "../src/calendar";
import { formatDate, formatTime } from "../src/format";
import { setLanguage } from "../src/i18n";
import { Schedules } from "../src/schedule-store";

const originalTimeZone = process.env.TZ;
beforeEach(() => {
    process.env.TZ = "Asia/Tokyo";
});
afterEach(() => {
    setLanguage("ja");
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
});

function setup(now: string) {
    const clock = { now: Date.parse(now) };
    const load = vi.fn((days: DayRange[]) => Promise.resolve(days.map(() => [] as CalendarEvent[])));
    return { clock, load, schedules: new Schedules(load, () => clock.now) };
}

describe("開いたままタイムゾーンが変わったとき", () => {
    it.each(["ja", "en"])("日付と時刻の表示が追いつく（%s）", (language) => {
        setLanguage(language);
        const noon = new Date("2027-01-07T12:00:00+09:00");
        expect(formatTime(noon)).toBe("12:00");
        process.env.TZ = "America/New_York";
        expect(formatTime(noon)).toBe("22:00");
        expect(formatDate(noon)).toBe(language === "ja" ? "1月6日(水)" : "Wed, Jan 6");
    });

    it("月の範囲を、新しいタイムゾーンで取り直す", async () => {
        const { load, schedules } = setup("2027-01-07T12:00:00+09:00");
        const store = schedules.month(new Date(2027, 0, 1));
        await store.refresh();
        expect(store.state.days![0]!.day.start.toISOString()).toBe("2026-12-26T15:00:00.000Z");
        process.env.TZ = "America/New_York";
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
        expect(store.state.days![0]!.day).toMatchObject({ date: "2026-12-27", start: new Date("2026-12-27T05:00:00Z") });
        expect(store.state.days).toHaveLength(42);
    });

    it("日付が同じでも、今日の範囲を取り直す", async () => {
        const { load, schedules } = setup("2027-01-07T12:00:00+09:00");
        await schedules.today.refresh();
        process.env.TZ = "Asia/Singapore";
        await schedules.today.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
        expect(schedules.today.state.days![0]!.day).toMatchObject({ date: "2027-01-07", start: new Date("2027-01-06T16:00:00Z") });
    });
});

/** 1 日が途切れず重ならず、日付が正しいこと。夏時間の差は、最大で 2 時間（南極のトロール基地） */
it("すべてのタイムゾーンで、2 年分の日が正しくつながる", () => {
    const wrong: string[] = [];
    for (const zone of Intl.supportedValuesOf("timeZone")) {
        process.env.TZ = zone;
        let day = dayRange(new Date(2026, 0, 1, 12));
        for (let index = 0; index < 730; index++) {
            const expected = new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
            const next = dayRange(day.end);
            const hours = (day.end.getTime() - day.start.getTime()) / 3_600_000;
            if (day.date !== expected || next.start.getTime() !== day.end.getTime() || hours < 22 || hours > 26) wrong.push(`${zone} ${day.date}`);
            day = next;
        }
    }
    expect(wrong).toEqual([]);
}, 60_000);
