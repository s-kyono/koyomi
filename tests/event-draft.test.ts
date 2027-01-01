import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CalendarEvent } from "../src/calendar";
import { hasMarkup } from "../src/html";
import { repeatChoices } from "../src/recurrence";
import { reminderChoices, reminderLabel } from "../src/reminders";
import { isTimeZone, timeZoneName, timeZones, wallClock } from "../src/time-zone";
import { makeEvent } from "./helpers";
import { changedFields, checkDraft, draftFromEvent, moveStart, newDraft, newEventId, setAllDay, toEventBody, type DraftProblem, type EventDraft } from "../src/event-draft";

const originalTimeZone = process.env.TZ;
beforeEach(() => {
    process.env.TZ = "Asia/Tokyo";
});
afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
});

const base: EventDraft = {
    title: "会議",
    location: "",
    description: "",
    allDay: false,
    startDate: "2026-12-31",
    startTime: "22:00",
    endDate: "2026-12-31",
    endTime: "23:00",
    timeZone: "Asia/Tokyo",
    repeat: "none",
    reminders: null,
};

describe("初期値", () => {
    it.each([
        ["2026-12-31T10:20:00+09:00", ["2026-12-31", "11:00", "2026-12-31", "12:00"]],
        ["2026-12-31T22:20:00+09:00", ["2026-12-31", "23:00", "2027-01-01", "00:00"]],
        ["2026-12-31T23:20:00+09:00", ["2027-01-01", "00:00", "2027-01-01", "01:00"]],
    ])("%sなら次の正時から1時間", (now, expected) => {
        const draft = newDraft(new Date(now));
        expect([draft.startDate, draft.startTime, draft.endDate, draft.endTime]).toEqual(expected);
    });
});

describe("開始の変更", () => {
    it("長さを保って終了も動かし、年もまたげる", () => {
        expect(moveStart(base, "2026-12-31", "23:30")).toMatchObject({ endDate: "2027-01-01", endTime: "00:30" });
    });

    it("終日の予定は日数を保つ", () => {
        const trip = { ...base, allDay: true, endDate: "2027-01-02" };
        expect(moveStart(trip, "2027-02-27", "22:00")).toMatchObject({ startDate: "2027-02-27", endDate: "2027-03-01" });
    });

    it("夏時間に変わる日をまたいでも、画面上の長さを保つ", () => {
        process.env.TZ = "America/New_York";
        expect(moveStart(base, "2027-03-14", "01:30")).toMatchObject({ endDate: "2027-03-14", endTime: "02:30" });
    });
});

describe("入力の確認", () => {
    it.each<[string, Partial<EventDraft>, DraftProblem | null]>([
        ["正しい入力", {}, null],
        ["空白だけのタイトル", { title: "　 " }, "title_missing"],
        ["日付なし", { startDate: "" }, "date_missing"],
        ["時刻なし", { endTime: "" }, "date_missing"],
        ["終了が開始と同じ", { endTime: "22:00" }, "end_before_start"],
        ["日をまたぐ予定", { endDate: "2027-01-01", endTime: "01:00" }, null],
        ["1日だけの終日", { allDay: true }, null],
        ["平日の繰り返しを土曜に始める", { repeat: "weekdays", startDate: "2027-01-02", endDate: "2027-01-02" }, "starts_on_weekend"],
        ["平日の繰り返しを金曜に始める", { repeat: "weekdays", startDate: "2027-01-01", endDate: "2027-01-01" }, null],
        ["終日の終了が前日", { allDay: true, endDate: "2026-12-30" }, "end_before_start"],
    ])("%s", (_name, change, expected) => expect(checkDraft({ ...base, ...change })).toBe(expected));
});

it("終日予定の終了日は、Googleの形式に合わせて翌日にする", () => {
    expect(toEventBody({ ...base, allDay: true, location: " 京都 " })).toEqual({
        summary: "会議",
        location: "京都",
        reminders: { useDefault: true },
        start: { date: "2026-12-31", dateTime: null, timeZone: null },
        end: { date: "2027-01-01", dateTime: null, timeZone: null },
    });
});

it("予定のIDは毎回違い、Googleが使える文字だけになる", () => {
    const ids = Array.from({ length: 100 }, newEventId);
    expect(new Set(ids).size).toBe(100);
    for (const id of ids) expect(id).toMatch(/^[0-9a-v]{32}$/);
});

describe("登録済みの予定からの変換", () => {
    const from = (time: CalendarEvent["time"]) => draftFromEvent(makeEvent({ id: "1", title: "会議", colorId: "11", time }));

    it("終日の終了日は、最終日に戻す", () => {
        const time = { allDay: true as const, start: "2026-12-31", end: "2027-01-02" };
        expect(from(time)).toMatchObject({ startDate: "2026-12-31", endDate: "2027-01-01" });
    });

    it("時刻と色を保ち、送る形に戻しても変わらない", () => {
        const time = { allDay: false as const, start: new Date("2026-12-31T23:30+09:00"), end: new Date("2027-01-01T00:30+09:00") };
        const draft = from(time);
        expect(draft).toMatchObject({ startTime: "23:30", endDate: "2027-01-01", endTime: "00:30" });
        expect(toEventBody(draft)).toMatchObject({ colorId: "11", start: { dateTime: "2026-12-31T23:30:00", timeZone: "Asia/Tokyo" } });
    });
});

