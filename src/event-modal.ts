import { Modal, Notice, setIcon, type App } from "obsidian";
import { CalendarError, type CalendarInfo } from "./calendar";
import { applyColor, EVENT_COLORS } from "./colors";
import { checkDraft, endsBeforeStart, moveStart, setAllDay, type EventDraft } from "./event-draft";
import { formatDate } from "./format";
import { hasMarkup, plainText } from "./html";
import { DRAFT_MESSAGES, messageFor, SAVE_FAILED_AFTER_CLOSE } from "./messages";
import { addDatePicker, addTimePicker } from "./pickers";
import { repeatChoices, type Repeat } from "./recurrence";
import { MAX_REMINDERS, normalizeReminders, reminderChoices, reminderLabel, type Reminder } from "./reminders";
import { timeZoneName } from "./time-zone";
import { TimeZoneModal } from "./time-zone-modal";

interface EventModalOptions {
    /** 画面の名前。読み上げに使う */
    title: string;
    draft: EventDraft;
    /** 登録先のカレンダー。既定の色と通知の表示に使う */
    calendar: CalendarInfo;
    /** 繰り返しは、新しく登録するときだけ選べる */
    canRepeat: boolean;
    note?: string;
    save: (draft: EventDraft) => Promise<void>;
}

type Panel = "startDate" | "startTime" | "endDate" | "endTime" | "color";
type Choice = [value: string, label: string];

const reminderKey = ({ method, minutes }: Reminder) => `${method}/${minutes}`;

/** 予定を追加・編集する画面 */
export class EventModal extends Modal {
    private draft: EventDraft;
    private formEl!: HTMLElement;
    private errorEl!: HTMLElement;
    private saveEl!: HTMLButtonElement;
    /** 行の下に開いている選択欄 */
    private openPanel: Panel | null = null;
    private locked = false;
    private closed = false;

    constructor(
        app: App,
        private readonly options: EventModalOptions,
    ) {
        super(app);
        this.draft = options.draft;
    }

    onOpen(): void {
        const { modalEl, contentEl } = this;
        modalEl.addClass("gcal-editor");
        modalEl.setAttribute("role", "dialog");
        modalEl.setAttribute("aria-label", this.options.title);
        const bar = contentEl.createDiv({ cls: "gcal-editor-bar" });
        const closeEl = bar.createEl("button", { cls: "gcal-editor-close", attr: { type: "button", "aria-label": "閉じる" } });
        setIcon(closeEl, "x");
        closeEl.addEventListener("click", () => this.close());
        this.saveEl = bar.createEl("button", { cls: "gcal-editor-save mod-cta", text: "保存", attr: { type: "button" } });
        this.saveEl.addEventListener("click", () => void this.submit());
        this.errorEl = contentEl.createDiv({ cls: "gcal-error gcal-editor-error", attr: { role: "alert" } });
        this.formEl = contentEl.createDiv({ cls: "gcal-editor-form" });
        this.renderForm();
    }

    onClose(): void {
        this.closed = true;
        this.contentEl.empty();
    }

    /** 送信中や送り直しのときに、内容を変えられないようにする */
    private lock(locked: boolean): void {
        this.locked = locked;
        this.formEl.inert = locked;
    }

    private update(changes: Partial<EventDraft>): void {
        // 回した勢いで動き続けている時刻が、送信後の内容に混ざらないようにする
        if (!this.locked) this.draft = { ...this.draft, ...changes };
    }

    /** 行の数が変わったときに作り直す。スクロール位置と、キーボードの選択位置は保つ */
    private renderForm(): void {
        const { formEl } = this;
        const { scrollTop } = formEl;
        const focused = formEl.contains(formEl.doc.activeElement) ? formEl.doc.activeElement?.getAttribute("data-key") : null;
        formEl.empty();
        this.addTitle();
        this.addTimes();
        this.addTexts();
        this.addReminders(this.addSection());
        this.addColor(this.addSection());
        formEl.scrollTop = scrollTop;
        if (focused) formEl.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
    }

    private addSection(): HTMLElement {
        return this.formEl.createDiv({ cls: "gcal-editor-section" });
    }

    private addRow(section: HTMLElement, icon?: string): HTMLElement {
        const row = section.createDiv({ cls: "gcal-editor-row" });
        const iconEl = row.createSpan({ cls: "gcal-editor-icon", attr: { "aria-hidden": "true" } });
        if (icon) setIcon(iconEl, icon);
        return row;
    }

    private addButton(row: HTMLElement, key: string, label: string, onClick: () => void): HTMLButtonElement {
        const attr = { type: "button", "aria-label": label, "data-key": key };
        const button = row.createEl("button", { cls: "gcal-editor-button", attr });
        button.addEventListener("click", onClick);
        return button;
    }

    private addSelect(row: HTMLElement, key: string, label: string, choices: Choice[], value: string, onChange: (value: string) => void): HTMLSelectElement {
        const select = row.createEl("select", { cls: "dropdown gcal-editor-select", attr: { "aria-label": label, "data-key": key } });
        for (const [choice, text] of choices) select.createEl("option", { value: choice, text });
        select.value = value;
        select.addEventListener("change", () => onChange(select.value));
        return select;
    }

