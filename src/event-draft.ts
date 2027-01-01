import type { CalendarEvent } from "./calendar";
import { isWeekend, REPEAT_RULES, type Repeat } from "./recurrence";
import { normalizeReminders, type Reminder } from "./reminders";
import { localTimeZone, wallClock } from "./time-zone";

/** 予定の入力内容。日付は YYYY-MM-DD、時刻は HH:mm で、timeZone の時計で表す */
export interface EventDraft {
    title: string;
    location: string;
    description: string;
    allDay: boolean;
    startDate: string;
    startTime: string;
    endDate: string;
    endTime: string;
    timeZone: string;
    /** 新しく登録するときだけ使う */
    repeat: Repeat;
    /** null はカレンダーの既定の通知、空の配列は通知なし */
    reminders: Reminder[] | null;
    /** 未設定ならカレンダーの色になる */
    colorId?: string;
}

export type DraftProblem = "title_missing" | "date_missing" | "end_before_start" | "starts_on_weekend";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** 時計の表示どうしの計算に使う。夏時間の影響を受けないよう UTC とみなす */
function toClock(date: string, time: string): number {
    return Date.parse(`${date}T${time}Z`);
}

function fromClock(value: number): { date: string; time: string } {
    const iso = new Date(value).toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

function addDays(date: string, days: number): string {
    return fromClock(toClock(date, "00:00") + days * DAY_MS).date;
}

/** 次の正時から 1 時間の予定 */
export function newDraft(now: Date): EventDraft {
    const start = new Date(now);
    start.setHours(start.getHours() + 1, 0, 0, 0);
    const timeZone = localTimeZone();
    const from = wallClock(start, timeZone);
    const to = fromClock(toClock(from.date, from.time) + HOUR_MS);
    return {
        title: "",
        location: "",
        description: "",
        allDay: false,
        startDate: from.date,
        startTime: from.time,
        endDate: to.date,
        endTime: to.time,
        timeZone,
        repeat: "none",
        reminders: null,
    };
}

/** 時刻は、指定がなければ予定に登録されたタイムゾーンで表す */
export function draftFromEvent(event: CalendarEvent, timeZone = event.timeZone || localTimeZone()): EventDraft {
    const { title, location, description, colorId, reminders, time } = event;
    const from = time.allDay ? { date: time.start, time: "" } : wallClock(time.start, timeZone);
    const to = time.allDay ? { date: addDays(time.end, -1), time: "" } : wallClock(time.end, timeZone);
    return {
        title,
        location,
        description,
        colorId,
        allDay: time.allDay,
        startDate: from.date,
        startTime: from.time,
        endDate: to.date,
        endTime: to.time,
        timeZone,
        repeat: "none",
        reminders,
    };
}

/**
 * 終日を切り替える。終日の予定には時刻がないため、時刻ありにしたときは仮の時刻を入れる。
 * 通知は数え方が変わるため、既定に戻す。
 */
export function setAllDay(draft: EventDraft, allDay: boolean): EventDraft {
    const changed = { ...draft, allDay, reminders: null };
    return allDay || draft.startTime ? changed : { ...changed, startTime: "09:00", endTime: "10:00" };
}

/** 開始を動かしたとき、予定の長さを保って終了も動かす */
export function moveStart(draft: EventDraft, startDate: string, startTime: string): EventDraft {
    const moved = { ...draft, startDate, startTime };
    if (draft.allDay) {
        const shift = (toClock(startDate, "00:00") - toClock(draft.startDate, "00:00")) / DAY_MS;
        return { ...moved, endDate: addDays(draft.endDate, shift) };
    }
    const shift = toClock(startDate, startTime) - toClock(draft.startDate, draft.startTime);
    const end = fromClock(toClock(draft.endDate, draft.endTime) + shift);
    return { ...moved, endDate: end.date, endTime: end.time };
}

/** 終日は同じ日でもよいが、時刻ありは終了が後でなければならない */
export function endsBeforeStart(draft: EventDraft): boolean {
    if (draft.allDay) return draft.endDate < draft.startDate;
    return toClock(draft.endDate, draft.endTime) <= toClock(draft.startDate, draft.startTime);
}

export function checkDraft(draft: EventDraft): DraftProblem | null {
    if (!draft.title.trim()) return "title_missing";
    const times = draft.allDay ? "00:00" : null;
    const clocks = [toClock(draft.startDate, times ?? draft.startTime), toClock(draft.endDate, times ?? draft.endTime)];
    if (clocks.some(Number.isNaN)) return "date_missing";
    if (endsBeforeStart(draft)) return "end_before_start";
    // 開始日が規則に合わないと、週末にも 1 回目が入ってしまう
    return draft.repeat === "weekdays" && isWeekend(draft.startDate) ? "starts_on_weekend" : null;
}

/** 終日と時刻ありを切り替えられるよう、使わないほうの項目は null で消す */
function toTimes(draft: EventDraft): Record<string, unknown> {
    if (draft.allDay) {
        // 繰り返しの予定では、終日でもタイムゾーンが必須とされている
        const timeZone = draft.repeat === "none" ? null : draft.timeZone;
        const day = (date: string) => ({ date, dateTime: null, timeZone });
        return { start: day(draft.startDate), end: day(addDays(draft.endDate, 1)) };
    }
    const at = (date: string, time: string) => ({ date: null, dateTime: `${date}T${time}:00`, timeZone: draft.timeZone });
    return { start: at(draft.startDate, draft.startTime), end: at(draft.endDate, draft.endTime) };
}

/** 既定の通知と個別の通知は同時に指定できない */
function toReminders(reminders: Reminder[] | null): Record<string, unknown> {
    return reminders ? { useDefault: false, overrides: normalizeReminders(reminders) } : { useDefault: true };
}

/** Google Calendar API に送る形。終日予定の end は最終日の翌日 */
export function toEventBody(draft: EventDraft): Record<string, unknown> {
    const location = draft.location.trim();
    const description = draft.description.trim();
    return {
        summary: draft.title.trim(),
        ...(location ? { location } : {}),
        ...(description ? { description } : {}),
        ...(draft.colorId ? { colorId: draft.colorId } : {}),
        ...(draft.repeat === "none" ? {} : { recurrence: [REPEAT_RULES[draft.repeat]] }),
        reminders: toReminders(draft.reminders),
        ...toTimes(draft),
    };
}

/** 変えた項目だけを取り出す。触っていない項目を、古い内容で上書きしないため */
export function changedFields(before: EventDraft, after: EventDraft): Record<string, unknown> {
    const changes: Record<string, unknown> = {};
    const differs = (convert: (draft: EventDraft) => unknown) =>
        JSON.stringify(convert(before)) !== JSON.stringify(convert(after));
    if (differs(({ title }) => title.trim())) changes.summary = after.title.trim();
    if (differs(({ location }) => location.trim())) changes.location = after.location.trim();
    if (differs(({ description }) => description.trim())) changes.description = after.description.trim();
    if (differs(({ colorId }) => colorId ?? "")) changes.colorId = after.colorId || null;
    if (differs(({ reminders }) => toReminders(reminders))) {
        // 部分更新では、個別の通知を null で消さないと残る
        changes.reminders = after.reminders ? toReminders(after.reminders) : { useDefault: true, overrides: null };
    }
    return differs(toTimes) ? { ...changes, ...toTimes(after) } : changes;
}

/** 予定の ID を先に決めておくと、同じ内容を送り直しても二重に登録されない */
export function newEventId(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
