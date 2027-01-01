import type { MarkdownView } from "obsidian";

const BLOCK_LANGUAGES = new Set(["gcal", "gcal-month"]);
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*(.*)$/;

/**
 * カーソルがこのプラグインのブロックの中にあれば、外の行を返す。
 * 動かす必要がなければ元の行、ブロックのほかに行がなければ null。
 */
export function lineOutsideBlock(lines: readonly string[], cursor: number): number | null {
    let open: { fence: string; language: string; start: number } | null = null;
    for (const [index, line] of lines.entries()) {
        const [, fence = "", info = ""] = FENCE.exec(line) ?? [];
        if (!fence) continue;
        if (!open) {
            if (index > cursor) return cursor;
            open = { fence, language: info.trim(), start: index };
            continue;
        }
        const closes = fence.startsWith(open.fence) && info.trim() === "";
        if (!closes) continue;
        if (cursor >= open.start && cursor <= index) {
            if (!BLOCK_LANGUAGES.has(open.language)) return cursor;
            if (index + 1 < lines.length) return index + 1;
            return open.start > 0 ? open.start - 1 : null;
        }
        open = null;
    }
    return cursor;
}

/**
 * ライブプレビューは、カーソルが触れているブロックを元の文字で見せる。
 * ブロックから始まるノートを開いたときに予定が出るよう、カーソルを外へ移す。
 */
export function moveCursorOutOfBlock(view: MarkdownView): void {
    if (view.getMode() !== "source" || view.getState().source === true) return;
    const { editor } = view;
    if (editor.somethingSelected()) return;
    const { line } = editor.getCursor();
    const target = lineOutsideBlock(editor.getValue().split("\n"), line);
    if (target === null) editor.blur();
    else if (target !== line) editor.setCursor({ line: target, ch: 0 });
}
