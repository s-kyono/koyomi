import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CalendarError, dayRange, type CalendarEvent } from "../src/calendar";
import type { EventDraft } from "../src/event-draft";
import { draftLabel, formatDate, formatMonth, formatMonthDay, formatMonthName, formatTime, timeLabel } from "../src/format";
import { setLanguage, t } from "../src/i18n";
import { messageFor } from "../src/messages";
import { repeatChoices } from "../src/recurrence";
import { reminderLabel } from "../src/reminders";
import { localTimeZone, timeZoneName } from "../src/time-zone";
import { weekDayNames } from "../src/week-days";

afterEach(() => setLanguage("ja"));

describe("表示言語", () => {
    it.each([["ja", "あ"], ["en", "a"], ["en-GB", "a"], ["zh-TW", "a"], ["jv", "a"], ["", "a"]])("%s", (language, expected) => {
        setLanguage(language);
        expect(t("あ", "a")).toBe(expected);
    });
});

describe("英語の表示", () => {
    beforeEach(() => setLanguage("en"));
    const day = new Date(2027, 0, 7, 9, 5);

    it("日付と時刻", () => {
        expect([formatDate(day), formatMonthDay(day), formatMonth(day), formatMonthName(day), formatTime(day)]).toEqual([
            "Thu, Jan 7", "Jan 7", "Jan 2027", "Jan", "09:05",
        ]);
        expect(formatTime(new Date(2027, 0, 7, 0, 0))).toBe("00:00");
        expect(weekDayNames()).toHaveLength(7);
        expect(timeZoneName("Asia/Tokyo")).toBe("Japan Standard Time");
    });

    it("日をまたぐ予定", () => {
        const time = { allDay: false, start: new Date(2027, 0, 6, 22), end: new Date(2027, 0, 7, 6) };
        const event = { time } as unknown as CalendarEvent;
        expect(timeLabel(event, dayRange(day))).toBe("Prev day–06:00");
        expect(timeLabel(event, dayRange(new Date(2027, 0, 6)))).toBe("22:00–next day");
    });

    it("追加した予定の日時", () => {
        const draft = { startDate: "2027-01-07", startTime: "11:00", endDate: "2027-01-07", endTime: "12:00", allDay: false, timeZone: localTimeZone() } as EventDraft;
        expect(draftLabel(draft)).toBe("Thu, Jan 7, 11:00–12:00");
        expect(draftLabel({ ...draft, endDate: "2027-01-08" })).toBe("Thu, Jan 7, 11:00–Fri, Jan 8, 12:00");
        expect(draftLabel({ ...draft, allDay: true })).toBe("Thu, Jan 7, all day");
    });

    it("繰り返し・通知・エラー", () => {
        expect(repeatChoices("2026-12-31").map(([, label]) => label)).toEqual([
            "Does not repeat", "Daily", "Weekly on Thursday", "Every weekday (Monday to Friday)", "Monthly on day 31", "Annually on December 31",
        ]);
        const label = (minutes: number, allDay = false, method = "popup") => reminderLabel({ method, minutes }, allDay);
        expect([label(0), label(1), label(10), label(60), label(2880), label(90, false, "email")]).toEqual([
            "At start time", "1 minute before", "10 minutes before", "1 hour before", "2 days before", "90 minutes before (email)",
        ]);
        expect([label(0, true), label(420, true), label(9540, true)]).toEqual([
            "On the day at 0:00", "1 day before at 17:00", "1 week before at 9:00",
        ]);
        expect(messageFor(new CalendarError("gone"))).toBe("This event was already deleted. Close this screen.");
    });
});

/** 日本語の文字列は、すぐ隣に英語があるものだけを許す */
it("英語のない文言がない", () => {
    const japanese = /[ぁ-んァ-ヶ一-龠]/;
    const missing = readdirSync("src").flatMap((file) => {
        const code = readFileSync(`src/${file}`, "utf8")
            .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")
            .replace(/"[^"\n]*",\s*"[^"\n]*"|`[^`]*`,\s*`[^`]*`/g, (pair) => (/[A-Za-z]{2}/.test(pair.split(/["`],\s*["`]/)[1] ?? "") ? "" : pair));
        return code.split("\n").filter((line) => japanese.test(line)).map((line) => `${file}: ${line.trim()}`);
    });
    expect(missing).toEqual([]);
});
