import { afterEach, describe, expect, it } from "vitest";
import { CalendarClient, dayRange, type DayRange } from "../src/calendar";
import type { EventDraft } from "../src/event-draft";
import { NetworkError } from "../src/http";
import { draftFromEvent } from "../src/event-draft";
import { eventColor } from "../src/colors";
import { fakeHttp, makeEvent, noSleep, ok, onlyRequested } from "./helpers";

const originalTimeZone = process.env.TZ;
afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
});

const writable = { value: true };
const listable = { value: false };

function client(...replies: Parameters<typeof fakeHttp>) {
    const { http, requests } = fakeHttp(...replies);
    const auth = { getAccessToken: () => Promise.resolve("a1"), refresh: () => Promise.resolve("a2"), isConnected: () => true, canWrite: () => writable.value, canListCalendars: () => listable.value };
    return { calendar: new CalendarClient(http, auth, noSleep), requests };
}

const listDay = async (calendar: CalendarClient, day: DayRange) => (await calendar.listDays([day]))[0]!;

const timed = (id: string, extra: object = {}) => ({
    id,
    summary: id,
    start: { dateTime: "2026-12-30T10:00:00+09:00" },
    end: { dateTime: "2026-12-30T11:00:00+09:00" },
    ...extra,
});
const allDay = (id: string, start: string, end: string) => ({ id, summary: id, start: { date: start }, end: { date: end } });

describe("1日の範囲", () => {
    it("日本時間の0時から翌0時までになる", () => {
        process.env.TZ = "Asia/Tokyo";
        const day = dayRange(new Date("2026-12-31T15:30:00Z"));
        expect(day.date).toBe("2027-01-01");
        expect(day.start.toISOString()).toBe("2026-12-31T15:00:00.000Z");
        expect(day.end.toISOString()).toBe("2027-01-01T15:00:00.000Z");
    });

    it.each([
        ["開始日は23時間", "2026-03-08T16:00:00Z", 23],
        ["終了日は25時間", "2026-11-01T16:00:00Z", 25],
    ])("夏時間の%s", (_name, now, hours) => {
        process.env.TZ = "America/New_York";
        const day = dayRange(new Date(now));
        expect((day.end.getTime() - day.start.getTime()) / 3_600_000).toBe(hours);
    });
});

describe("予定の取得", () => {
    const today = () => {
        process.env.TZ = "Asia/Tokyo";
        return dayRange(new Date("2026-12-30T03:00:00Z"));
    };

    it("今日の範囲を指定し、全ページを順番どおりに返す", async () => {
        const { calendar, requests } = client(
            ok({ items: [timed("朝会", { location: "会議室" })], nextPageToken: "p2" }),
            ok({ items: [timed("定例")] }),
        );
        const events = await listDay(calendar, today());
        expect(events.map((event) => event.title)).toEqual(["朝会", "定例"]);
        expect(events[0]!.location).toBe("会議室");
        const query = new URL(requests[0]!.url).searchParams;
        expect(query.get("timeMin")).toBe("2026-12-29T15:00:00.000Z");
        expect(query.get("timeMax")).toBe("2026-12-30T15:00:00.000Z");
        expect(query.get("singleEvents")).toBe("true");
        expect(new URL(requests[1]!.url).searchParams.get("pageToken")).toBe("p2");
        expect(requests[0]!.headers).toEqual({ Authorization: "Bearer a1" });
    });

    it("終日予定は今日を含むものだけ残し、取り消し済みと壊れた項目を除く", async () => {
        const { calendar } = client(
            ok({
                items: [
                    allDay("昨日", "2026-12-29", "2026-12-30"),
                    allDay("今日", "2026-12-30", "2026-12-31"),
                    allDay("連休", "2026-12-28", "2027-01-04"),
                    allDay("明日", "2026-12-31", "2027-01-01"),
                    timed("取消", { status: "cancelled" }),
                    timed("不正", { start: { dateTime: "???" } }),
                    null,
                ],
            }),
        );
        expect((await listDay(calendar, today())).map((event) => event.id)).toEqual(["今日", "連休"]);
    });

    it("今日と明日を1回の検索で取り、日をまたぐ予定は両日に入れる", async () => {
        const at = (id: string, start: string, end: string) =>
            timed(id, { start: { dateTime: `${start}+09:00` }, end: { dateTime: `${end}+09:00` } });
        const { calendar, requests } = client(
            ok({
                items: [
                    at("今日だけ", "2026-12-30T23:00:00", "2026-12-31T00:00:00"),
                    at("夜通し", "2026-12-30T22:00:00", "2026-12-31T06:00:00"),
                    at("0時ちょうど", "2026-12-31T00:00:00", "2026-12-31T00:00:00"),
                    at("明日だけ", "2026-12-31T10:00:00", "2026-12-31T11:00:00"),
                    allDay("連休", "2026-12-30", "2027-01-04"),
                ],
            }),
        );
        const first = today();
        const result = await calendar.listDays([first, dayRange(first.end)]);
        expect(result.map((events) => events.map((event) => event.id))).toEqual([
            ["連休", "夜通し", "今日だけ"],
            ["連休", "夜通し", "0時ちょうど", "明日だけ"],
        ]);
        expect(requests).toHaveLength(1);
        expect(new URL(requests[0]!.url).searchParams.get("timeMax")).toBe("2026-12-31T15:00:00.000Z");
    });

    it("予定が0件なら空で返す", async () => {
        const { calendar } = client(ok({}));
        expect(await listDay(calendar, today())).toEqual([]);
    });

    it("401なら1回だけ更新してやり直す", async () => {
        const { calendar, requests } = client({ status: 401, json: null }, ok({ items: [timed("朝会")] }));
        expect(await listDay(calendar, today())).toHaveLength(1);
        expect(requests[1]!.headers).toEqual({ Authorization: "Bearer a2" });
    });

    it.each([
        [403, "forbidden", 1],
        [429, "rate_limited", 3],
        [500, "failed", 3],
    ])("HTTP %iを空の予定ではなくエラーとして返す", async (status, code, attempts) => {
        const reply = { status, json: null };
        const { calendar, requests } = client(reply, reply, reply);
        await expect(listDay(calendar, today())).rejects.toMatchObject({ name: "CalendarError", code });
        expect(requests).toHaveLength(attempts);
    });
});

