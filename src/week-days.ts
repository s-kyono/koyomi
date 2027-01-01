import { t } from "./i18n";

/** 日曜日から始まる、曜日の短い名前 */
export function weekDayNames(): string[] {
    return t("日 月 火 水 木 金 土", "Sun Mon Tue Wed Thu Fri Sat").split(" ");
}
