import { Modal, Setting, type App, type ButtonComponent } from "obsidian";
import type { CalendarEvent } from "./calendar";
import { applyColor, eventColor } from "./colors";
import { draftFromEvent } from "./event-draft";
import { draftLabel } from "./format";
import { plainText } from "./html";
import { messageFor } from "./messages";
import { reminderLabel } from "./reminders";
import { localTimeZone } from "./time-zone";

interface DetailActions {
    edit: () => void;
    remove: () => Promise<void>;
    removeSeries: () => Promise<void>;
}

/** 予定の詳細。編集と削除の入口 */
export class EventDetailModal extends Modal {
    constructor(
        app: App,
        private readonly event: CalendarEvent,
        private readonly handlers: DetailActions,
    ) {
        super(app);
    }

    onOpen(): void {
        this.renderDetail();
    }

    private renderDetail(): void {
        const { contentEl, event } = this;
        contentEl.empty();
        this.renderSummary();
        this.addRow("場所", event.location);
        this.addRow("通知", (event.reminders ?? []).map((reminder) => reminderLabel(reminder, event.time.allDay)).join("、"));
        this.addRow("メモ", plainText(event.description));
        this.addRow("カレンダー", event.calendar.name);

        if (event.editable) {
            new Setting(contentEl)
                .addButton((button) => button.setButtonText("削除").onClick(() => this.renderConfirm()))
                .addButton((button) =>
                    button
                        .setButtonText("編集")
                        .setCta()
                        .onClick(() => {
                            this.close();
                            this.handlers.edit();
                        }),
                );
        } else {
            contentEl.createDiv({ cls: "gcal-note", text: "この予定の変更は、Googleカレンダーで行ってください。" });
        }
        if (event.link) {
            new Setting(contentEl).addButton((button) =>
                button.setButtonText("Googleカレンダーで開く").onClick(() => window.open(event.link)),
            );
        }
    }

    private renderSummary(): void {
        const { contentEl, event } = this;
        this.setTitle(event.title || "（タイトルなし）");
        const time = contentEl.createDiv({ cls: "gcal-detail-time" });
        applyColor(time.createSpan({ cls: "gcal-dot" }), eventColor(event));
        time.createSpan({ text: draftLabel(draftFromEvent(event, localTimeZone())) });
    }

    private renderConfirm(): void {
        const { contentEl, event, handlers } = this;
        contentEl.empty();
        this.renderSummary();
        const question = event.seriesId
            ? "繰り返しの予定です。どちらを削除しますか？「すべての回」は、過去の回も消えます。"
            : "この予定を、Googleカレンダーから削除しますか？";
        contentEl.createDiv({ cls: "gcal-detail-row", text: question });
        const errorEl = contentEl.createDiv({ cls: "gcal-error", attr: { role: "alert" } });
        const buttons: ButtonComponent[] = [];
        const setting = new Setting(contentEl).addButton((button) => {
            buttons.push(button.setButtonText("やめる").onClick(() => this.renderDetail()));
        });
        const addRemove = (label: string, remove: () => Promise<void>) =>
            setting.addButton((button) => {
                buttons.push(button.setButtonText(label).setClass("mod-warning"));
                button.onClick(async () => {
                    errorEl.empty();
                    for (const each of buttons) each.setDisabled(true);
                    button.setButtonText("削除中…");
                    try {
                        await remove();
                        this.close();
                    } catch (error) {
                        errorEl.setText(messageFor(error));
                        for (const each of buttons) each.setDisabled(false);
                        button.setButtonText(label);
                    }
                });
            });
        addRemove(event.seriesId ? "この回だけ削除" : "削除する", () => handlers.remove());
        if (event.seriesId) addRemove("すべての回を削除", () => handlers.removeSeries());
    }

    private addRow(name: string, text: string): void {
        if (!text) return;
        const row = this.contentEl.createDiv({ cls: "gcal-detail-row" });
        row.createDiv({ cls: "gcal-note", text: name });
        row.createDiv({ cls: "gcal-detail-text", text });
    }
}
