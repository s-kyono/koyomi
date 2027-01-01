import type { CalendarEvent } from "./calendar";
import type { Text } from "./i18n";

/** Google カレンダーで予定ごとに選べる色。キーは API の colorId */
export const EVENT_COLORS: Record<string, { name: Text; hex: string }> = {
    "11": { name: ["トマト", "Tomato"], hex: "#d50000" },
    "4": { name: ["フラミンゴ", "Flamingo"], hex: "#e67c73" },
    "6": { name: ["ミカン", "Tangerine"], hex: "#f4511e" },
    "5": { name: ["バナナ", "Banana"], hex: "#f6bf26" },
    "2": { name: ["セージ", "Sage"], hex: "#33b679" },
    "10": { name: ["バジル", "Basil"], hex: "#0b8043" },
    "7": { name: ["ピーコック", "Peacock"], hex: "#039be5" },
    "9": { name: ["ブルーベリー", "Blueberry"], hex: "#3f51b5" },
    "1": { name: ["ラベンダー", "Lavender"], hex: "#7986cb" },
    "3": { name: ["ブドウ", "Grape"], hex: "#8e24aa" },
    "8": { name: ["グラファイト", "Graphite"], hex: "#616161" },
};

function luminance(hex: string): number {
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((index) => {
        const value = parseInt(hex.slice(index, index + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(a: string, b: string): number {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (light + 0.05) / (dark + 0.05);
}

/** 背景の上で読みやすいほうの文字色 */
export function textColorOn(hex: string): string {
    return contrast(hex, "#ffffff") >= contrast(hex, "#111111") ? "#ffffff" : "#111111";
}

/** 予定に付けた色、なければカレンダーの色。どちらも分からなければ空 */
export function eventColor({ colorId, calendar }: CalendarEvent): string {
    return EVENT_COLORS[colorId]?.hex ?? calendar.color;
}

/** 空なら何もせず、CSS の既定（テーマの強調色）を使う */
export function applyColor(element: HTMLElement, hex: string): void {
    if (!hex) return;
    element.style.setProperty("--gcal-color", hex);
    element.style.setProperty("--gcal-on-color", textColorOn(hex));
}
