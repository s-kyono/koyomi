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

/** 表示言語に合わせた日付の書式。時刻は、時刻の選択欄とそろえて 24 時間制にする */
export function dateFormat(ja: Intl.DateTimeFormatOptions, en = ja): (value: Date | number) => string {
    const formats = [new Intl.DateTimeFormat("ja-JP", ja), new Intl.DateTimeFormat("en-US", { hourCycle: "h23", ...en })] as const;
    return (value) => formats[japanese ? 0 : 1].format(value);
}