    private toggle(panel: Panel): void {
        this.openPanel = this.openPanel === panel ? null : panel;
        this.renderForm();
    }

    private addTitle(): void {
        const section = this.addSection();
        const attr = { type: "text", placeholder: "タイトルを追加", "aria-label": "タイトル", "data-key": "title" };
        const input = this.addRow(section).createEl("input", { cls: "gcal-editor-title", value: this.draft.title, attr });
        input.addEventListener("input", () => this.update({ title: input.value }));
        if (this.options.note) this.addRow(section).createDiv({ cls: "gcal-note", text: this.options.note });
    }

    private addTimes(): void {
        const section = this.addSection();
        const { allDay } = this.draft;
        const allDayRow = this.addRow(section, "clock");
        allDayRow.createSpan({ cls: "gcal-editor-label", text: "終日" });
        const attr = { type: "button", role: "switch", "aria-label": "終日", "aria-checked": String(allDay), "data-key": "allDay" };
        allDayRow.createEl("button", { cls: "gcal-switch", attr }).addEventListener("click", () => {
            this.draft = setAllDay(this.draft, !allDay);
            this.openPanel = null;
            this.renderForm();
        });

        const labels: (() => void)[] = [];
        const refresh = () => labels.forEach((refreshLabel) => refreshLabel());
        const setStart = (date: string, time: string) => {
            this.update(moveStart(this.draft, date, time));
            refresh();
        };
        const setEnd = (changes: Partial<EventDraft>) => {
            this.update(changes);
            refresh();
        };
        this.addDateTime(section, labels, "開始", "startDate", "startTime", (change) => {
            const { startDate, startTime } = { ...this.draft, ...change };
            setStart(startDate, startTime);
        });
        this.addDateTime(section, labels, "終了", "endDate", "endTime", setEnd);
        if (!allDay) this.addTimeZone(section);
        if (this.options.canRepeat) this.addRepeat(section, labels);
        refresh();
    }

    private addDateTime<D extends "startDate" | "endDate", T extends "startTime" | "endTime">(
        section: HTMLElement,
        labels: (() => void)[],
        name: string,
        dateKey: D,
        timeKey: T,
        onChange: (change: Partial<EventDraft>) => void,
    ): void {
        const row = this.addRow(section);
        const addPart = (key: D | T, label: string, format: (value: string) => string) => {
            const button = this.addButton(row, key, "", () => this.toggle(key));
            button.setAttribute("aria-expanded", String(this.openPanel === key));
            labels.push(() => {
                const text = format(this.draft[key]);
                button.setText(text);
                button.setAttribute("aria-label", `${name}の${label} ${text}`);
                button.toggleClass("gcal-invalid", name === "終了" && endsBeforeStart(this.draft));
            });
        };
        addPart(dateKey, "日付", (date) => formatDate(new Date(`${date}T00:00`)));
        if (!this.draft.allDay) addPart(timeKey, "時刻", (time) => time.replace(/^0/, ""));
        if (this.openPanel === dateKey) addDatePicker(section, this.draft[dateKey], (date) => onChange({ [dateKey]: date }));
        if (this.openPanel === timeKey) addTimePicker(section, this.draft[timeKey], (time) => onChange({ [timeKey]: time }));
    }

    private addTimeZone(section: HTMLElement): void {
        const button = this.addButton(this.addRow(section, "globe"), "timeZone", "", () =>
            new TimeZoneModal(this.app, (timeZone) => {
                this.update({ timeZone });
                show();
            }).open(),
        );
        const show = () => {
            const name = timeZoneName(this.draft.timeZone);
            button.setText(name);
            button.setAttribute("aria-label", `タイムゾーン ${name}`);
        };
        show();
    }

    private addRepeat(section: HTMLElement, labels: (() => void)[]): void {
        const choices = () => repeatChoices(this.draft.startDate);
        const select = this.addSelect(this.addRow(section, "repeat"), "repeat", "繰り返し", choices(), this.draft.repeat, (value) =>
            this.update({ repeat: value as Repeat }),
        );
        // 「毎週 木曜日」などの表示を、開始日に合わせる
        labels.push(() => choices().forEach(([, text], index) => select.options[index]?.setText(text)));
    }

    private addTexts(): void {
        const location = this.addRow(this.addSection(), "map-pin").createEl("input", {
            cls: "gcal-editor-input",
            value: this.draft.location,
            attr: { type: "text", placeholder: "場所を追加", "aria-label": "場所", "data-key": "location" },
        });
        location.addEventListener("input", () => this.update({ location: location.value }));

        const row = this.addRow(this.addSection(), "align-left");
        if (hasMarkup(this.options.draft.description)) {
            // ここで書き換えると、リンクや太字が失われる
            const body = row.createDiv({ cls: "gcal-editor-label" });
            body.createDiv({ cls: "gcal-detail-text", text: plainText(this.draft.description) });
            body.createDiv({ cls: "gcal-note", text: "書式付きのメモは、Googleカレンダーで編集してください。" });
            return;
        }
        const description = row.createEl("textarea", {
            cls: "gcal-editor-input",
            attr: { rows: "3", placeholder: "メモを追加", "aria-label": "メモ", "data-key": "description" },
        });
        description.value = this.draft.description;
        description.addEventListener("input", () => this.update({ description: description.value }));
    }

