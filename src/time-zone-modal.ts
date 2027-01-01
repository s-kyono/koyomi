import { FuzzySuggestModal, type App } from "obsidian";
import { timeZoneName, timeZones } from "./time-zone";

/** タイムゾーンを、名前か都市の英語名で探して選ぶ */
export class TimeZoneModal extends FuzzySuggestModal<string> {
    private readonly labels = new Map(timeZones().map((zone) => [zone, `${timeZoneName(zone)}（${zone.replaceAll("_", " ")}）`]));

    constructor(
        app: App,
        private readonly choose: (timeZone: string) => void,
    ) {
        super(app);
        this.setPlaceholder("タイムゾーンを検索（例：日本、New York）");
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
