import { defineConfig } from "@playwright/test";
import type { Options } from "./fixtures";

const phone = { phone: true, browserName: "webkit", viewport: { width: 375, height: 812 }, hasTouch: true } as const;
const desktop = { phone: false, browserName: "chromium", viewport: { width: 1280, height: 800 } } as const;

/** iPhone の Obsidian は WebKit、Mac は Chromium で動くため、同じ種類のブラウザで検査する */
export default defineConfig<Options>({
    testDir: ".",
    testMatch: "*.ui.ts",
    outputDir: "../../test-results",
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    reporter: "list",
    use: { timezoneId: "Asia/Tokyo", contextOptions: { reducedMotion: "reduce" }, screenshot: "only-on-failure" },
    projects: [
        { name: "スマホ・日本語", use: { ...phone, language: "ja", locale: "ja-JP" } },
        { name: "スマホ・英語", use: { ...phone, language: "en", locale: "en-US" } },
        { name: "Mac・日本語", use: { ...desktop, language: "ja", locale: "ja-JP" } },
        { name: "Mac・英語", use: { ...desktop, language: "en", locale: "en-US" } },
    ],
});
