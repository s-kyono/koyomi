import { CalendarError, type CalendarErrorCode } from "./calendar";
import type { DraftProblem } from "./event-draft";
import { AuthError, type AuthErrorCode } from "./google-auth";
import { NetworkError } from "./http";
import { t, type Text } from "./i18n";

const AUTH_MESSAGES: Record<AuthErrorCode, Text> = {
    config_incomplete: [
        "設定でクライアントID・クライアントシークレット・中継ページのURLを入力してください。",
        "Enter your client ID, client secret, and redirect page URL in settings.",
    ],
    not_ready: [
        "ログインの準備中です。もう一度押してください。",
        "Getting ready to sign in. Try again.",
    ],
    no_pending: [
        "進行中のログインがありません。設定からもう一度接続してください。",
        "No sign-in is in progress. Connect again from settings.",
    ],
    pending_expired: [
        "ログインの有効時間が過ぎました。もう一度接続してください。",
        "The sign-in timed out. Connect again.",
    ],
    state_mismatch: [
        "ログイン情報を照合できませんでした。設定からもう一度接続してください。",
        "Couldn't verify the sign-in. Connect again from settings.",
    ],
    denied: [
        "Googleで許可されなかったため、接続しませんでした。",
        "Access wasn't allowed in Google, so you're not connected.",
    ],
    scope_missing: [
        "カレンダーの利用が許可されていません。もう一度接続し、同意画面でカレンダーにチェックを入れてください。",
        "Calendar access wasn't allowed. Connect again and select the calendar checkboxes on the consent screen.",
    ],
    not_connected: [
        "Googleに接続していません。設定から接続してください。",
        "You're not connected to Google. Connect from settings.",
    ],
    write_not_allowed: [
        "予定を変更する許可がまだありません。設定の「再接続」を押して許可してください。",
        "Koyomi can't change events yet. Select Reconnect in settings to allow it.",
    ],
    session_expired: [
        "Googleのログインが無効になりました。設定からもう一度接続してください。",
        "Your Google sign-in is no longer valid. Connect again from settings.",
    ],
    idle_expired: [
        "7日間使われなかったため、接続を解除しました。設定からもう一度接続してください。",
        "You were disconnected after seven days without use. Connect again from settings.",
    ],
    client_rejected: [
        "クライアントIDかクライアントシークレットが正しくありません。設定を確認してください。",
        "The client ID or client secret is incorrect. Check your settings.",
    ],
    redirect_rejected: [
        "中継ページのURLが、Google Cloudに登録したものと一致していません。",
        "The redirect page URL doesn't match the one in Google Cloud.",
    ],
    token_failed: [
        "Googleから正しい応答がありませんでした。時間をおいて試してください。",
        "Google didn't respond correctly. Try again later.",
    ],
};

const CALENDAR_MESSAGES: Record<CalendarErrorCode, Text> = {
    forbidden: [
        "予定を取得できませんでした。Google CloudでCalendar APIが有効か確認してください。",
        "Couldn't load events. Check that Google Calendar API is enabled in Google Cloud.",
    ],
    rate_limited: [
        "Googleへのアクセスが集中しています。少し待ってから更新してください。",
        "Too many requests to Google. Wait a moment, then refresh.",
    ],
    failed: [
        "予定を取得できませんでした。時間をおいて更新してください。",
        "Couldn't load events. Refresh later.",
    ],
    write_rejected: [
        "予定を追加できませんでした。入力内容を確認して、もう一度試してください。",
        "Couldn't add the event. Check the details and try again.",
    ],
    write_uncertain: [
        "追加できたか確認できませんでした。この画面のまま、もう一度試してください（同じ予定の二重登録を防ぎます）。",
        "Couldn't confirm that the event was added. Try again from this screen. It won't be added twice.",
    ],
    change_rejected: [
        "変更できませんでした。Googleカレンダーで変更できる予定か確認してください。",
        "Couldn't change the event. Check in Google Calendar that you can edit it.",
    ],
    change_uncertain: [
        "変更できたか確認できませんでした。通信状況を確認して、もう一度試してください。",
        "Couldn't confirm the change. Check your connection and try again.",
    ],
    conflict: [
        "この予定は、他の場所で変更されています。画面を閉じて、最新の内容を確認してからやり直してください。",
        "This event was changed somewhere else. Close this screen, check the latest details, and try again.",
    ],
    gone: [
        "この予定は、すでに削除されています。画面を閉じてください。",
        "This event was already deleted. Close this screen.",
    ],
};

/** 送信中に画面を閉じ、そのあと失敗したとき */
export const saveFailedAfterClose = () =>
    t(
        "予定を保存できたか確認できませんでした。Googleカレンダーを確認してから、必要ならやり直してください。",
        "Couldn't confirm that the event was saved. Check Google Calendar, then try again if needed.",
    );

const DRAFT_MESSAGES: Record<DraftProblem, Text> = {
    title_missing: [
        "タイトルを入力してください。",
        "Enter a title.",
    ],
    date_missing: [
        "日付と時刻を入力してください。",
        "Enter a date and time.",
    ],
    end_before_start: [
        "終了は開始より後にしてください。",
        "The end must be after the start.",
    ],
    starts_on_weekend: [
        "「毎週 平日」で繰り返すときは、開始日を月〜金にしてください。",
        "To repeat every weekday, choose a start date from Monday to Friday.",
    ],
};

export const draftMessage = (problem: DraftProblem) => t(...DRAFT_MESSAGES[problem]);

export function messageFor(error: unknown): string {
    if (error instanceof AuthError) return t(...AUTH_MESSAGES[error.code]);
    if (error instanceof CalendarError) return t(...CALENDAR_MESSAGES[error.code]);
    if (error instanceof NetworkError) return t("Googleに接続できませんでした。通信状況を確認してください。", "Couldn't connect to Google. Check your connection.");
    return t("予期しないエラーが発生しました。", "Something went wrong.");
}