describe("予定の登録", () => {
    afterEach(() => {
        writable.value = true;
    });
    const draft: EventDraft = {
        title: " 打ち合わせ ",
        location: "",
        description: "",
        allDay: false,
        startDate: "2027-01-01",
        startTime: "10:00",
        endDate: "2027-01-01",
        endTime: "11:30",
        timeZone: "Asia/Tokyo",
        repeat: "none",
        reminders: null,
    };

    it("入力した内容とIDを1回だけ送る", async () => {
        process.env.TZ = "Asia/Tokyo";
        const { calendar, requests } = client(ok({}));
        await calendar.createEvent("abc123", draft);
        expect(requests).toHaveLength(1);
        expect(requests[0]).toMatchObject({ method: "POST", contentType: "application/json" });
        expect(new URL(requests[0]!.url).pathname).toBe("/calendar/v3/calendars/primary/events");
        expect(JSON.parse(requests[0]!.body!)).toEqual({
            id: "abc123",
            summary: "打ち合わせ",
            reminders: { useDefault: true },
            start: { date: null, dateTime: "2027-01-01T10:00:00", timeZone: "Asia/Tokyo" },
            end: { date: null, dateTime: "2027-01-01T11:30:00", timeZone: "Asia/Tokyo" },
        });
    });

    it("応答が途切れて送り直しても、同じIDなので登録済みを成功として扱う", async () => {
        const { calendar, requests } = client(new NetworkError(), { status: 409, json: null });
        await calendar.createEvent("abc123", draft);
        expect(requests.map((request) => (JSON.parse(request.body!) as { id: string }).id)).toEqual(["abc123", "abc123"]);
    });

    it.each([
        ["圏外", new NetworkError(), "write_uncertain", 3],
        ["Googleの障害", { status: 503, json: null }, "write_uncertain", 3],
        ["内容の拒否", { status: 400, json: null }, "write_rejected", 1],
        ["権限の拒否", { status: 403, json: null }, "write_rejected", 1],
    ])("%sを成功にせず、登録の可能性で区別する", async (_name, reply, code, attempts) => {
        const { calendar, requests } = client(reply, reply, reply);
        await expect(calendar.createEvent("abc123", draft)).rejects.toMatchObject({ name: "CalendarError", code });
        expect(requests).toHaveLength(attempts);
    });

    it("閲覧だけの許可では送信しない", async () => {
        writable.value = false;
        const { calendar, requests } = client();
        await expect(calendar.createEvent("abc123", draft)).rejects.toMatchObject({ code: "write_not_allowed" });
        expect(requests).toHaveLength(0);
    });
});

