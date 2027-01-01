import { changedFields, draftFromEvent, toEventBody, type EventDraft } from "./event-draft";
import { AuthError, type GoogleAuth } from "./google-auth";
import { parseReminders, type Reminder } from "./reminders";
import { isTimeZone } from "./time-zone";
import {
    isRecord,
    NetworkError,
    sendWithRetry,
    type HttpClient,
    type HttpRequest,
    type HttpResponse,
    type Sleep,
} from "./http";

const API_URL = "https://www.googleapis.com/calendar/v3";
/** parseEvent が読む項目。ここにない項目は Google から返らない */
const EVENT_FIELDS =
    "id,status,etag,summary,location,description,colorId,htmlLink,eventType,locked,recurringEventId,attendees/responseStatus,reminders,start,end";
const CALENDAR_FIELDS = "nextPageToken,items(id,summary,summaryOverride,primary,selected,backgroundColor,accessRole,defaultReminders)";
const MAX_PAGES = 10;

export type CalendarErrorCode =
    | "forbidden"
    | "rate_limited"
    | "failed"
    | "write_rejected"
    /** 応答を確認できず、登録されたかどうか分からない */
    | "write_uncertain"
    | "change_rejected"
    /** 応答を確認できず、変更や削除ができたかどうか分からない */
    | "change_uncertain"
    /** 表示したあとに、他の端末などで変更されていた */
    | "conflict"
    /** すでに削除されていた */
    | "gone";

export class CalendarError extends Error {
    constructor(readonly code: CalendarErrorCode) {
        super(code);
        this.name = "CalendarError";
    }
}

/** 表示するカレンダー */
export interface CalendarInfo {
    id: string;
    name: string;
    /** #rrggbb。分からないときは空 */
    color: string;
    writable: boolean;
    /** 時刻ありの予定に付く既定の通知。分からないときは null */
    defaultReminders: Reminder[] | null;
}

/** カレンダーの一覧を読む許可がないときに使う */
const PRIMARY: CalendarInfo = { id: "primary", name: "", color: "", writable: true, defaultReminders: null };

export interface CalendarEvent {
    id: string;
    calendar: CalendarInfo;
    /** 内容の版。表示後に変更されたかどうかの確認に使う */
    etag: string;
    /** このプラグインで編集・削除できるか */
    editable: boolean;
    /** 繰り返しの予定の 1 回分なら、元の予定の ID。それ以外は空 */
    seriesId: string;
    title: string;
    location: string;
    /** HTML を含むことがある */
    description: string;
    /** 予定ごとに選んだ色。未設定なら空 */
    colorId: string;
    /** null はカレンダーの既定の通知、空の配列は通知なし */
    reminders: Reminder[] | null;
    /** 登録されたタイムゾーン。終日の予定や、分からないときは空 */
    timeZone: string;
    /** Google カレンダーで開く URL */
    link: string;
    /** 終日予定の start / end は YYYY-MM-DD（end は最終日の翌日）、それ以外は Date */
    time: { allDay: true; start: string; end: string } | { allDay: false; start: Date; end: Date };
}

export interface DayRange {
    /** 端末のタイムゾーンでの YYYY-MM-DD */
    date: string;
    start: Date;
    end: Date;
}

