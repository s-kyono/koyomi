import type { App } from "obsidian";
import { expect, it, vi } from "vitest";
import { MobileAddButton } from "../src/mobile-add-button";

function setup() {
    const original = { title: "新規タブ", menu: { on: "tap" }, onClick: vi.fn() };
    const button = {
        state: { ...original } as Record<string, unknown>,
        setTitle: (title: unknown) => (button.state.title = title),
        setMenu: (menu: unknown) => (button.state.menu = menu),
        setOnClick: (onClick: unknown) => (button.state.onClick = onClick),
    };
    const buttons = { get: (role: string) => (role === "new-tab" ? button : null) };
    return { original, button, app: { mobileNavbar: { buttons } } as unknown as App };
}

it("使っている間だけ予定の追加になり、続けて切り替えても元に戻せる", () => {
    const { original, button, app } = setup();
    const addButton = new MobileAddButton(app);
    const [first, second] = [vi.fn(), vi.fn()];
    addButton.use(first);
    expect(button.state).toEqual({ title: "予定を追加", menu: undefined, onClick: first });
    addButton.use(second);
    expect(button.state.onClick).toBe(second);
    addButton.use(null);
    expect(button.state).toEqual(original);
});

it.each([
    ["Mac", {}],
    ["ボタンがない", { mobileNavbar: { buttons: { get: () => null } } }],
    ["作りが変わった", { mobileNavbar: { buttons: { get: () => ({ state: {} }) } } }],
    ["一覧の形が変わった", { mobileNavbar: { buttons: [] } }],
])("%sときは何もしない", (_name, app) => {
    expect(() => new MobileAddButton(app as unknown as App).use(vi.fn())).not.toThrow();
});
