import { expect, openCalendar, test } from "./fixtures";

test.beforeEach(async ({ start, page }) => {
    await start();
    await openCalendar(page);
});

test("予定を追加すると、選んだ日時で Google に送られ、カレンダーに出る", async ({ page, button, event, say, sent }) => {
    await page.locator('[data-date="2027-01-20"]').click();
    await button("予定を追加", "Add event").click();
    await page.locator('[data-key="title"]').fill("Koyomi");
    await page.locator('[data-key="startTime"]').click();
    await page.locator(".gcal-wheel-item").getByText("11", { exact: true }).click();
    await expect(page.locator('[data-key="endTime"]')).toHaveText("12:00");
    await page.locator('[data-key="endDate"]').click();
    await page.locator(".gcal-date-choice").getByText("21", { exact: true }).click();
    await page.locator('[data-key="repeat"]').selectOption("weekly");
    await page.locator('[data-key="reminder0"]').selectOption("popup/10");
    await button("保存", "Save").click();

    await expect(page.locator(".modal")).toHaveCount(0);
    await expect(event("Koyomi", "Koyomi")).toBeVisible();
    await expect(page.locator(".gcal-notice-success")).toContainText(say("追加しました", "Event added"));
    expect(await sent()).toMatchObject([
        {
            method: "POST",
            body: {
                summary: "Koyomi",
                start: { dateTime: "2027-01-20T11:00:00", timeZone: "Asia/Tokyo" },
                end: { dateTime: "2027-01-21T12:00:00", timeZone: "Asia/Tokyo" },
                recurrence: ["RRULE:FREQ=WEEKLY"],
                reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] },
            },
        },
    ]);
});

test("時刻の列が動いている途中で別の欄を開いても、表示と同じ時刻が送られる", async ({ page, button, sent }) => {
    await button("予定を追加", "Add event").click();
    await page.locator('[data-key="title"]').fill("Koyomi");
    await page.locator('[data-key="startTime"]').click();
    // Chromium は、画面から消えた列にも、位置が 0 に戻ったスクロールの通知を送ることがある
    await page.locator(".gcal-wheel").first().evaluate((wheel) => {
        document.querySelector<HTMLElement>('[data-key="endDate"]')!.click();
        wheel.dispatchEvent(new Event("scroll"));
    });
    await expect(page.locator('[data-key="startTime"]')).toHaveText("10:00");
    await button("保存", "Save").click();
    await expect(page.locator(".modal")).toHaveCount(0);
    expect(await sent()).toMatchObject([{ body: { start: { dateTime: "2027-01-13T10:00:00" } } }]);
});

test("別のタイムゾーンを選ぶと、そのタイムゾーンで送られる", async ({ page, button, sent }) => {
    await button("予定を追加", "Add event").click();
    await page.locator('[data-key="title"]').fill("Koyomi");
    await page.locator('[data-key="timeZone"]').click();
    await page.getByRole("button", { name: "America/New York" }).click();
    await button("保存", "Save").click();
    await expect(page.locator(".modal")).toHaveCount(0);
    expect(await sent()).toMatchObject([{ body: { start: { dateTime: "2027-01-13T10:00:00", timeZone: "America/New_York" } } }]);
});

test("タイトルがない予定は、送らずに知らせる", async ({ page, button, sent }) => {
    await button("予定を追加", "Add event").click();
    await button("保存", "Save").click();
    await expect(page.locator(".gcal-editor-error")).not.toBeEmpty();
    expect(await sent()).toEqual([]);
});

test("編集すると、変えた項目だけが送られる", async ({ page, button, event, sent }) => {
    await event("歯医者", "Dentist").click();
    await button("編集", "Edit").click();
    await page.locator('[data-key="title"]').fill("Koyomi");
    await button("保存", "Save").click();
    await expect(event("Koyomi", "Koyomi")).toBeVisible();
    await expect(event("歯医者", "Dentist")).toHaveCount(0);
    expect(await sent()).toEqual([{ method: "PATCH", id: "dentist", body: { summary: "Koyomi" } }]);
});

test("削除は、確認してから行う", async ({ page, button, event, sent }) => {
    await event("歯医者", "Dentist").click();
    await button("削除", "Delete").click();
    await button("やめる", "Cancel").click();
    expect(await sent()).toEqual([]);
    await button("削除", "Delete").click();
    await button("削除する", "Delete").click();
    await expect(page.locator(".modal")).toHaveCount(0);
    await expect(event("歯医者", "Dentist")).toHaveCount(0);
    expect(await sent()).toMatchObject([{ method: "DELETE", id: "dentist" }]);
});

test("繰り返しの予定は、この回だけ、またはすべての回を削除できる", async ({ button, event, sent }) => {
    const gym = event("ジム", "Gym");
    await expect(gym).toHaveCount(2);
    await gym.first().click();
    await button("削除", "Delete").click();
    await button("この回だけ削除", "Delete this").click();
    await expect(gym).toHaveCount(1);
    await gym.click();
    await button("削除", "Delete").click();
    await button("すべての回を削除", "Delete all").click();
    await expect(gym).toHaveCount(0);
    expect(await sent()).toMatchObject([
        { method: "DELETE", id: "gym-1" },
        { method: "DELETE", id: "gym" },
    ]);
});

test("更新ボタンは、回ったあと✓になり、元に戻る", async ({ page, button }) => {
    await button("予定を更新", "Refresh events").click();
    await expect(page.locator(".is-spinning")).toBeVisible();
    await expect(button("更新しました", "Refreshed")).toBeVisible();
    await expect(button("予定を更新", "Refresh events")).toBeVisible();
});

test("更新に失敗すると、前の予定を残したまま知らせる", async ({ page, button, event }) => {
    await page.evaluate(() => void (window.testApp.failing = true));
    await button("予定を更新", "Refresh events").click();
    await expect(page.locator(".gcal-error")).toBeVisible();
    await expect(event("歯医者", "Dentist")).toBeVisible();
});

test("左右のスワイプで月が変わり、縦の動きでは変わらない", async ({ page }) => {
    const swipe = (x: number, y: number) =>
        page.locator('[data-date="2027-01-13"], [data-date="2027-02-10"]').first().evaluate(
            (cell, to) => {
                const fire = (type: string, touches: object[], changedTouches: object[]) =>
                    cell.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches, changedTouches }));
                const from = { clientX: 200, clientY: 200 };
                fire("touchstart", [from], [from]);
                fire("touchend", [], [{ clientX: 200 + to.x, clientY: 200 + to.y }]);
            },
            { x, y },
        );
    const shown = page.locator(".gcal-cell:not(.is-outside)").first();
    await swipe(0, 120);
    await expect(shown).toHaveAttribute("data-date", "2027-01-01");
    await swipe(-120, 5);
    await expect(shown).toHaveAttribute("data-date", "2027-02-01");
    await swipe(120, 5);
    await expect(shown).toHaveAttribute("data-date", "2027-01-01");
});
