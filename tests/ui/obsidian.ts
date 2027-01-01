/**
 * 画面の検査で使う、Obsidian の代わり。プラグインが使う部分だけを、同じ要素とクラス名で作る。
 * 本物の Obsidian の動きは、ここでは確かめられない。
 */
import type { HttpRequest } from "../../src/http";

interface ElementOptions {
    cls?: string;
    text?: string;
    value?: string;
    type?: string;
    attr?: Record<string, string>;
}

const extensions = {
    createEl(this: HTMLElement, tag: string, options: ElementOptions = {}): HTMLElement {
        const element = document.createElement(tag);
        if (options.cls) element.className = options.cls;
        if (options.text !== undefined) element.textContent = options.text;
        for (const [name, value] of Object.entries(options.attr ?? {})) element.setAttribute(name, value);
        if (options.type !== undefined) element.setAttribute("type", options.type);
        if (options.value !== undefined) (element as HTMLInputElement).value = options.value;
        this.append(element);
        return element;
    },
    createDiv(this: HTMLElement, options?: ElementOptions) {
        return extensions.createEl.call(this, "div", options);
    },
    createSpan(this: HTMLElement, options?: ElementOptions) {
        return extensions.createEl.call(this, "span", options);
    },
    empty(this: HTMLElement) {
        this.replaceChildren();
    },
    setText(this: HTMLElement, text: string) {
        this.textContent = text;
    },
    addClass(this: HTMLElement, name: string) {
        this.classList.add(name);
    },
    toggleClass(this: HTMLElement, name: string, on: boolean) {
        this.classList.toggle(name, on);
    },
    isShown(this: HTMLElement) {
        return this.isConnected;
    },
};
for (const [name, value] of Object.entries(extensions)) Object.defineProperty(HTMLElement.prototype, name, { value });
Object.defineProperty(HTMLElement.prototype, "doc", { get: () => document });
Object.assign(window, { activeDocument: document });

const create = (parent: HTMLElement, tag: string, options?: ElementOptions) => extensions.createEl.call(parent, tag, options);

export const getLanguage = (): string => document.documentElement.lang;
export const requireApiVersion = (): boolean => true;

/** 大きさだけが本物と同じ、仮のアイコン */
export function setIcon(element: HTMLElement, name: string): void {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "svg-icon");
    svg.setAttribute("data-icon", name);
    element.replaceChildren(svg);
}

let handler: (request: HttpRequest) => { status: number; text: string };
export function setRequestHandler(next: typeof handler): void {
    handler = next;
}
export async function requestUrl(request: HttpRequest): Promise<{ status: number; text: string }> {
    await Promise.resolve();
    return handler(request);
}

export class Notice {
    readonly containerEl: HTMLElement;
    constructor(message: string) {
        this.containerEl = create(document.body, "div", { cls: "notice", text: message });
    }
}

class Component {
    private readonly cleanups: (() => void)[] = [];
    onload(): void {}
    onunload(): void {}
    load(): void {
        this.onload();
    }
    unload(): void {
        this.onunload();
        for (const cleanup of this.cleanups.splice(0)) cleanup();
    }
    register(cleanup: () => void): void {
        this.cleanups.push(cleanup);
    }
    registerEvent(): void {}
    registerInterval(id: number): number {
        this.register(() => window.clearInterval(id));
        return id;
    }
    registerDomEvent(target: EventTarget, type: string, listener: () => void): void {
        target.addEventListener(type, listener);
        this.register(() => target.removeEventListener(type, listener));
    }
    addChild<T extends Component>(child: T): T {
        child.load();
        return child;
    }
    removeChild(child: Component): void {
        child.unload();
    }
}

export class MarkdownRenderChild extends Component {
    constructor(readonly containerEl: HTMLElement) {
        super();
    }
}
export class MarkdownView {}
export class ItemView extends Component {
    readonly contentEl: HTMLElement;
    constructor(leaf: { containerEl: HTMLElement }) {
        super();
        this.contentEl = leaf.containerEl;
    }
}

type BlockProcessor = (source: string, el: HTMLElement, ctx: { sourcePath: string; addChild: (child: Component) => void }) => void;

export class Plugin extends Component {
    readonly views = new Map<string, (leaf: unknown) => { onOpen: () => Promise<void> }>();
    readonly blocks = new Map<string, BlockProcessor>();
    readonly settingTabs: PluginSettingTab[] = [];
    constructor(readonly app: unknown) {
        super();
    }
    loadData(): Promise<unknown> {
        return Promise.resolve(null);
    }
    saveData(): Promise<void> {
        return Promise.resolve();
    }
    addSettingTab(tab: PluginSettingTab): void {
        this.settingTabs.push(tab);
    }
    registerView(type: string, factory: (leaf: unknown) => { onOpen: () => Promise<void> }): void {
        this.views.set(type, factory);
    }
    registerMarkdownCodeBlockProcessor(language: string, processor: BlockProcessor): void {
        this.blocks.set(language, processor);
    }
    registerObsidianProtocolHandler(): void {}
    addCommand(): void {}
    addRibbonIcon(): void {}
}

