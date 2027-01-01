import { test as base, expect, type Locator, type Page } from "@playwright/test";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { TestApp } from "./app";
import { findLayoutProblems } from "./layout";

declare global {
    interface Window {
        testApp: TestApp;
    }
}

/** 暗号の機能が使えるよう https にする。実際には通信しない */
const ORIGIN = "https://koyomi.test";
/** 水曜日。歯医者などの予定がある日 */
export const NOW = "2027-01-13T09:00:00+09:00";
const pathTo = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export interface Options {
    language: "ja" | "en";
    phone: boolean;
}

interface Fixtures {
    /** 日本語と英語から、検査している言語の文言を選ぶ */
    say: (ja: string, en: string) => string;
    /** ページを開く。now は画面の中の時刻 */
    start: (now?: string) => Promise<void>;
    button: (ja: string, en: string) => Locator;
    event: (ja: string, en: string) => Locator;
    sent: () => Promise<TestApp["sent"]>;
}

export const test = base.extend<Options & Fixtures, { files: { script: string; css: string } }>({
    language: ["ja", { option: true }],
    phone: [false, { option: true }],
    files: [
        // eslint-disable-next-line no-empty-pattern -- Playwright は、最初の引数を必ず {} の形で求める
        async ({}, use) => {
            const result = await build({
                entryPoints: [pathTo("app.ts")],
                alias: { obsidian: pathTo("obsidian.ts") },
                bundle: true,
                format: "esm",
                write: false,
            });
            const styles = await Promise.all(["obsidian.css", "../../styles.css"].map((path) => readFile(pathTo(path), "utf8")));
            await use({ script: result.outputFiles[0]!.text, css: styles.join("\n") });
        },
        { scope: "worker" },
    ],
    say: async ({ language }, use) => {
        await use((ja, en) => (language === "ja" ? ja : en));
    },
    start: async ({ page, files, language, phone }, use) => {
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const html = `<!doctype html><html lang="${language}"><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><body class="${phone ? "is-mobile is-phone" : ""}"><div id="app"></div><script type="module" src="/app.js"></script></body></html>`;
        const pages: Record<string, { contentType: string; body: string }> = {
            [`${ORIGIN}/`]: { contentType: "text/html", body: html },
            [`${ORIGIN}/app.css`]: { contentType: "text/css", body: files.css },
            [`${ORIGIN}/app.js`]: { contentType: "text/javascript", body: files.script },
        };
        await page.route("**/*", async (route) => {
            const url = route.request().url();
            const file = pages[url];
            if (file) return route.fulfill(file);
            if (!url.endsWith("/favicon.ico")) errors.push(`予定外の通信: ${url}`);
            return route.abort();
        });
        await use(async (now = NOW) => {
            await page.clock.install({ time: now });
            await page.goto(`${ORIGIN}/`);
            await page.waitForFunction(() => "testApp" in window);
        });
        expect(errors).toEqual([]);
    },
    button: async ({ page, say }, use) => {
        await use((ja, en) => page.getByRole("button", { name: say(ja, en), exact: true }));
    },
    event: async ({ page, say }, use) => {
        await use((ja, en) => page.locator(".gcal-bar").filter({ hasText: say(ja, en) }));
    },
    sent: async ({ page }, use) => {
        await use(() => page.evaluate(() => window.testApp.sent));
    },
});

export async function openCalendar(page: Page): Promise<void> {
    await page.evaluate(() => window.testApp.openCalendar());
    await expect(page.locator(".gcal-bar").first()).toBeVisible();
}

/** はみ出しと重なりがなく、英語の画面に日本語が残っていないことを確かめる */
export async function expectGoodLayout(root: Locator, language: Options["language"]): Promise<void> {
    await expect(root).toBeVisible();
    expect(await root.evaluate(findLayoutProblems)).toEqual([]);
    if (language === "ja") return;
    const words = await root.evaluate((element) => [
        element.textContent,
        ...[...element.querySelectorAll("*")].flatMap((each) => ["aria-label", "placeholder"].map((name) => each.getAttribute(name))),
    ]);
    expect(words.filter((word) => /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(word ?? ""))).toEqual([]);
}

export { expect };
