import type { MarkdownView } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { lineOutsideBlock, moveCursorOutOfBlock } from "../src/block-cursor";

const lines = (text: string) => text.split("\n");

describe("lineOutsideBlock", () => {
    it("ブロックから始まるノートでは、ブロックの次の行へ移す", () => {
        const note = lines("```gcal\n```\n\n```dataviewjs\nx\n```");
        expect(lineOutsideBlock(note, 0)).toBe(2);
        expect(lineOutsideBlock(note, 1)).toBe(2);
        expect(lineOutsideBlock(lines("```gcal-month\n```\n"), 0)).toBe(2);
    });

    it("後ろに行がなければ前の行へ移し、前にもなければ null を返す", () => {
        expect(lineOutsideBlock(lines("見出し\n```gcal\n```"), 2)).toBe(0);
        expect(lineOutsideBlock(lines("```gcal\n```"), 0)).toBeNull();
    });

    it("ブロックの外、他の言語、閉じていないブロックでは動かさない", () => {
        expect(lineOutsideBlock(lines("本文\n```gcal\n```\n本文"), 0)).toBe(0);
        expect(lineOutsideBlock(lines("本文\n```gcal\n```\n本文"), 3)).toBe(3);
        expect(lineOutsideBlock(lines("```js\nx\n```\n"), 1)).toBe(1);
        expect(lineOutsideBlock(lines("```gcal\n"), 0)).toBe(0);
    });

    it("書き方の例として囲まれたブロックでは動かさない", () => {
        expect(lineOutsideBlock(lines("````markdown\n```gcal\n```\n````\n"), 1)).toBe(1);
    });
});

describe("moveCursorOutOfBlock", () => {
    function view(options: { mode?: string; source?: boolean; selected?: boolean; text?: string }) {
        const editor = {
            somethingSelected: () => options.selected ?? false,
            getCursor: () => ({ line: 0, ch: 0 }),
            getValue: () => options.text ?? "```gcal\n```\n",
            setCursor: vi.fn(),
            blur: vi.fn(),
        };
        const fake = {
            editor,
            getMode: () => options.mode ?? "source",
            getState: () => ({ source: options.source ?? false }),
        };
        moveCursorOutOfBlock(fake as unknown as MarkdownView);
        return editor;
    }

    it("ライブプレビューでは、カーソルをブロックの外へ移す", () => {
        expect(view({}).setCursor).toHaveBeenCalledWith({ line: 2, ch: 0 });
    });

    it("移す先がなければ、編集の状態を外す", () => {
        const editor = view({ text: "```gcal\n```" });
        expect(editor.blur).toHaveBeenCalled();
        expect(editor.setCursor).not.toHaveBeenCalled();
    });

    it.each([{ mode: "preview" }, { source: true }, { selected: true }])("閲覧・ソース表示・選択中は触らない %o", (options) => {
        const editor = view(options);
        expect(editor.setCursor).not.toHaveBeenCalled();
        expect(editor.blur).not.toHaveBeenCalled();
    });
});
