import type { Page } from "@playwright/test";
import { expect, expectGoodLayout, openCalendar, test, type Options } from "./fixtures";

type Say = (ja: string, en: string) => string;
type Screen = [name: string, open: (page: Page, say: Say) => Promise<void>, root: string];

const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).first().click();
const openForm = async (page: Page, say: Say) => {
    await openCalendar(page);
    await press(page, say("予定を追加", "Add event"));
};
const openPanel = (key: string) => async (page: Page, say: Say) => {
    await openForm(page, say);
    await page.locator(`[data-key="${key}"]`).click();
};
const openGym = async (page: Page, say: Say) => {
    await openCalendar(page);
    await page.locator(".gcal-bar").filter({ hasText: say("ジム", "Gym") }).first().click();
};
const fail = (page: Page) => page.evaluate(() => void (window.testApp.failing = true));

const screens: Screen[] = [
    ["月の表示と、選んだ日の予定", openCalendar, ".gcal-calendar"],
    ["月の選択", async (page) => {
        await openCalendar(page);
        await page.locator(".gcal-period").click();
    }, ".gcal-picker"],
    ["ノートに埋め込んだ月", async (page) => {
        await page.evaluate(() => window.testApp.openBlock("gcal-month"));
        await expect(page.locator(".gcal-bar").first()).toBeVisible();
    }, "#app"],
    ["今日と明日", async (page) => {
        await page.evaluate(() => window.testApp.openBlock("gcal"));
        await expect(page.locator(".gcal-event").first()).toBeVisible();
    }, "#app"],
    ["取得の失敗", async (page) => {
        await fail(page);
        await page.evaluate(() => window.testApp.openBlock("gcal"));
        await expect(page.locator(".gcal-error")).toBeVisible();
    }, "#app"],
    ["予定の追加", openForm, ".modal"],
    ["日付の選択", openPanel("startDate"), ".modal"],
    ["時刻の選択", openPanel("endTime"), ".modal"],
    ["色の選択", openPanel("color"), ".modal"],
    ["入力の間違い", async (page, say) => {
        await openForm(page, say);
        await press(page, say("保存", "Save"));
        await expect(page.locator(".gcal-editor-error")).not.toBeEmpty();
    }, ".modal"],
    ["予定の詳細", async (page, say) => {
        await openCalendar(page);
        await page.locator(".gcal-bar").filter({ hasText: say("歯医者", "Dentist") }).click();
    }, ".modal"],
    ["繰り返しの予定の編集", async (page, say) => {
        await openGym(page, say);
        await press(page, say("編集", "Edit"));
    }, ".modal"],
    ["繰り返しの予定の削除", async (page, say) => {
        await openGym(page, say);
        await press(page, say("削除", "Delete"));
    }, ".modal"],
    ["設定（接続済み）", (page) => page.evaluate(() => window.testApp.openSettings()), "#app"],
    ["設定（未接続）", async (page, say) => {
        await page.evaluate(() => window.testApp.openSettings());
        await press(page, say("解除", "Disconnect"));
    }, "#app"],
];

/** 小さい Android、標準と大きい iPhone。Mac は、スマホと同じ詰めた表示になる幅と、広い幅 */
const widths = (phone: Options["phone"]) => (phone ? [360, 375, 430] : [600, 1280]);

for (const [name, open, root] of screens) {
    test(`はみ出しと重なりがない：${name}`, async ({ page, start, say, language, phone }) => {
        await start();
        await open(page, say);
        for (const width of widths(phone)) {
            await test.step(`幅 ${width}`, async () => {
                await page.setViewportSize({ width, height: 800 });
                await expectGoodLayout(page.locator(root), language);
            });
        }
    });
}

test("スマホでは、追加と更新のボタンを押しやすい大きさにする", async ({ start, page, button, phone }) => {
    test.skip(!phone);
    await start();
    await openCalendar(page);
    for (const target of [button("予定を追加", "Add event"), button("予定を更新", "Refresh events")]) {
        const box = (await target.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
});