export class Modal {
    readonly containerEl = create(document.body, "div", { cls: "modal-container" });
    readonly modalEl = create(this.containerEl, "div", { cls: "modal" });
    private readonly headerButtonEl = create(this.modalEl, "div", { cls: "modal-header-button" });
    private readonly titleEl = create(create(this.modalEl, "div", { cls: "modal-header" }), "div", { cls: "modal-title" });
    readonly contentEl = create(this.modalEl, "div", { cls: "modal-content" });
    constructor(readonly app: unknown) {
        this.containerEl.remove();
        this.headerButtonEl.addEventListener("click", () => this.close());
    }
    onOpen(): void {}
    onClose(): void {}
    setTitle(title: string): this {
        this.titleEl.textContent = title;
        return this;
    }
    open(): void {
        document.body.append(this.containerEl);
        this.onOpen();
    }
    close(): void {
        this.containerEl.remove();
        this.onClose();
    }
}

/** 検索はせず、すべての候補をボタンで並べる */
export abstract class FuzzySuggestModal<T> extends Modal {
    abstract getItems(): T[];
    abstract getItemText(item: T): string;
    abstract onChooseItem(item: T): void;
    setPlaceholder(): void {}
    override onOpen(): void {
        for (const item of this.getItems()) {
            create(this.contentEl, "button", { text: this.getItemText(item) }).addEventListener("click", () => {
                this.close();
                this.onChooseItem(item);
            });
        }
    }
}

class Control<E extends HTMLElement> {
    constructor(protected readonly element: E) {}
    setClass(name: string): this {
        this.element.classList.add(name);
        return this;
    }
}
class ButtonControl extends Control<HTMLButtonElement> {
    setButtonText(text: string): this {
        this.element.textContent = text;
        return this;
    }
    setCta(): this {
        return this.setClass("mod-cta");
    }
    setDisabled(disabled: boolean): this {
        this.element.disabled = disabled;
        return this;
    }
    onClick(listener: () => void): this {
        this.element.addEventListener("click", listener);
        return this;
    }
}
class TextControl extends Control<HTMLInputElement> {
    get inputEl(): HTMLInputElement {
        return this.element;
    }
    setValue(value: string): this {
        this.element.value = value;
        return this;
    }
    setPlaceholder(text: string): this {
        this.element.placeholder = text;
        return this;
    }
    onChange(listener: (value: string) => void): this {
        this.element.addEventListener("input", () => listener(this.element.value));
        return this;
    }
}
class ToggleControl extends Control<HTMLInputElement> {
    setValue(value: boolean): this {
        this.element.checked = value;
        return this;
    }
    onChange(listener: (value: boolean) => void): this {
        this.element.addEventListener("change", () => listener(this.element.checked));
        return this;
    }
}

export class Setting {
    readonly settingEl: HTMLElement;
    private readonly infoEl: HTMLElement;
    private readonly controlEl: HTMLElement;
    constructor(parent: HTMLElement) {
        this.settingEl = create(parent, "div", { cls: "setting-item" });
        this.infoEl = create(this.settingEl, "div", { cls: "setting-item-info" });
        this.controlEl = create(this.settingEl, "div", { cls: "setting-item-control" });
    }
    setName(text: string): this {
        create(this.infoEl, "div", { cls: "setting-item-name", text });
        return this;
    }
    setDesc(text: string): this {
        create(this.infoEl, "div", { cls: "setting-item-description", text });
        return this;
    }
    addButton(build: (control: ButtonControl) => unknown): this {
        build(new ButtonControl(create(this.controlEl, "button") as HTMLButtonElement));
        return this;
    }
    addText(build: (control: TextControl) => unknown): this {
        build(new TextControl(create(this.controlEl, "input", { type: "text" }) as HTMLInputElement));
        return this;
    }
    addToggle(build: (control: ToggleControl) => unknown): this {
        build(new ToggleControl(create(this.controlEl, "input", { type: "checkbox" }) as HTMLInputElement));
        return this;
    }
}

interface SettingDefinition {
    name: string;
    desc: string;
    visible?: () => boolean;
    render: (setting: Setting) => unknown;
}

export class PluginSettingTab {
    readonly containerEl = document.createElement("div");
    hide(): void {}
    getSettingDefinitions(): SettingDefinition[] {
        return [];
    }
    update(): void {
        this.containerEl.replaceChildren();
        for (const { name, desc, visible, render } of this.getSettingDefinitions()) {
            if (visible && !visible()) continue;
            const result = render(new Setting(this.containerEl).setName(name).setDesc(desc));
            // 本物は、返した値を片付け用の関数として呼ぶ
            if (result !== undefined) throw new Error(`render returned a value: ${name}`);
        }
    }
}
