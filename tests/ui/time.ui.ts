import { expect, openCalendar, test } from "./fixtures";

const today = ".gcal-cell.is-today";

test("開いたまま日付が変わると、「今日」が新しい日になる", async ({ start, page }) => {
    await start("2027-01-13T23:59:30+09:00");
    await openCalendar(page);
    await expect(page.locator(today)).toHaveAttribute("data-date", "2027-01-13");
    await page.clock.fastForward("01:00");
    await expect(page.locator(today)).toHaveAttribute("data-date", "2027-01-14");
});

test.describe("開いたままタイムゾーンが変わったとき", () => {
    // Playwright がタイムゾーンを固定していると、途中で切り替えられない
    // eslint-disable-next-line no-empty-pattern -- Playwright は、最初の引数を必ず {} の形で求める
    test.use({ timezoneId: async ({}, use) => use(undefined) });

    test("今日・時刻・終日の予定が、移動先に合う", async ({ start, page, event, browserName }) => {
        test.skip(browserName !== "chromium", "開いたまま切り替えられるのは Chromium だけ");
        const session = await page.context().newCDPSession(page);
        const moveTo = async (timezoneId: string) => {
            await session.send("Emulation.setTimezoneOverride", { timezoneId: "" });
            await session.send("Emulation.setTimezoneOverride", { timezoneId });
        };
        const dentist = event("歯医者", "Dentist");
        const column = (date: string) => page.locator(`[data-date="${date}"]`).evaluate((cell) => (cell as HTMLElement).style.gridColumn);
        const expectShown = async (date: string, dentistDate: string, time: string) => {
            await expect(page.locator(today)).toHaveAttribute("data-date", date);
            await expect(dentist).toContainText(time);
            await expect(dentist).toHaveAttribute("style", new RegExp(`grid-(area|column):[^;]*\\b${await column(dentistDate)}\\b`));
            await expect(event("成人の日", "Coming of Age Day")).toHaveAttribute("style", new RegExp(`grid-(area|column):[^;]*\\b${await column("2027-01-11")}\\b`));
        };

        await moveTo("Asia/Tokyo");
        await start();
        await openCalendar(page);
        await expectShown("2027-01-13", "2027-01-13", "10:00");
        await moveTo("America/Los_Angeles");
        await page.clock.fastForward("01:01");
        await expectShown("2027-01-12", "2027-01-12", "17:00");
        await moveTo("Asia/Tokyo");
        await page.clock.fastForward("01:01");
        await expectShown("2027-01-13", "2027-01-13", "10:00");
    });
});
