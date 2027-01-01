import { dayRange, type CalendarEvent, type DayRange } from "./calendar";
import { AuthError } from "./google-auth";
import { monthDays } from "./month";

/** 復帰時の自動更新は、前回の成功からこの時間が過ぎるまで通信しない */
export const FRESH_MS = 60_000;
/** 失敗の直後に復帰を繰り返しても、この間隔より短くは通信しない */
export const RETRY_MS = 10_000;

export interface DaySchedule {
    day: DayRange;
    events: CalendarEvent[];
}

export interface ScheduleState {
    /** 表示する日を順に並べたもの。まだ取得していないときは null */
    days: DaySchedule[] | null;
    loadedAt: number | null;
    loading: boolean;
    error: unknown;
}

export type LoadDays = (days: DayRange[]) => Promise<CalendarEvent[][]>;

const EMPTY: ScheduleState = { days: null, loadedAt: null, loading: false, error: null };

function mustForget(error: unknown): boolean {
    return error instanceof AuthError && ["not_connected", "session_expired", "idle_expired"].includes(error.code);
}

function todayAndTomorrow(now: Date): DayRange[] {
    const today = dayRange(now);
    return [today, dayRange(today.end)];
}

/** 日付が同じでも、タイムゾーンが変わると 1 日の始まりが変わるため、時刻で比べる */
function isSamePeriod(shown: DaySchedule[] | null, days: DayRange[]): boolean {
    return shown?.[0]?.day.start.getTime() === days[0]?.start.getTime();
}

/** 決まった期間の予定を 1 か所で管理する。表示がいくつあっても通信は 1 回にまとめる */
export class ScheduleStore {
    private current: ScheduleState = EMPTY;
    private inFlight: Promise<void> | null = null;
    private lastAttempt = -Infinity;
    private readonly listeners = new Set<() => void>();

    constructor(
        private readonly load: LoadDays,
        private readonly now: () => number = Date.now,
        private readonly daysAt: (now: Date) => DayRange[] = todayAndTomorrow,
    ) {}

    get state(): ScheduleState {
        return this.current;
    }

    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    hasListeners(): boolean {
        return this.listeners.size > 0;
    }

    /** 今すぐ更新する。更新中なら、その完了を待つ */
    refresh(): Promise<void> {
        if (this.inFlight) return this.inFlight;
        const run = this.fetch().finally(() => {
            if (this.inFlight === run) this.inFlight = null;
        });
        this.inFlight = run;
        return run;
    }

    /** 予定を変更したあとに呼ぶ。変更前に始まった取得は待ち、必ず取り直す */
    async refreshAfterChange(): Promise<void> {
        if (this.inFlight) await this.inFlight;
        await this.refresh();
    }

    /** 古くなっているときだけ更新する。日付が変わっていれば必ず更新する */
    async refreshIfStale(): Promise<void> {
        const { days, loadedAt, error } = this.current;
        const now = this.now();
        const sameDay = isSamePeriod(days, this.daysAt(new Date(now)));
        if (error === null && sameDay && loadedAt !== null && now - loadedAt < FRESH_MS) return;
        if (error !== null && now - this.lastAttempt < RETRY_MS) return;
        await this.refresh();
    }

    /** 接続を解除したときに、取得済みの予定を消す。通信中の結果も使わない */
    reset(): void {
        this.inFlight = null;
        this.lastAttempt = -Infinity;
        this.update(EMPTY);
    }

    private async fetch(): Promise<void> {
        const startedAt = this.now();
        this.lastAttempt = startedAt;
        const days = this.daysAt(new Date(startedAt));

        // 昨日の予定を「今日」として見せない
        const previous = isSamePeriod(this.current.days, days) ? this.current : EMPTY;
        const loading: ScheduleState = { ...previous, loading: true, error: null };
        this.update(loading);
        try {
            const events = await this.load(days);
            if (this.current !== loading) return;
            this.update({
                days: days.map((day, index) => ({ day, events: events[index] ?? [] })),
                loadedAt: this.now(),
                loading: false,
                error: null,
            });
        } catch (error) {
            if (this.current !== loading) return;
            this.update({ ...(mustForget(error) ? EMPTY : previous), loading: false, error });
        }
    }

    private update(state: ScheduleState): void {
        this.current = state;
        for (const listener of this.listeners) listener();
    }
}

/** 今日・明日と、開いた月ごとの予定をまとめて管理する */
export class Schedules {
    readonly today: ScheduleStore;
    private readonly months = new Map<string, ScheduleStore>();

    constructor(
        private readonly load: LoadDays,
        private readonly now: () => number = Date.now,
    ) {
        this.today = new ScheduleStore(load, now);
    }

    /** 同じ月は使い回し、戻ったときに取得済みの予定をすぐ表示する */
    month(month: Date): ScheduleStore {
        const [year, index] = [month.getFullYear(), month.getMonth()];
        const key = `${year}-${index}`;
        const existing = this.months.get(key);
        if (existing) return existing;
        // タイムゾーンが変わっても正しい範囲になるよう、取得のたびに計算する
        const store = new ScheduleStore(this.load, this.now, () => monthDays(new Date(year, index, 1)));
        this.months.set(key, store);
        return store;
    }

    /** アプリに戻ったとき。表示中のものだけを、古くなっていれば更新する */
    refreshIfStale(): void {
        for (const store of this.visible()) void store.refreshIfStale();
    }

    /** 予定を変更したあと。表示していないものは消し、次に開いたときに取り直す */
    refreshAfterChange(): void {
        for (const store of this.all()) {
            if (store.hasListeners()) void store.refreshAfterChange();
            else store.reset();
        }
    }

    /** 手動の更新 */
    refresh(): void {
        for (const store of this.visible()) void store.refresh();
    }

    /** 接続が変わったとき。前の接続で取得した予定をすべて消す */
    reset(): void {
        for (const store of this.all()) store.reset();
    }

    private all(): ScheduleStore[] {
        return [this.today, ...this.months.values()];
    }

    private visible(): ScheduleStore[] {
        return this.all().filter((store) => store.hasListeners());
    }
}
