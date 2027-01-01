/** 日本語と英語の組 */
export type Text = readonly [ja: string, en: string];

let japanese = true;

/** Obsidian の表示言語に合わせる。日本語以外はすべて英語にする */
export function setLanguage(language: string): void {
    japanese = language === "ja" || language.startsWith("ja-");
}

export function t(ja: string, en: string): string {
    return japanese ? ja : en;
}

/**
 * 表示言語に合わせた日付の書式。時刻は、時刻の選択欄とそろえて 24 時間制にする。
 * 書式を作り置きすると、旅行などで端末のタイムゾーンが変わったときに日付がずれるため、毎回作る。
 */
export function dateFormat(ja: Intl.DateTimeFormatOptions, en = ja): (value: Date | number) => string {
    return (value) =>
        japanese
            ? new Intl.DateTimeFormat("ja-JP", ja).format(value)
            : new Intl.DateTimeFormat("en-US", { hourCycle: "h23", ...en }).format(value);
}