    private addReminders(section: HTMLElement): void {
        const { allDay, reminders } = this.draft;
        const current = reminders ?? [];
        const popups = reminderChoices(allDay).map((minutes) => ({ method: "popup", minutes }));
        const all = new Map(normalizeReminders([...popups, ...current]).map((reminder) => [reminderKey(reminder), reminder]));
        const set = (next: Reminder[] | null) => {
            this.update({ reminders: next });
            this.renderForm();
        };
        /** すでに選んだ通知は、ほかの行の選択肢から除く */
        const choicesFor = (own?: Reminder): Choice[] =>
            [...all.values()]
                .filter((reminder) => reminder === all.get(own ? reminderKey(own) : "") || !current.some((used) => reminderKey(used) === reminderKey(reminder)))
                .map((reminder) => [reminderKey(reminder), reminderLabel(reminder, allDay)]);

        const rows: (Reminder | undefined)[] = current.length > 0 ? current : [undefined];
        rows.forEach((reminder, index) => {
            const choices: Choice[] = [
                ...(index === 0 ? [["default", this.defaultReminderLabel()] as Choice] : []),
                ["none", current.length > 1 ? "この通知を削除" : "通知なし"],
                ...choicesFor(reminder),
            ];
            const value = reminder ? reminderKey(reminder) : reminders ? "none" : "default";
            const label = `通知 ${index + 1}`;
            this.addSelect(this.addRow(section, index === 0 ? "bell" : undefined), `reminder${index}`, label, choices, value, (chosen) => {
                if (chosen === "default") return set(null);
                const next = all.get(chosen);
                set([...current.slice(0, index), ...(next ? [next] : []), ...current.slice(index + 1)]);
            });
        });
        if (current.length === 0 || current.length >= MAX_REMINDERS) return;
        const choices: Choice[] = [["", "別の通知を追加"], ...choicesFor()];
        this.addSelect(this.addRow(section), "addReminder", "別の通知を追加", choices, "", (chosen) => {
            const next = all.get(chosen);
            if (next) set([...current, next]);
        }).addClass("is-placeholder");
    }

    /** 終日の予定の既定の通知は、Google から取得できない */
    private defaultReminderLabel(): string {
        const { defaultReminders } = this.options.calendar;
        if (this.draft.allDay || !defaultReminders) return "既定の通知";
        const labels = defaultReminders.map((reminder) => reminderLabel(reminder, false));
        return `既定の通知（${labels.join("、") || "なし"}）`;
    }

    private addColor(section: HTMLElement): void {
        const choices: Choice[] = [["", "既定の色"], ...Object.entries(EVENT_COLORS).map(([id, { name }]): Choice => [id, name])];
        const hexOf = (id: string) => EVENT_COLORS[id]?.hex ?? this.options.calendar.color;
        const selected = this.draft.colorId ?? "";
        const name = choices.find(([id]) => id === selected)?.[1] ?? "既定の色";
        const row = this.addRow(section);
        applyColor(row.querySelector<HTMLElement>(".gcal-editor-icon")!.createSpan({ cls: "gcal-editor-swatch" }), hexOf(selected));
        const button = this.addButton(row, "color", `色 ${name}`, () => this.toggle("color"));
        button.setText(name);
        button.setAttribute("aria-expanded", String(this.openPanel === "color"));
        if (this.openPanel !== "color") return;
        const colors = section.createDiv({ cls: "gcal-colors" });
        for (const [id, label] of choices) {
            const attr = { type: "button", "aria-label": label, "aria-pressed": String(id === selected) };
            const swatch = colors.createEl("button", { cls: "gcal-color", attr });
            applyColor(swatch, hexOf(id));
            swatch.addEventListener("click", () => {
                this.update({ colorId: id });
                this.toggle("color");
            });
        }
    }

    private async submit(): Promise<void> {
        const problem = checkDraft(this.draft);
        if (problem) {
            this.errorEl.setText(DRAFT_MESSAGES[problem]);
            return;
        }
        this.errorEl.empty();
        this.lock(true);
        this.saveEl.disabled = true;
        this.saveEl.setText("保存中…");
        try {
            await this.options.save(this.draft);
            this.close();
        } catch (error) {
            if (this.closed) {
                new Notice(SAVE_FAILED_AFTER_CLOSE);
                return;
            }
            this.errorEl.setText(messageFor(error));
            // 反映済みかもしれないときは内容を固定し、同じ予定の送り直しだけを許す
            const uncertain =
                error instanceof CalendarError && (error.code === "write_uncertain" || error.code === "change_uncertain");
            this.lock(uncertain);
            this.saveEl.disabled = false;
            this.saveEl.setText(uncertain ? "もう一度試す" : "保存");
        }
    }
}
