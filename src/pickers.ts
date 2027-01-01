import { setIcon } from "obsidian";
import { formatMonth } from "./format";
import { t } from "./i18n";
import { monthDays } from "./month";
import { weekDayNames } from "./week-days";

/** styles.css の .gcal-wheel-item の高さと一致させる */
const WHEEL_ITEM_HEIGHT = 40;
const MINUTE_STEP = 5;

const pad = (value: number) => String(value).padStart(2, "0");

/** 1 か月のカレンダーから日付（YYYY-MM-DD）を選ぶ */
export function addDatePicker(parent: HTMLElement, selected: string, onChange: (date: string) => void): void {
    const [year = 0, month = 1] = selected.split("-").map(Number);
    let shown = new Date(year, month - 1, 1);
    let current = selected;

    const picker = parent.createDiv({ cls: "gcal-date-picker" });
    const header = picker.createDiv({ cls: "gcal-date-picker-header" });
    const move = (icon: string, label: string, months: number) => {
        const button = header.createEl("button", { cls: "clickable-icon", attr: { type: "button", "aria-label": label } });
        setIcon(button, icon);
        button.addEventListener("click", () => {
            shown = new Date(shown.getFullYear(), shown.getMonth() + months, 1);
            render();
        });
    };
    move("chevron-left", t("前の月", "Previous month"), -1);
    const title = header.createSpan({ attr: { "aria-live": "polite" } });
    move("chevron-right", t("次の月", "Next month"), 1);
    const weekDays = picker.createDiv({ cls: "gcal-date-grid gcal-note" });
    for (const name of weekDayNames()) weekDays.createSpan({ text: name });
    const grid = picker.createDiv({ cls: "gcal-date-grid" });

    const render = () => {
        title.setText(formatMonth(shown));
        grid.empty();
        for (const { date, start } of monthDays(shown)) {
            if (start.getMonth() !== shown.getMonth()) {
                grid.createSpan();
                continue;
            }
            const attr = { type: "button", "aria-pressed": String(date === current) };
            const button = grid.createEl("button", { cls: "gcal-date-choice", text: String(start.getDate()), attr });
            button.addEventListener("click", () => {
                grid.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
                button.setAttribute("aria-pressed", "true");
                current = date;
                onChange(date);
            });
        }
    };
    render();
}

/** 回して選ぶ列。中央に来た項目が選ばれる */
function addWheel(parent: HTMLElement, label: string, format: (value: number) => string, values: number[], selected: number, onChange: (value: number) => void): void {
    const wheel = parent.createDiv({ cls: "gcal-wheel", attr: { role: "listbox", tabindex: "0", "aria-label": label } });
    const items = values.map((value, index) => {
        const item = wheel.createDiv({
            cls: "gcal-wheel-item",
            text: format(value),
            attr: { role: "option" },
        });
        item.addEventListener("click", () => wheel.scrollTo({ top: index * WHEEL_ITEM_HEIGHT, behavior: "smooth" }));
        return item;
    });
    let current = -1;
    const select = (index: number) => {
        items[current]?.setAttribute("aria-selected", "false");
        items[index]?.setAttribute("aria-selected", "true");
        current = index;
    };
    select(values.indexOf(selected));
    wheel.scrollTop = current * WHEEL_ITEM_HEIGHT;
    // 止まるのを待つと、回した直後に保存したとき古い時刻が送られるため、回している間も反映する
    wheel.addEventListener("scroll", () => {
        // 別の欄を開くと列は消える。消えた列から届く「位置 0」を、0 時と受け取らない
        if (!wheel.isConnected) return;
        const index = Math.min(values.length - 1, Math.max(0, Math.round(wheel.scrollTop / WHEEL_ITEM_HEIGHT)));
        if (index === current) return;
        select(index);
        onChange(values[index]!);
    });
}

/** 時と分を回して、時刻（HH:mm）を選ぶ */
export function addTimePicker(parent: HTMLElement, selected: string, onChange: (time: string) => void): void {
    let [hour = 0, minute = 0] = selected.split(":").map(Number);
    const hours = Array.from({ length: 24 }, (_, value) => value);
    const steps = Array.from({ length: 60 / MINUTE_STEP }, (_, index) => index * MINUTE_STEP);
    // 10:07 のような登録済みの時刻も、そのまま残せるようにする
    const minutes = [...new Set([...steps, minute])].sort((a, b) => a - b);
    const picker = parent.createDiv({ cls: "gcal-time-picker" });
    const notify = () => onChange(`${pad(hour)}:${pad(minute)}`);
    addWheel(picker, t("時", "Hour"), String, hours, hour, (value) => {
        hour = value;
        notify();
    });
    addWheel(picker, t("分", "Minute"), pad, minutes, minute, (value) => {
        minute = value;
        notify();
    });
}
