import { FuzzySuggestModal, type App } from "obsidian";
import { t } from "./i18n";
import { timeZoneName, timeZones } from "./time-zone";

/** タイムゾーンを、名前か都市の英語名で探して選ぶ */
export class TimeZoneModal extends FuzzySuggestModal<string> {
    private readonly labels = new Map(timeZones().map((zone) => [zone, `${timeZoneName(zone)}${t("（", " (")}${zone.replaceAll("_", " ")}${t("）", ")")}`]));

    constructor(
        app: App,
        private readonly choose: (timeZone: string) => void,
    ) {
        super(app);
        this.setPlaceholder(t("タイムゾーンを検索（例：日本、New York）", "Search time zones (for example, New York)"));
    }

    getItems(): string[] {
        return [...this.labels.keys()];
    }

    getItemText(timeZone: string): string {
        return this.labels.get(timeZone) ?? timeZone;
    }

    onChooseItem(timeZone: string): void {
        this.choose(timeZone);
    }
}