describe("色と他のカレンダー", () => {
    afterEach(() => {
        listable.value = false;
    });
    const day = () => {
        process.env.TZ = "Asia/Tokyo";
        return dayRange(new Date("2026-12-30T03:00:00Z"));
    };
    const calendars = [
        { id: "holiday@group", summary: "日本の祝日", selected: true, backgroundColor: "#0b8043", accessRole: "reader" },
        { id: "me@example.com", summary: "自分", primary: true, backgroundColor: "#d50000", accessRole: "owner", defaultReminders: [{ method: "popup", minutes: 30 }] },
        { id: "off", summary: "非表示", backgroundColor: "#000000", accessRole: "owner" },
        { id: "busy", summary: "空き時間だけ", selected: true, accessRole: "freeBusyReader" },
    ];

    it("読む項目を、すべてGoogleに頼んでいる", async () => {
        const full = timed("会議", {
            etag: '"7"',
            location: "会議室",
            description: "資料あり",
            colorId: "5",
            htmlLink: "https://www.google.com/calendar/event?eid=x",
            recurringEventId: "r",
            reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] },
            start: { dateTime: "2026-12-30T10:00:00+09:00", timeZone: "Asia/Tokyo" },
        });
        const { calendar } = client((request) => ok({ items: [onlyRequested(request, full)] }));
        const [event] = await listDay(calendar, day());
        expect(event).toMatchObject({
            etag: '"7"',
            location: "会議室",
            description: "資料あり",
            colorId: "5",
            link: "https://www.google.com/calendar/event?eid=x",
            seriesId: "r",
            reminders: [{ method: "popup", minutes: 30 }],
            timeZone: "Asia/Tokyo",
            editable: true,
        });
        expect(eventColor(event!)).toBe("#f6bf26");
    });

    it.each([
        ["参加者がいる", { attendees: [{ responseStatus: "accepted" }] }],
        ["誕生日", { eventType: "birthday" }],
        ["ロックされている", { locked: true }],
    ])("%s予定は編集できない", async (_name, extra) => {
        const { calendar } = client((request) => ok({ items: [onlyRequested(request, timed("a", extra))] }));
        expect((await listDay(calendar, day()))[0]!.editable).toBe(false);
    });

    it("Googleで表示中のカレンダーだけを読み、それぞれの色と権限を付ける", async () => {
        listable.value = true;
        const { calendar, requests } = client(
            (request) => ok({ items: calendars.map((item) => onlyRequested(request, item)) }),
            ok({ items: [timed("会議")] }),
            ok({ items: [allDay("祝日", "2026-12-30", "2026-12-31")] }),
        );
        const events = await listDay(calendar, day());
        expect(events.map((event) => [event.title, eventColor(event), event.editable])).toEqual([
            ["祝日", "#0b8043", false],
            ["会議", "#d50000", true],
        ]);
        expect(requests.slice(1).map(({ url }) => decodeURIComponent(new URL(url).pathname.split("/")[4]!))).toEqual([
            "me@example.com",
            "holiday@group",
        ]);
        expect(calendar.primary).toMatchObject({ color: "#d50000", defaultReminders: [{ method: "popup", minutes: 30 }] });
    });

    it("なくなった他のカレンダーは飛ばすが、それ以外の失敗は隠さない", async () => {
        listable.value = true;
        const missing = client(ok({ items: calendars }), ok({ items: [timed("会議")] }), { status: 404, json: null });
        expect(await listDay(missing.calendar, day())).toHaveLength(1);
        const broken = client(ok({ items: calendars }), ok({ items: [] }), { status: 400, json: null });
        await expect(listDay(broken.calendar, day())).rejects.toMatchObject({ code: "failed" });
    });
});

