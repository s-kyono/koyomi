/** 画面の検査で開くページ。偽の Google カレンダーにつないで、プラグインをそのまま動かす */
import type { App, PluginManifest } from "obsidian";
import { CALENDAR_VIEW } from "../../src/calendar-view";
import type { HttpRequest } from "../../src/http";
import KoyomiPlugin from "../../src/main";
import { onlyRequested } from "../helpers";
import { setRequestHandler, type Plugin } from "./obsidian";

type Item = Record<string, unknown> & { id: string };

export interface TestApp {
    /** 予定の追加・変更・削除で送った内容 */
    sent: { method: string; id: string; body: Record<string, unknown> | null }[];
    /** true の間、Google からエラーを返す */
    failing: boolean;
    openCalendar(): Promise<void>;
    openBlock(language: "gcal" | "gcal-month"): void;
    openSettings(): void;
}

const english = document.documentElement.lang === "en";
const text = (ja: string, en: string) => (english ? en : ja);

const timed = (id: string, summary: string, start: string, end: string, more = {}): Item => ({
    id,
    etag: '"1"',
    summary,
    start: { dateTime: `${start}:00+09:00` },
    end: { dateTime: `${end}:00+09:00` },
    ...more,
});
const allDay = (id: string, summary: string, start: string, end: string, more = {}): Item => ({
    id,
    etag: '"1"',
    summary,
    start: { date: start },
    end: { date: end },
    ...more,
});

const calendars: Item[] = [
    {
        id: "me",
        summary: text("自分", "Personal"),
        primary: true,
        selected: true,
        backgroundColor: "#d50000",
        accessRole: "owner",
        defaultReminders: [{ method: "popup", minutes: 30 }],
    },
    { id: "holidays", summary: text("日本の祝日", "Holidays"), selected: true, backgroundColor: "#0b8043", accessRole: "reader" },
];
const events: Record<string, Item[]> = {
    holidays: [
        allDay("new-year", text("元日", "New Year's Day"), "2027-01-01", "2027-01-02"),
        allDay("adults", text("成人の日", "Coming of Age Day"), "2027-01-11", "2027-01-12"),
    ],
    me: [
        allDay("trip", text("出張", "Business trip"), "2027-01-12", "2027-01-15", { colorId: "7" }),
        timed("dentist", text("歯医者", "Dentist"), "2027-01-13T10:00", "2027-01-13T11:00", {
            colorId: "5",
            location: text("駅前クリニック", "Station Clinic"),
            description: text("保険証を持参", "Bring the insurance card"),
            htmlLink: "https://www.google.com/calendar/event?eid=x",
        }),
        timed("meeting", text("とても長い名前の打ち合わせと、そのあとの懇親会", "A very long meeting name followed by dinner"), "2027-01-13T13:00", "2027-01-13T14:00"),
        timed("call", text("電話", "Call"), "2027-01-13T15:00", "2027-01-13T15:30"),
        timed("night", text("夜行バス", "Night bus"), "2027-01-13T23:00", "2027-01-14T06:00"),
        timed("gym-1", text("ジム", "Gym"), "2027-01-21T19:00", "2027-01-21T20:00", { recurringEventId: "gym" }),
        timed("gym-2", text("ジム", "Gym"), "2027-01-28T19:00", "2027-01-28T20:00", { recurringEventId: "gym" }),
        timed("gym", text("ジム", "Gym"), "2025-01-23T19:00", "2025-01-23T20:00"),
    ],
};
events.primary = events.me!;

const sent: TestApp["sent"] = [];
const reply = (status: number, json?: unknown) => ({ status, text: json === undefined ? "" : JSON.stringify(json) });

setRequestHandler((request: HttpRequest) => {
    if (testApp.failing) return reply(403);
    const url = new URL(request.url);
    if (url.pathname.endsWith("/calendarList")) return reply(200, { items: calendars.map((item) => onlyRequested(request, item)) });
    const [calendarId = "", id = ""] = url.pathname.split("/calendars/")[1]!.split("/events").map((part) => decodeURIComponent(part.replace("/", "")));
    const list = events[calendarId]!;
    const body = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : null;
    if (request.method) sent.push({ method: request.method, id: id || String(body?.id), body });
    if (request.method === "POST") {
        list.push({ etag: '"1"', ...body } as unknown as Item);
        return reply(200, {});
    }
    if (!id) return reply(200, { items: list.map((item) => onlyRequested(request, item)) });
    const event = list.find((item) => item.id === id);
    if (!event) return reply(410);
    const expected = request.headers?.["If-Match"];
    if (expected && expected !== event.etag) return reply(412);
    if (request.method === "PATCH") Object.assign(event, body, { etag: '"2"' });
    if (request.method === "DELETE") {
        // 元の予定を消すと、すべての回が消える
        const rest = list.filter((item) => item !== event && item.recurringEventId !== id);
        list.splice(0, list.length, ...rest);
        return reply(204);
    }
    return reply(200, onlyRequested(request, event));
});

const secrets = new Map([
    ["gcal-dashboard-client-secret", "test-secret"],
    [
        "gcal-dashboard-tokens",
        JSON.stringify({
            accessToken: "test-access",
            refreshToken: "test-refresh",
            expiresAt: Date.now() + 30 * 86_400_000,
            lastUsedAt: Date.now(),
            canWrite: true,
            canListCalendars: true,
        }),
    ],
]);

const host = document.querySelector<HTMLElement>("#app")!;
const app = {
    secretStorage: {
        getSecret: (key: string) => secrets.get(key) ?? null,
        setSecret: (key: string, value: string) => secrets.set(key, value),
    },
    workspace: {
        layoutReady: true,
        on: () => ({}),
        onLayoutReady: () => {},
        getActiveViewOfType: () => null,
        getLeavesOfType: () => [],
    },
} as unknown as App;

// 実行時は obsidian.ts の Plugin を継承している
const plugin = new KoyomiPlugin(app, {} as PluginManifest);
const shim = plugin as unknown as Plugin;

const testApp: TestApp = {
    sent,
    failing: false,
    openCalendar: () => shim.views.get(CALENDAR_VIEW)!({ containerEl: host }).onOpen(),
    openBlock(language) {
        shim.blocks.get(language)!("", host, { sourcePath: "test.md", addChild: (child) => child.load() });
    },
    openSettings() {
        const tab = shim.settingTabs[0]!;
        host.replaceChildren(tab.containerEl);
        tab.update();
    },
};
Object.assign(window, { testApp });
await plugin.onload();