/** 端末のタイムゾーンでの 1 日。夏時間の切り替え日は 23 時間や 25 時間になる */
export function dayRange(now: Date): DayRange {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const pad = (value: number, length = 2) => String(value).padStart(length, "0");
    const date = `${pad(start.getFullYear(), 4)}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
    return { date, start, end };
}

function text(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function parseEvent(value: unknown, calendar: CalendarInfo): CalendarEvent | null {
    if (!isRecord(value) || typeof value.id !== "string" || value.status === "cancelled") return null;
    if (!isRecord(value.start) || !isRecord(value.end)) return null;
    const reminders = isRecord(value.reminders) ? value.reminders : { useDefault: true };
    const timeZone = text(value.start.timeZone);
    const base = {
        id: value.id,
        calendar,
        etag: text(value.etag),
        // 参加者への影響や特別な種類の予定は扱わず、Google カレンダーに任せる
        editable:
            calendar.writable &&
            value.locked !== true &&
            (value.eventType === undefined || value.eventType === "default") &&
            !(Array.isArray(value.attendees) && value.attendees.length > 0),
        seriesId: text(value.recurringEventId),
        title: text(value.summary),
        location: text(value.location),
        description: text(value.description),
        colorId: text(value.colorId),
        reminders: reminders.useDefault === true ? null : parseReminders(reminders.overrides),
        timeZone: isTimeZone(timeZone) ? timeZone : "",
        link: text(value.htmlLink).startsWith("https://") ? text(value.htmlLink) : "",
    };
    if (typeof value.start.date === "string" && typeof value.end.date === "string") {
        return { ...base, time: { allDay: true, start: value.start.date, end: value.end.date } };
    }
    if (typeof value.start.dateTime === "string" && typeof value.end.dateTime === "string") {
        const start = new Date(value.start.dateTime);
        const end = new Date(value.end.dateTime);
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
        return { ...base, time: { allDay: false, start, end } };
    }
    return null;
}

function parseCalendar(value: unknown): CalendarInfo | null {
    if (!isRecord(value) || typeof value.id !== "string" || value.accessRole === "freeBusyReader") return null;
    // Google カレンダーの画面で表示しているものに合わせる
    if (value.selected !== true && value.primary !== true) return null;
    const color = text(value.backgroundColor);
    return {
        id: value.id,
        name: text(value.summaryOverride) || text(value.summary),
        color: /^#[0-9a-f]{6}$/i.test(color) ? color : "",
        writable: value.accessRole === "owner" || value.accessRole === "writer",
        defaultReminders: parseReminders(value.defaultReminders),
    };
}

function startTime({ time }: CalendarEvent): number {
    return time.allDay ? -Infinity : time.start.getTime();
}

/** 終日を先に、あとは開始の早い順 */
function compareEvents(a: CalendarEvent, b: CalendarEvent): number {
    const [first, second] = [startTime(a), startTime(b)];
    return first === second ? 0 : first - second;
}

function eventsUrl(calendarId: string, eventId?: string): string {
    const base = `${API_URL}/calendars/${encodeURIComponent(calendarId)}/events`;
    return eventId === undefined ? base : `${base}/${encodeURIComponent(eventId)}`;
}

/** 日をまたぐ予定は、またいだすべての日に含める。終日予定は端末の日付で判定する */
function isOnDay({ time }: CalendarEvent, day: DayRange): boolean {
    if (time.allDay) return time.start <= day.date && day.date < time.end;
    // 開始と終了が同じ予定も、その時刻がある日に含める
    const startsOnDay = day.start <= time.start && time.start < day.end;
    return startsOnDay || (time.start < day.start && day.start < time.end);
}

export class CalendarClient {
    /** 新しい予定の登録先。一覧を読むまでは、色や既定の通知が分からない */
    primary = PRIMARY;

    constructor(
        private readonly http: HttpClient,
        private readonly auth: Pick<GoogleAuth, "getAccessToken" | "refresh" | "canWrite" | "canListCalendars" | "isConnected">,
        private readonly sleep?: Sleep,
    ) {}

    /** 連続した日の予定を 1 回の検索で取得し、日ごとに分けて返す */
    async listDays(days: DayRange[]): Promise<CalendarEvent[][]> {
        const first = days[0];
        const last = days[days.length - 1];
        if (!first || !last) return [];
        const calendars = await this.listCalendars();
        const lists = await Promise.all(
            calendars.map((calendar) => this.listBetween(calendar, first.start, last.end, calendar !== calendars[0])),
        );
        const events = lists.flat().sort(compareEvents);
        return days.map((day) => events.filter((event) => isOnDay(event, day)));
    }

    /** 先頭は必ずメインのカレンダー */
    private async listCalendars(): Promise<CalendarInfo[]> {
        if (!this.auth.canListCalendars()) return [PRIMARY];
        let primary = PRIMARY;
        const others: CalendarInfo[] = [];
        for (const item of await this.listAll(`${API_URL}/users/me/calendarList`, { fields: CALENDAR_FIELDS })) {
            const calendar = parseCalendar(item);
            if (!calendar) continue;
            if (isRecord(item) && item.primary === true) primary = calendar;
            else others.push(calendar);
        }
        this.primary = primary;
        return [primary, ...others];
    }

    private async listBetween(
        calendar: CalendarInfo,
        start: Date,
        end: Date,
        skipIfMissing: boolean,
    ): Promise<CalendarEvent[]> {
        const query = {
            timeMin: start.toISOString(),
            timeMax: end.toISOString(),
            singleEvents: "true",
            orderBy: "startTime",
            fields: `nextPageToken,items(${EVENT_FIELDS})`,
        };
        const items = await this.listAll(eventsUrl(calendar.id), query, skipIfMissing);
        return items.flatMap((item) => parseEvent(item, calendar) ?? []);
    }

    /** 全ページを取得する。skipIfMissing なら、公開が終わったカレンダーなどの 404 を空として扱う */
    private async listAll(url: string, params: Record<string, string>, skipIfMissing = false): Promise<unknown[]> {
        const items: unknown[] = [];
        const query = new URLSearchParams({ ...params, maxResults: "250" });
        for (let page = 0; page < MAX_PAGES; page++) {
            const response = await this.send({ url: `${url}?${query.toString()}` });
            if (skipIfMissing && response.status === 404) return [];
            if (response.status !== 200 || !isRecord(response.json)) throw this.toError(response);
            if (Array.isArray(response.json.items)) items.push(...(response.json.items as unknown[]));
            const next: unknown = response.json.nextPageToken;
            if (typeof next !== "string" || !next) return items;
            query.set("pageToken", next);
        }
        // 途中までの結果を「全件」に見せない
        throw new CalendarError("failed");
    }

    /** 予定を登録する。同じ id で送り直しても、予定は 1 件しか作られない */
    async createEvent(id: string, draft: EventDraft): Promise<void> {
        this.requireWrite();
        let response: HttpResponse;
        try {
            response = await this.send({
                url: eventsUrl(PRIMARY.id),
                method: "POST",
                contentType: "application/json",
                body: JSON.stringify({ id, ...toEventBody(draft) }),
            });
        } catch (error) {
            throw error instanceof NetworkError ? new CalendarError("write_uncertain") : error;
        }
        // 409 は、応答が届かなかった前回の送信で登録済みだったことを表す
        if (response.status === 200 || response.status === 409) return;
        const uncertain = response.status === 429 || response.status >= 500;
        throw new CalendarError(uncertain ? "write_uncertain" : "write_rejected");
    }

    /**
     * 変えた項目だけを送る。表示後に他で変更されていたら、上書きせず conflict にする。
     * 応答が途切れたあとに呼び直した場合は、反映済みなら成功として扱う。
     */
    async updateEvent(event: CalendarEvent, draft: EventDraft): Promise<void> {
        this.requireWrite();
        const changes = changedFields(draftFromEvent(event), draft);
        if (Object.keys(changes).length === 0) return;
        if (await this.isApplied(event, draft)) return;
        const response = await this.sendChange({
            url: eventsUrl(event.calendar.id, event.id),
            method: "PATCH",
            headers: { "If-Match": event.etag },
            contentType: "application/json",
            body: JSON.stringify(changes),
        });
        if (response.status === 200) return;
        if (response.status === 412 && (await this.isApplied(event, draft))) return;
        throw this.toChangeError(response);
    }

    /** 予定を削除する。繰り返しの予定では、その回だけを削除する */
    async deleteEvent(event: CalendarEvent): Promise<void> {
        this.requireWrite();
        const response = await this.sendChange({
            url: eventsUrl(event.calendar.id, event.id),
            method: "DELETE",
            headers: { "If-Match": event.etag },
        });
        if (response.status === 200 || response.status === 204) return;
        // 応答が途切れた前回の送信や、他の端末ですでに削除されていた
        if (response.status === 404 || response.status === 410) return;
        if (response.status === 412 && (await this.getCurrent(event)) === null) return;
        throw this.toChangeError(response);
    }

    /** 繰り返しの予定を、すべての回まとめて削除する */
    async deleteSeries(event: CalendarEvent): Promise<void> {
        this.requireWrite();
        const series = await this.getCurrent({ ...event, id: event.seriesId });
        if (!series) return;
        if (!series.editable) throw new CalendarError("change_rejected");
        await this.deleteEvent(series);
    }

    /** 今の内容が draft と同じなら true。元の版から別の内容に変わっていれば conflict */
    private async isApplied(event: CalendarEvent, draft: EventDraft): Promise<boolean> {
        const current = await this.getCurrent(event);
        if (!current) throw new CalendarError("gone");
        if (Object.keys(changedFields(draftFromEvent(current), draft)).length === 0) return true;
        if (current.etag !== event.etag) throw new CalendarError("conflict");
        return false;
    }

    /** 削除されていれば null */
    private async getCurrent(event: CalendarEvent): Promise<CalendarEvent | null> {
        const query = new URLSearchParams({ fields: EVENT_FIELDS });
        const response = await this.sendChange({
            url: `${eventsUrl(event.calendar.id, event.id)}?${query.toString()}`,
        });
        if (response.status === 404 || response.status === 410) return null;
        if (response.status !== 200) throw this.toChangeError(response);
        return parseEvent(response.json, event.calendar);
    }

    private requireWrite(): void {
        if (this.auth.isConnected() && !this.auth.canWrite()) throw new AuthError("write_not_allowed");
    }

    private async sendChange(request: HttpRequest): Promise<HttpResponse> {
        try {
            return await this.send(request);
        } catch (error) {
            throw error instanceof NetworkError ? new CalendarError("change_uncertain") : error;
        }
    }

    private toChangeError({ status }: HttpResponse): CalendarError {
        if (status === 404 || status === 410) return new CalendarError("gone");
        if (status === 412) return new CalendarError("conflict");
        return new CalendarError(status === 429 || status >= 500 ? "change_uncertain" : "change_rejected");
    }

    private async send(request: HttpRequest): Promise<HttpResponse> {
        const send = (token: string) =>
            sendWithRetry(this.http, { ...request, headers: { ...request.headers, Authorization: `Bearer ${token}` } }, this.sleep);
        const response = await send(await this.auth.getAccessToken());
        // 期限前に無効化されていた場合に備え、1 回だけ更新してやり直す
        return response.status === 401 ? send(await this.auth.refresh()) : response;
    }

    private toError(response: HttpResponse): CalendarError {
        if (response.status === 429) return new CalendarError("rate_limited");
        if (response.status === 403) return new CalendarError("forbidden");
        return new CalendarError("failed");
    }
}