describe("予定の編集と削除", () => {
    const raw = (extra: object = {}) => timed("会議", { etag: '"1"', ...extra });
    const time = {
        allDay: false as const,
        start: new Date("2026-12-30T10:00:00+09:00"),
        end: new Date("2026-12-30T11:00:00+09:00"),
    };
    const event = makeEvent({ id: "会議", time });
    const edited = { ...draftFromEvent(event), title: "定例" };
    const failure = (code: string) => expect.objectContaining({ name: "CalendarError", code }) as Error;

    it("変えた項目だけを、元の版を指定して送る", async () => {
        const { calendar, requests } = client(ok(raw()), ok({}));
        await calendar.updateEvent(event, edited);
        expect(requests[1]).toMatchObject({ method: "PATCH", headers: { "If-Match": '"1"', Authorization: "Bearer a1" } });
        expect(JSON.parse(requests[1]!.body!)).toEqual({ summary: "定例" });
    });

    it("何も変えていなければ通信しない", async () => {
        const { calendar, requests } = client();
        await calendar.updateEvent(event, draftFromEvent(event));
        expect(requests).toHaveLength(0);
    });

    it("他の端末で変更されていたら、上書きしない", async () => {
        const { calendar, requests } = client(ok(raw({ etag: '"2"', summary: "別の名前" })));
        await expect(calendar.updateEvent(event, edited)).rejects.toEqual(failure("conflict"));
        expect(requests).toHaveLength(1);
    });

    it("確認の直後に変更されても、上書きしない", async () => {
        const changed = ok(raw({ etag: '"2"', summary: "別の名前" }));
        const { calendar } = client(ok(raw()), { status: 412, json: null }, changed);
        await expect(calendar.updateEvent(event, edited)).rejects.toEqual(failure("conflict"));
    });

    it("応答が途切れて送り直したとき、反映済みなら成功にする", async () => {
        const applied = ok(raw({ etag: '"2"', summary: "定例" }));
        const { calendar } = client(ok(raw()), new NetworkError(), { status: 412, json: null }, applied);
        await calendar.updateEvent(event, edited);
        const again = client(applied);
        await again.calendar.updateEvent(event, edited);
        expect(again.requests).toHaveLength(1);
    });

    it("削除済みの予定は編集できない", async () => {
        const { calendar } = client(ok(raw({ status: "cancelled" })));
        await expect(calendar.updateEvent(event, edited)).rejects.toEqual(failure("gone"));
    });

    it("元の版を指定して削除する", async () => {
        const { calendar, requests } = client({ status: 204, json: null });
        await calendar.deleteEvent(event);
        expect(requests[0]).toMatchObject({ method: "DELETE", headers: { "If-Match": '"1"' } });
    });

    it("すべての回の削除は、元の予定の版を確かめてから行う", async () => {
        const instance = makeEvent({ id: "r_20261230", seriesId: "r", time });
        const { calendar, requests } = client(ok(raw({ id: "r", etag: '"5"' })), { status: 204, json: null });
        await calendar.deleteSeries(instance);
        expect(requests[1]).toMatchObject({ method: "DELETE", headers: { "If-Match": '"5"' } });
        expect(new URL(requests[1]!.url).pathname).toBe("/calendar/v3/calendars/primary/events/r");
    });

    it("元の予定に参加者がいれば、すべての回を削除しない", async () => {
        const instance = makeEvent({ id: "r_20261230", seriesId: "r", time });
        const { calendar, requests } = client(ok(raw({ id: "r", attendees: [{ responseStatus: "accepted" }] })));
        await expect(calendar.deleteSeries(instance)).rejects.toEqual(failure("change_rejected"));
        expect(requests).toHaveLength(1);
    });

    it("応答が途切れて送り直したとき、削除済みなら成功にする", async () => {
        await client(new NetworkError(), { status: 410, json: null }).calendar.deleteEvent(event);
        await client({ status: 412, json: null }, ok(raw({ status: "cancelled" }))).calendar.deleteEvent(event);
    });

    it("他の端末で変更された予定は削除しない", async () => {
        const { calendar } = client({ status: 412, json: null }, ok(raw({ etag: '"2"' })));
        await expect(calendar.deleteEvent(event)).rejects.toEqual(failure("conflict"));
    });

    it.each([
        ["圏外", new NetworkError(), "change_uncertain", 3],
        ["権限の拒否", { status: 403, json: null }, "change_rejected", 1],
    ])("%sを成功にしない", async (_name, reply, code, attempts) => {
        const { calendar, requests } = client(reply, reply, reply);
        await expect(calendar.deleteEvent(event)).rejects.toEqual(failure(code));
        expect(requests).toHaveLength(attempts);
    });
});
