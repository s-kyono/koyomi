import { Modal, Setting, type App, type ButtonComponent } from "obsidian";
import type { CalendarEvent } from "./calendar";
import { applyColor, eventColor } from "./colors";
import { draftFromEvent } from "./event-draft";
import { draftLabel } from "./format";
import { plainText } from "./html";
import { t } from "./i18n";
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
        this.addRow(t("場所", "Location"), event.location);
        this.addRow(t("通知", "Notifications"), (event.reminders ?? []).map((reminder) => reminderLabel(reminder, event.time.allDay)).join(t("、", ", ")));
        this.addRow(t("メモ", "Notes"), plainText(event.description));
        this.addRow(t("カレンダー", "Calendar"), event.calendar.name);

        if (event.editable) {
            new Setting(contentEl)
                .addButton((button) => button.setButtonText(t("削除", "Delete")).onClick(() => this.renderConfirm()))
                .addButton((button) =>
                    button
                        .setButtonText(t("編集", "Edit"))
                        .setCta()
                        .onClick(() => {
                            this.close();
                            this.handlers.edit();
                        }),
                );
        } else {
            contentEl.createDiv({ cls: "gcal-note", text: t("この予定の変更は、Googleカレンダーで行ってください。", "To change this event, use Google Calendar.") });
        }
        if (event.link) {
            new Setting(contentEl).addButton((button) =>
                button.setButtonText(t("Googleカレンダーで開く", "Open in Google Calendar")).onClick(() => window.open(event.link)),
            );
        }
    }

    private renderSummary(): void {
        const { contentEl, event } = this;
        this.setTitle(event.title || t("（タイトルなし）", "(No title)"));
        const time = contentEl.createDiv({ cls: "gcal-detail-time" });
        applyColor(time.createSpan({ cls: "gcal-dot" }), eventColor(event));
        time.createSpan({ text: draftLabel(draftFromEvent(event, localTimeZone())) });
    }

    private renderConfirm(): void {
        const { contentEl, event, handlers } = this;
        contentEl.empty();
        this.renderSummary();
        const question = event.seriesId
            ? t("繰り返しの予定です。どちらを削除しますか？「すべての回」は、過去の回も消えます。", "This is a repeating event. Which do you want to delete? Deleting all events also removes past ones.")
            : t("この予定を、Googleカレンダーから削除しますか？", "Delete this event from Google Calendar?");
        contentEl.createDiv({ cls: "gcal-detail-row", text: question });
        const errorEl = contentEl.createDiv({ cls: "gcal-error", attr: { role: "alert" } });
        const buttons: ButtonComponent[] = [];
        const setting = new Setting(contentEl).addButton((button) => {
            buttons.push(button.setButtonText(t("やめる", "Cancel")).onClick(() => this.renderDetail()));
        });
        const addRemove = (label: string, remove: () => Promise<void>) =>
            setting.addButton((button) => {
                buttons.push(button.setButtonText(label).setClass("mod-warning"));
                button.onClick(async () => {
                    errorEl.empty();
                    for (const each of buttons) each.setDisabled(true);
                    button.setButtonText(t("削除中…", "Deleting…"));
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
        addRemove(event.seriesId ? t("この回だけ削除", "Delete this") : t("削除する", "Delete"), () => handlers.remove());
        if (event.seriesId) {
            addRemove(t("すべての回を削除", "Delete all"), () => handlers.removeSeries());
            setting.settingEl.addClass("gcal-choices");
        }
    }

    private addRow(name: string, text: string): void {
        if (!text) return;
        const row = this.contentEl.createDiv({ cls: "gcal-detail-row" });
        row.createDiv({ cls: "gcal-note", text: name });
        row.createDiv({ cls: "gcal-detail-text", text });
    }
}
