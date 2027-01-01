import { CalendarError, type CalendarErrorCode } from "./calendar";
import type { DraftProblem } from "./event-draft";
import { AuthError, type AuthErrorCode } from "./google-auth";
import { NetworkError } from "./http";

const AUTH_MESSAGES: Record<AuthErrorCode, string> = {
    config_incomplete: "設定でクライアントID・クライアントシークレット・中継ページのURLを入力してください。",
    not_ready: "ログインの準備中です。もう一度押してください。",
    no_pending: "進行中のログインがありません。設定からもう一度接続してください。",
    pending_expired: "ログインの有効時間が過ぎました。もう一度接続してください。",
    state_mismatch: "ログイン情報を照合できませんでした。設定からもう一度接続してください。",
    denied: "Googleで許可されなかったため、接続しませんでした。",
    scope_missing: "カレンダーの利用が許可されていません。もう一度接続し、同意画面でカレンダーにチェックを入れてください。",
    not_connected: "Googleに接続していません。設定から接続してください。",
    write_not_allowed: "予定を変更する許可がまだありません。設定の「再接続」を押して許可してください。",
    session_expired: "Googleのログインが無効になりました。設定からもう一度接続してください。",
    idle_expired: "7日間使われなかったため、接続を解除しました。設定からもう一度接続してください。",
    client_rejected: "クライアントIDかクライアントシークレットが正しくありません。設定を確認してください。",
    redirect_rejected: "中継ページのURLが、Google Cloudに登録したものと一致していません。",
    token_failed: "Googleから正しい応答がありませんでした。時間をおいて試してください。",
};

const CALENDAR_MESSAGES: Record<CalendarErrorCode, string> = {
    forbidden: "予定を取得できませんでした。Google CloudでCalendar APIが有効か確認してください。",
    rate_limited: "Googleへのアクセスが集中しています。少し待ってから更新してください。",
    failed: "予定を取得できませんでした。時間をおいて更新してください。",
    write_rejected: "予定を追加できませんでした。入力内容を確認して、もう一度試してください。",
    write_uncertain:
        "追加できたか確認できませんでした。この画面のまま、もう一度試してください（同じ予定の二重登録を防ぎます）。",
    change_rejected: "変更できませんでした。Googleカレンダーで変更できる予定か確認してください。",
    change_uncertain: "変更できたか確認できませんでした。通信状況を確認して、もう一度試してください。",
    conflict: "この予定は、他の場所で変更されています。画面を閉じて、最新の内容を確認してからやり直してください。",
    gone: "この予定は、すでに削除されています。画面を閉じてください。",
};

/** 送信中に画面を閉じ、そのあと失敗したとき */
export const SAVE_FAILED_AFTER_CLOSE =
    "予定を保存できたか確認できませんでした。Googleカレンダーを確認してから、必要ならやり直してください。";

export const DRAFT_MESSAGES: Record<DraftProblem, string> = {
    title_missing: "タイトルを入力してください。",
    date_missing: "日付と時刻を入力してください。",
    end_before_start: "終了は開始より後にしてください。",
    starts_on_weekend: "「毎週 平日」で繰り返すときは、開始日を月〜金にしてください。",
};

export function messageFor(error: unknown): string {
    if (error instanceof AuthError) return AUTH_MESSAGES[error.code];
    if (error instanceof CalendarError) return CALENDAR_MESSAGES[error.code];
    if (error instanceof NetworkError) return "Googleに接続できませんでした。通信状況を確認してください。";
    return "予期しないエラーが発生しました。";
}
