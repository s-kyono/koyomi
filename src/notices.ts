import { Notice } from "obsidian";

/**
 * 成功の通知。色だけに頼らないよう、チェックマークも付ける。
 * iPhone の OS 標準の通知は CSS が効かないが、独自のクラスがあると Obsidian は画面内に表示する。
 */
export function showSuccess(message: string): void {
    new Notice(`✓ ${message}`).containerEl.addClass("gcal-notice-success");
}
