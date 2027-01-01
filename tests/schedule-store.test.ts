import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeEvent } from "./helpers";
import type { CalendarEvent, DayRange } from "../src/calendar";
import { AuthError } from "../src/google-auth";
import { NetworkError } from "../src/http";
import { FRESH_MS, RETRY_MS, Schedules, ScheduleStore } from "../src/schedule-store";

const originalTimeZone = process.env.TZ;
beforeEach(() => {
    process.env.TZ = "Asia/Tokyo";
});
afterEach(() => {
    if (originalTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimeZone;
});

const event = (id: string): CalendarEvent => makeEvent({ id, time: { allDay: true, start: "2026-12-31", end: "2027-01-01" } });

function setup() {
    const clock = { now: Date.parse("2026-12-31T10:00:00+09:00") };
    const load = vi.fn((_days: DayRange[]) => Promise.resolve([[event("今日")], [event("明日")]]));
    const store = new ScheduleStore(load, () => clock.now);
    const shown = () => store.state.days?.map(({ day, events }) => [day.date, events[0]?.id]);
    return { clock, load, store, shown };
}

const LOADED = [
    ["2026-12-31", "今日"],
    ["2027-01-01", "明日"],
];

describe("予定の更新", () => {
    it("今日と明日を、年をまたいでも正しい日付で取得する", async () => {
        const { store, shown, clock } = setup();
        await store.refresh();
        expect(shown()).toEqual(LOADED);
        expect(store.state).toMatchObject({ loadedAt: clock.now, loading: false, error: null });
    });

    it("短時間に復帰を繰り返しても通信せず、間隔が空けば更新する", async () => {
        const { store, load, clock } = setup();
        await store.refreshIfStale();
        clock.now += FRESH_MS - 1;
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(1);
        clock.now += 1;
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
    });

    it("前回の更新が直前でも、日付が変わったら更新する", async () => {
        const { store, load, clock } = setup();
        clock.now = Date.parse("2026-12-31T23:59:50+09:00");
        await store.refreshIfStale();
        clock.now += 20_000;
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
        expect(load.mock.calls[1]![0].map((day) => day.date)).toEqual(["2027-01-01", "2027-01-02"]);
    });

    it("手動の更新は間隔に関係なく通信し、同時の更新は1回にまとめる", async () => {
        const { store, load } = setup();
        await store.refresh();
        await Promise.all([store.refresh(), store.refresh(), store.refreshIfStale()]);
        expect(load).toHaveBeenCalledTimes(2);
    });
});

describe("更新の失敗", () => {
    it("取得済みの予定と更新時刻を残し、エラーも伝える", async () => {
        const { store, load, shown, clock } = setup();
        await store.refresh();
        const loadedAt = clock.now;
        clock.now += FRESH_MS;
        load.mockRejectedValueOnce(new NetworkError());
        await store.refreshIfStale();
        expect(shown()).toEqual(LOADED);
        expect(store.state.loadedAt).toBe(loadedAt);
        expect(store.state.error).toBeInstanceOf(NetworkError);
    });

    it("失敗の直後は間隔を空け、その後の復帰で回復する", async () => {
        const { store, load, clock } = setup();
        load.mockRejectedValueOnce(new NetworkError());
        await store.refreshIfStale();
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(1);
        clock.now += RETRY_MS;
        await store.refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
        expect(store.state.error).toBeNull();
    });

    it("日付が変わったあとに失敗したら、前日の予定を今日として残さない", async () => {
        const { store, load, clock } = setup();
        await store.refresh();
        clock.now += 24 * 3_600_000;
        load.mockRejectedValueOnce(new NetworkError());
        await store.refreshIfStale();
        expect(store.state.days).toBeNull();
    });

    it.each(["not_connected", "session_expired", "idle_expired"] as const)("%sなら予定を消す", async (code) => {
        const { store, load } = setup();
        await store.refresh();
        load.mockRejectedValueOnce(new AuthError(code));
        await store.refresh();
        expect(store.state.days).toBeNull();
    });
});

it("通信中に接続を解除したら、あとから届いた予定を表示しない", async () => {
    const { store, load } = setup();
    let finish!: (events: CalendarEvent[][]) => void;
    load.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const refreshing = store.refresh();
    store.reset();
    finish([[event("今日")], []]);
    await refreshing;
    expect(store.state).toMatchObject({ days: null, loading: false });
    await store.refresh();
    expect(load).toHaveBeenCalledTimes(2);
});

it("表示を閉じたら通知しない", async () => {
    const { store } = setup();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    await store.refresh();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    expect(store.hasListeners()).toBe(false);
    await store.refresh();
    expect(listener).toHaveBeenCalledTimes(2);
});

it("予定を変更したら、変更前に始まった取得とは別に取り直す", async () => {
    const { store, load } = setup();
    const before = store.refresh();
    await store.refreshAfterChange();
    await before;
    expect(load).toHaveBeenCalledTimes(2);
});

describe("月ごとの予定", () => {
    let JANUARY: Date;
    let FEBRUARY: Date;
    beforeEach(() => {
        JANUARY = new Date(2027, 0, 1);
        FEBRUARY = new Date(2027, 1, 1);
    });

    function months() {
        const clock = { now: Date.parse("2026-12-31T10:00:00+09:00") };
        const load = vi.fn((days: DayRange[]) => Promise.resolve(days.map(() => [] as CalendarEvent[])));
        return { clock, load, schedules: new Schedules(load, () => clock.now) };
    }

    it("戻った月は取得済みの予定を使い、日付が変わっても消さない", async () => {
        const { clock, load, schedules } = months();
        await schedules.month(JANUARY).refreshIfStale();
        await schedules.month(FEBRUARY).refreshIfStale();
        clock.now += FRESH_MS - 1;
        await schedules.month(JANUARY).refreshIfStale();
        expect(load).toHaveBeenCalledTimes(2);
        clock.now += 24 * 3_600_000;
        load.mockRejectedValueOnce(new NetworkError());
        await schedules.month(JANUARY).refreshIfStale();
        expect(schedules.month(JANUARY).state.days).toHaveLength(42);
    });

    it("復帰時は、表示中のものだけを更新する", async () => {
        const { load, schedules } = months();
        schedules.refreshIfStale();
        expect(load).not.toHaveBeenCalled();
        schedules.month(JANUARY).subscribe(() => {});
        schedules.refreshIfStale();
        await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    });

    it("追加後は表示中の月を取り直し、表示していない月は次に開いたとき取り直す", async () => {
        const { load, schedules } = months();
        schedules.month(JANUARY).subscribe(() => {});
        await schedules.month(JANUARY).refresh();
        await schedules.month(FEBRUARY).refresh();
        schedules.refreshAfterChange();
        await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(3));
        expect(schedules.month(FEBRUARY).state.days).toBeNull();
    });

    it("接続を解除したら、すべての月の予定を消す", async () => {
        const { schedules } = months();
        await Promise.all([schedules.today.refresh(), schedules.month(JANUARY).refresh()]);
        schedules.reset();
        expect([schedules.today.state.days, schedules.month(JANUARY).state.days]).toEqual([null, null]);
    });
});
