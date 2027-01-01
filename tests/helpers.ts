import type { HttpClient, HttpRequest, HttpResponse } from "../src/http";
import type { CalendarEvent } from "../src/calendar";
import type { SecretStore } from "../src/google-auth";

export class MemorySecrets implements SecretStore {
    readonly data = new Map<string, string>();
    get(key: string): string | null {
        return this.data.get(key) ?? null;
    }
    set(key: string, value: string): void {
        this.data.set(key, value);
    }
}

type Reply = HttpResponse | Error | ((request: HttpRequest) => HttpResponse | Promise<HttpResponse>);

/** 用意した応答を順番に返し、送られたリクエストを記録する。余分な送信は失敗させる */
export function fakeHttp(...replies: Reply[]): { http: HttpClient; requests: HttpRequest[] } {
    const requests: HttpRequest[] = [];
    const http: HttpClient = async (request) => {
        requests.push(request);
        const reply = replies.shift();
        if (!reply) throw new Error(`unexpected request: ${request.url}`);
        if (reply instanceof Error) throw reply;
        return typeof reply === "function" ? reply(request) : reply;
    };
    return { http, requests };
}

export const noSleep = (): Promise<void> => Promise.resolve();

export function ok(json: unknown): HttpResponse {
    return { status: 200, json };
}

export function makeEvent(values: Pick<CalendarEvent, "id" | "time"> & Partial<CalendarEvent>): CalendarEvent {
    return {
        title: values.id,
        calendar: { id: "primary", name: "", color: "", writable: true, defaultReminders: null },
        etag: '"1"',
        editable: true,
        seriesId: "",
        location: "",
        description: "",
        colorId: "",
        reminders: null,
        timeZone: "",
        link: "",
        ...values,
    };
}

/** Google と同じように、fields で頼んだ項目だけを返す */
export function onlyRequested(request: HttpRequest, item: Record<string, unknown>): Record<string, unknown> {
    const fields = new URL(request.url).searchParams.get("fields") ?? "";
    const names = (/items\((.*)\)/.exec(fields)?.[1] ?? fields).split(",").map((name) => name.split("/")[0]);
    return Object.fromEntries(Object.entries(item).filter(([name]) => names.includes(name)));
}