describe("変えた項目だけを送る", () => {
    const changes = (after: Partial<EventDraft>) => changedFields(base, { ...base, ...after });

    it("何も変えていなければ空", () => expect(changes({ title: "会議 " })).toEqual({}));

    it("タイトルだけの変更で、日時や場所を送らない", () => {
        expect(changes({ title: "定例" })).toEqual({ summary: "定例" });
    });

    it("場所と色は空に戻せる", () => {
        const before = { ...base, location: "京都", colorId: "11" };
        expect(changedFields(before, base)).toEqual({ location: "", colorId: null });
    });

    it("時刻ありから終日に変えると、時刻を消す", () => {
        expect(changes({ allDay: true })).toEqual({
            start: { date: "2026-12-31", dateTime: null, timeZone: null },
            end: { date: "2027-01-01", dateTime: null, timeZone: null },
        });
    });

    it("終日から時刻ありに変えると、仮の時刻が入る", () => {
        const allDay = { ...base, allDay: true, startTime: "", endTime: "" };
        const draft = setAllDay(allDay, false);
        expect(draft).toMatchObject({ allDay: false, startTime: "09:00", endTime: "10:00" });
        expect(checkDraft(draft)).toBeNull();
    });
});

describe("タイムゾーン", () => {
    const time = { allDay: false as const, start: new Date("2027-01-07T11:00+09:00"), end: new Date("2027-01-07T12:00+09:00") };

    it("登録されたタイムゾーンの時刻で編集し、触らなければ何も送らない", () => {
        const draft = draftFromEvent(makeEvent({ id: "1", timeZone: "America/New_York", time }));
        expect(draft).toMatchObject({ timeZone: "America/New_York", startDate: "2027-01-06", startTime: "21:00" });
        expect(changedFields(draft, { ...draft })).toEqual({});
    });

    it("タイムゾーンだけを変えると、時刻の数字はそのままで送る", () => {
        expect(changedFields(base, { ...base, timeZone: "Europe/Paris" })).toEqual({
            start: { date: null, dateTime: "2026-12-31T22:00:00", timeZone: "Europe/Paris" },
            end: { date: null, dateTime: "2026-12-31T23:00:00", timeZone: "Europe/Paris" },
        });
    });

    it("0時を24時と表さない", () => {
        expect(wallClock(new Date("2027-01-01T00:05+09:00"), "Asia/Tokyo")).toEqual({ date: "2027-01-01", time: "00:05" });
    });

    it("選択肢は端末のものが先頭で、名前を日本語で表す", () => {
        expect(timeZones()[0]).toBe("Asia/Tokyo");
        expect(timeZones()).toContain("America/New_York");
        expect(timeZoneName("Asia/Tokyo")).toBe("日本標準時");
        expect(isTimeZone("Nowhere/City")).toBe(false);
    });
});

describe("繰り返し", () => {
    it.each([
        ["daily", "RRULE:FREQ=DAILY"],
        ["weekly", "RRULE:FREQ=WEEKLY"],
        ["weekdays", "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
        ["monthly", "RRULE:FREQ=MONTHLY"],
        ["yearly", "RRULE:FREQ=YEARLY"],
    ] as const)("%s", (repeat, rule) => expect(toEventBody({ ...base, repeat })).toMatchObject({ recurrence: [rule] }));

    it("終日の繰り返しには、タイムゾーンを付ける", () => {
        expect(toEventBody({ ...base, allDay: true, repeat: "daily" })).toMatchObject({
            start: { date: "2026-12-31", timeZone: "Asia/Tokyo" },
        });
    });

    it("選択肢は開始日に合わせて表示する", () => {
        expect(repeatChoices("2026-12-31").map(([, label]) => label)).toEqual([
            "繰り返さない",
            "毎日",
            "毎週 木曜日",
            "毎週 平日（月〜金）",
            "毎月 31日",
            "毎年 12月31日",
        ]);
    });
});

describe("通知", () => {
    const popup = (minutes: number) => ({ method: "popup", minutes });

    it("通知なしと、既定の通知を区別して送る", () => {
        expect(toEventBody({ ...base, reminders: [] })).toMatchObject({ reminders: { useDefault: false, overrides: [] } });
        expect(toEventBody(base).reminders).toEqual({ useDefault: true });
    });

    it("重複を除き、変えたときだけ送る", () => {
        const before = { ...base, reminders: [popup(30), popup(10)] };
        expect(changedFields(before, { ...base, reminders: [popup(10), popup(30), popup(10)] })).toEqual({});
        expect(changedFields(before, { ...base, reminders: [popup(5)] })).toEqual({
            reminders: { useDefault: false, overrides: [popup(5)] },
        });
        expect(changedFields(before, base)).toEqual({ reminders: { useDefault: true, overrides: null } });
    });

    it("終日に切り替えると、数え方が変わるため既定に戻す", () => {
        expect(setAllDay({ ...base, reminders: [popup(30)] }, true).reminders).toBeNull();
    });

    it("時刻ありと終日で、表し方を変える", () => {
        expect(reminderChoices(false).map((minutes) => reminderLabel(popup(minutes), false))).toEqual([
            "予定の開始時刻", "5分前", "10分前", "15分前", "30分前", "1時間前", "1日前",
        ]);
        expect(reminderChoices(true).map((minutes) => reminderLabel(popup(minutes), true))).toEqual([
            "1日前の17:00", "1日前の9:00", "2日前の9:00", "1週間前の9:00",
        ]);
        expect(reminderLabel({ method: "email", minutes: 90 }, false)).toBe("90分前（メール）");
        expect(reminderLabel(popup(0), true)).toBe("当日の0:00");
    });
});

it.each([
    ["<b>太字</b>", true],
    ["R&amp;D", true],
    ["a < b、R&D", false],
    ["1行目\n2行目", false],
])("メモが書式付きか：%s", (text, expected) => expect(hasMarkup(text)).toBe(expected));
