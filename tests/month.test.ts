import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeEvent } from "./helpers";
import type { CalendarEvent } from "../src/calendar";
import { contrast, EVENT_COLORS, textColorOn } from "../src/colors";
import { draftLabel } from "../src/format";
import { layoutWeek, monthDays } from "../src/month";

const originalTimeZone = process.env.TZ;
beforeEach(() => {
    process.env.TZ = "Asia/Tokyo";
});
afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
});

describe("月表示の日付", () => {
    it.each([
        ["2027-01", 42, "2026-12-27", "2027-02-06"],
        ["2027-02", 35, "2027-01-31", "2027-03-06"],
        ["2026-02", 28, "2026-02-01", "2026-02-28"],
    ])("%sを日曜から土曜までそろえる", (month, count, first, last) => {
        const days = monthDays(new Date(`${month}-15T00:00`));
        expect(days).toHaveLength(count);
        expect([days[0]!.date, days.at(-1)!.date]).toEqual([first, last]);
    });

    it("夏時間の切り替えがある月でも、日付が重ならず抜けない", () => {
        process.env.TZ = "America/New_York";
        const days = monthDays(new Date(2027, 2, 1));
        expect(new Set(days.map((day) => day.date)).size).toBe(35);
        for (const [index, day] of days.slice(1).entries()) expect(day.start).toEqual(days[index]!.end);
    });
});

describe("予定の並べ方", () => {
    const allDay = (id: string): CalendarEvent => makeEvent({ id, time: { allDay: true, start: "", end: "" } });
    const timed = (id: string): CalendarEvent => makeEvent({ id, time: { allDay: false, start: new Date(), end: new Date() } });
    const week = (...events: CalendarEvent[][]) =>
        monthDays(new Date(2027, 1, 1))
            .slice(0, 7)
            .map((day, index) => ({ day, events: events[index] ?? [] }));
    const place = (layout: ReturnType<typeof layoutWeek>) =>
        layout.bars.map(({ event, column, span, lane }) => [event.id, column, span, lane]);

    it("複数日の予定を1本の帯にし、空いた段は次の予定に使う", () => {
        const trip = allDay("旅行");
        const layout = layoutWeek(week([trip], [timed("会議"), trip], [trip], [timed("歯医者")]), 3);
        expect(place(layout)).toEqual([
            ["旅行", 0, 3, 0],
            ["会議", 1, 1, 1],
            ["歯医者", 3, 1, 0],
        ]);
    });

    it("同じ日に始まる予定は、長いもの、終日、時刻ありの順に並べる", () => {
        const trip = allDay("旅行");
        const layout = layoutWeek(week([timed("会議"), allDay("記念日"), trip], [trip]), 3);
        expect(place(layout).map(([id]) => id)).toEqual(["旅行", "記念日", "会議"]);
    });

    it("段に入りきらない予定は、その日すべての件数に数える", () => {
        const trip = allDay("旅行");
        const camp = allDay("合宿");
        const layout = layoutWeek(week([trip, camp], [trip, camp, timed("会議")]), 1);
        expect(place(layout)).toEqual([["旅行", 0, 2, 0]]);
        expect(layout.hidden).toEqual([1, 2, 0, 0, 0, 0, 0]);
    });
});

describe("追加した日時の表示", () => {
    const draft = {
        title: "",
        location: "",
        description: "",
        allDay: false,
        startDate: "2027-01-07",
        startTime: "11:00",
        endDate: "2027-01-07",
        endTime: "19:00",
        timeZone: "Asia/Tokyo",
        repeat: "none" as const,
        reminders: null,
    };
    it.each([
        [{}, "1月7日(木) 11:00–19:00"],
        [{ endDate: "2027-01-08" }, "1月7日(木) 11:00–1月8日(金) 19:00"],
        [{ timeZone: "Asia/Seoul" }, "1月7日(木) 11:00–19:00（韓国標準時）"],
        [{ allDay: true }, "1月7日(木) 終日"],
        [{ allDay: true, endDate: "2027-01-08" }, "1月7日(木)–1月8日(金) 終日"],
    ])("%o", (change, expected) => expect(draftLabel({ ...draft, ...change })).toBe(expected));
});

describe("予定の色", () => {
    it.each(Object.entries(EVENT_COLORS))("色%sの上の文字が読める濃さになる", (_id, { hex }) => {
        expect(contrast(hex, textColorOn(hex))).toBeGreaterThanOrEqual(4.5);
    });
});
