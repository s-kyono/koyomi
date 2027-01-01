import type { App } from "obsidian";
import { isRecord } from "./http";
import { t } from "./i18n";

/** iPhone の右下にある「＋」。公開された API がないため、使う部分だけを表す */
interface AddButton {
    state: { title: string; menu?: unknown; onClick?: unknown };
    setTitle(title: string): unknown;
    setMenu(menu: unknown): unknown;
    setOnClick(onClick: unknown): unknown;
}

function isAddButton(value: unknown): value is AddButton {
    return (
        isRecord(value) &&
        isRecord(value.state) &&
        typeof value.state.title === "string" &&
        [value.setTitle, value.setMenu, value.setOnClick].every((method) => typeof method === "function")
    );
}

/** Mac や、Obsidian の更新で作りが変わったときは null */
function findAddButton(app: App): AddButton | null {
    const { mobileNavbar } = app as unknown as { mobileNavbar?: unknown };
    if (!isRecord(mobileNavbar) || !isRecord(mobileNavbar.buttons)) return null;
    const buttons = mobileNavbar.buttons as { get?: unknown };
    if (typeof buttons.get !== "function") return null;
    const button: unknown = (buttons as { get: (role: string) => unknown }).get("new-tab");
    return isAddButton(button) ? button : null;
}

/** iPhone の右下の「＋」を、カレンダーを見ている間だけ予定の追加に使う */
export class MobileAddButton {
    private restore: (() => void) | null = null;

    constructor(private readonly app: App) {}

    /** action が null なら、Obsidian 本来の動きに戻す */
    use(action: (() => void) | null): void {
        this.restore?.();
        this.restore = null;
        const button = action && findAddButton(this.app);
        if (!button) return;
        const { title, menu, onClick } = button.state;
        this.restore = () => {
            button.setTitle(title);
            button.setMenu(menu);
            button.setOnClick(onClick);
        };
        button.setTitle(t("予定を追加", "Add event"));
        // メニューがあると、押したときに新規ノートなどの選択肢が開く
        button.setMenu(undefined);
        button.setOnClick(action);
    }
}
