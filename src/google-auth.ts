import { isRecord, sendWithRetry, type HttpClient, type HttpResponse, type Sleep } from "./http";
import { challengeFor, randomToken } from "./pkce";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/** 予定の表示・登録・変更・削除に使う。カレンダー自体の設定や共有は変更できない */
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
/** カレンダーの名前・色・一覧を読む。許可されなくても、メインのカレンダーは使える */
export const CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";

const PENDING_LIFETIME_MS = 10 * 60_000;
const MAX_PENDING = 5;
const EXPIRY_MARGIN_MS = 60_000;
/** 最後に使ってからこの期間を超えたら、端末のログイン情報を消す */
export const IDLE_LIMIT_MS = 7 * 24 * 60 * 60_000;

const TOKENS_KEY = "gcal-dashboard-tokens";
const PENDING_KEY = "gcal-dashboard-pending";

export interface AuthConfig {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
}

/** 端末内の秘密情報の保管先。空文字は「なし」を表す */
export interface SecretStore {
    get(key: string): string | null;
    set(key: string, value: string): void;
}

export type AuthErrorCode =
    | "config_incomplete"
    | "not_ready"
    | "no_pending"
    | "pending_expired"
    | "state_mismatch"
    | "denied"
    | "scope_missing"
    | "not_connected"
    | "write_not_allowed"
    | "session_expired"
    | "idle_expired"
    | "client_rejected"
    | "redirect_rejected"
    | "token_failed";

export class AuthError extends Error {
    constructor(readonly code: AuthErrorCode) {
        super(code);
        this.name = "AuthError";
    }
}

interface Tokens {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    lastUsedAt: number;
    /** 読み取り専用だった以前の版でログインした端末では false */
    canWrite: boolean;
    /** カレンダーの一覧を読めない以前の版でログインした端末では false */
    canListCalendars: boolean;
}

interface Pending {
    verifier: string;
    state: string;
    redirectUri: string;
    createdAt: number;
}

interface Prepared {
    verifier: string;
    challenge: string;
    state: string;
}

function parseStored(raw: string | null): unknown {
    if (!raw) return null;
    try {
        return JSON.parse(raw) as unknown;
    } catch {
        return null;
    }
}

function parsePending(value: unknown): Pending | null {
    if (
        !isRecord(value) ||
        typeof value.verifier !== "string" ||
        typeof value.state !== "string" ||
        typeof value.redirectUri !== "string" ||
        typeof value.createdAt !== "number"
    ) {
        return null;
    }
    return {
        verifier: value.verifier,
        state: value.state,
        redirectUri: value.redirectUri,
        createdAt: value.createdAt,
    };
}

function errorCodeOf(response: HttpResponse): string | null {
    return isRecord(response.json) && typeof response.json.error === "string"
        ? response.json.error
        : null;
}

export interface CallbackParams {
    code?: string | undefined;
    state?: string | undefined;
    error?: string | undefined;
}

export class GoogleAuth {
    private prepared: Prepared | null = null;
    private refreshing: Promise<string> | null = null;
    private handledState: string | null = null;

    constructor(
        private readonly http: HttpClient,
        private readonly config: () => AuthConfig,
        private readonly secrets: SecretStore,
        private readonly now: () => number = Date.now,
        private readonly sleep?: Sleep,
    ) {}

    /**
     * PKCE の計算を先に済ませる。iOS はタップ処理の途中に await を挟むと
     * ブラウザを開けないため、startSignIn を同期処理にする必要がある。
     */
    async prepare(): Promise<void> {
        if (this.prepared) return;
        const verifier = randomToken();
        const challenge = await challengeFor(verifier);
        this.prepared ??= { verifier, challenge, state: randomToken() };
    }

    /** 認証画面の URL を返す。途中でアプリが終了しても続けられるよう、照合情報を端末に残す */
    startSignIn(): string {
        const config = this.requireConfig();
        const prepared = this.prepared;
        if (!prepared) throw new AuthError("not_ready");
        this.prepared = null;

        const pending: Pending = {
            verifier: prepared.verifier,
            state: prepared.state,
            redirectUri: config.redirectUri,
            createdAt: this.now(),
        };
        // 接続を続けて押した場合に、先に開いた画面でも完了できるよう複数残す
        const active = this.loadPending().filter((item) => !this.isExpired(item));
        this.savePending([...active, pending].slice(-MAX_PENDING));

        const query = new URLSearchParams({
            client_id: config.clientId,
            redirect_uri: config.redirectUri,
            response_type: "code",
            scope: `${CALENDAR_SCOPE} ${CALENDAR_LIST_SCOPE}`,
            code_challenge: prepared.challenge,
            code_challenge_method: "S256",
            state: prepared.state,
            access_type: "offline",
            prompt: "consent",
        });
        return `${AUTH_URL}?${query.toString()}`;
    }

    /**
     * 中継ページから obsidian:// で戻ってきたときに呼ぶ。接続できたら true を返す。
     * 自動の移動とボタンの両方で同じ結果が届くことがあり、2 回目は何もせず false を返す。
     */
    async completeSignIn(params: CallbackParams): Promise<boolean> {
        if (params.state && params.state === this.handledState) return false;
        const all = this.loadPending();
        if (all.length === 0) throw new AuthError("no_pending");
        // obsidian:// は誰でも開けるため、照合できない呼び出しでは進行中のログインに触れない
        const pending = all.find((item) => item.state === params.state);
        if (!pending) throw new AuthError("state_mismatch");
        this.savePending(all.filter((item) => item !== pending));

        this.handledState = pending.state;
        try {
            await this.exchangeCode(params, pending);
            return true;
        } catch (error) {
            this.handledState = null;
            throw error;
        }
    }

    private async exchangeCode(params: CallbackParams, pending: Pending): Promise<void> {
        if (this.isExpired(pending)) throw new AuthError("pending_expired");
        if (params.error || !params.code) throw new AuthError("denied");

        const config = this.requireConfig();
        const response = await this.postToken({
            grant_type: "authorization_code",
            code: params.code,
            code_verifier: pending.verifier,
            redirect_uri: pending.redirectUri,
            client_id: config.clientId,
            client_secret: config.clientSecret,
        });
        if (response.status !== 200) throw this.tokenError(response);

        const json = isRecord(response.json) ? response.json : {};
        // 同意画面ではカレンダーの許可だけを外せるため、実際に得た権限を確かめる
        const scopes = typeof json.scope === "string" ? json.scope.split(" ") : [];
        if (!scopes.includes(CALENDAR_SCOPE)) throw new AuthError("scope_missing");
        if (typeof json.refresh_token !== "string") throw new AuthError("token_failed");
        this.saveTokens(json, {
            refreshToken: json.refresh_token,
            lastUsedAt: this.now(),
            canWrite: true,
            canListCalendars: scopes.includes(CALENDAR_LIST_SCOPE),
        });
    }

    isConnected(): boolean {
        const tokens = this.loadTokens();
        return tokens !== null && !this.isIdle(tokens);
    }

    /** 予定を登録できる許可を得ているか */
    canWrite(): boolean {
        return this.isConnected() && this.loadTokens()?.canWrite === true;
    }

    /** カレンダーの色や、祝日などの他のカレンダーを読む許可を得ているか */
    canListCalendars(): boolean {
        return this.isConnected() && this.loadTokens()?.canListCalendars === true;
    }

    /** 予定の取得に成功したときに呼び、期限を延ばす */
    markUsed(): void {
        const tokens = this.loadTokens();
        if (tokens) this.secrets.set(TOKENS_KEY, JSON.stringify({ ...tokens, lastUsedAt: this.now() }));
    }

    /**
     * 長く使っていなければ端末のログイン情報を消し、消したときだけ true を返す。
     * Google 側の許可は残る（取り消すと他の端末も切れるため）。
     */
    expireIfIdle(): boolean {
        const tokens = this.loadTokens();
        if (!tokens || !this.isIdle(tokens)) return false;
        this.secrets.set(TOKENS_KEY, "");
        return true;
    }

    async getAccessToken(): Promise<string> {
        if (this.expireIfIdle()) throw new AuthError("idle_expired");
        const tokens = this.loadTokens();
        if (!tokens) throw new AuthError("not_connected");
        if (tokens.expiresAt - EXPIRY_MARGIN_MS > this.now()) return tokens.accessToken;
        return this.refresh();
    }

    /** 同時に呼ばれても、更新のリクエストは 1 回にまとめる */
    refresh(): Promise<string> {
        this.refreshing ??= this.requestRefresh().finally(() => {
            this.refreshing = null;
        });
        return this.refreshing;
    }

    /** この端末の接続だけを解除する */
    disconnect(): void {
        this.secrets.set(TOKENS_KEY, "");
        this.secrets.set(PENDING_KEY, "");
    }

    /** Google 側の許可を取り消す。同じ許可を使う他の端末も接続が切れる */
    async revoke(): Promise<void> {
        const tokens = this.loadTokens();
        if (!tokens) throw new AuthError("not_connected");
        const response = await this.postForm(REVOKE_URL, { token: tokens.refreshToken });
        const alreadyInvalid = errorCodeOf(response) === "invalid_token";
        if (response.status !== 200 && !alreadyInvalid) throw new AuthError("token_failed");
        this.disconnect();
    }

    private async requestRefresh(): Promise<string> {
        const config = this.requireConfig();
        const tokens = this.loadTokens();
        if (!tokens) throw new AuthError("not_connected");

        const response = await this.postToken({
            grant_type: "refresh_token",
            refresh_token: tokens.refreshToken,
            client_id: config.clientId,
            client_secret: config.clientSecret,
        });

        // 通信中に接続解除や再ログインがあれば、その結果を上書きしない
        const current = this.loadTokens();
        if (!current) throw new AuthError("not_connected");
        if (current.refreshToken !== tokens.refreshToken) return current.accessToken;

        if (response.status !== 200) {
            const error = this.tokenError(response);
            // Google が無効と答えたときだけ消す。圏外や一時障害ではログイン状態を保つ
            if (error.code === "session_expired") this.secrets.set(TOKENS_KEY, "");
            throw error;
        }
        const json = isRecord(response.json) ? response.json : {};
        const refreshToken = typeof json.refresh_token === "string" ? json.refresh_token : tokens.refreshToken;
        return this.saveTokens(json, { ...current, refreshToken });
    }

    private requireConfig(): AuthConfig {
        const config = this.config();
        if (!config.clientId || !config.clientSecret || !config.redirectUri) {
            throw new AuthError("config_incomplete");
        }
        return config;
    }

    private postToken(params: Record<string, string>): Promise<HttpResponse> {
        return this.postForm(TOKEN_URL, params);
    }

    private postForm(url: string, params: Record<string, string>): Promise<HttpResponse> {
        return sendWithRetry(
            this.http,
            {
                url,
                method: "POST",
                contentType: "application/x-www-form-urlencoded",
                body: new URLSearchParams(params).toString(),
            },
            this.sleep,
        );
    }

    private tokenError(response: HttpResponse): AuthError {
        switch (errorCodeOf(response)) {
            case "invalid_grant":
                return new AuthError("session_expired");
            case "invalid_client":
            case "unauthorized_client":
                return new AuthError("client_rejected");
            case "redirect_uri_mismatch":
                return new AuthError("redirect_rejected");
            default:
                return new AuthError("token_failed");
        }
    }

    private saveTokens(
        json: Record<string, unknown>,
        kept: Omit<Tokens, "accessToken" | "expiresAt">,
    ): string {
        if (typeof json.access_token !== "string" || typeof json.expires_in !== "number") {
            throw new AuthError("token_failed");
        }
        const tokens: Tokens = {
            accessToken: json.access_token,
            refreshToken: kept.refreshToken,
            expiresAt: this.now() + json.expires_in * 1000,
            lastUsedAt: kept.lastUsedAt,
            canWrite: kept.canWrite,
            canListCalendars: kept.canListCalendars,
        };
        this.secrets.set(TOKENS_KEY, JSON.stringify(tokens));
        return tokens.accessToken;
    }

    private loadTokens(): Tokens | null {
        const value = parseStored(this.secrets.get(TOKENS_KEY));
        if (
            !isRecord(value) ||
            typeof value.accessToken !== "string" ||
            typeof value.refreshToken !== "string" ||
            typeof value.expiresAt !== "number"
        ) {
            return null;
        }
        const { accessToken, refreshToken, expiresAt, lastUsedAt } = value;
        const canWrite = value.canWrite === true;
        const canListCalendars = value.canListCalendars === true;
        const stored = { accessToken, refreshToken, expiresAt, canWrite, canListCalendars };
        if (typeof lastUsedAt === "number") return { ...stored, lastUsedAt };
        // 利用日時のない以前の版の情報は、初めて読んだ時点から数える
        const migrated: Tokens = { ...stored, lastUsedAt: this.now() };
        this.secrets.set(TOKENS_KEY, JSON.stringify(migrated));
        return migrated;
    }

    private isIdle(tokens: Tokens): boolean {
        return this.now() - tokens.lastUsedAt > IDLE_LIMIT_MS;
    }

    private isExpired(pending: Pending): boolean {
        return this.now() - pending.createdAt > PENDING_LIFETIME_MS;
    }

    private loadPending(): Pending[] {
        const value = parseStored(this.secrets.get(PENDING_KEY));
        if (!Array.isArray(value)) return [];
        return value.map(parsePending).filter((item): item is Pending => item !== null);
    }

    private savePending(pending: Pending[]): void {
        this.secrets.set(PENDING_KEY, JSON.stringify(pending));
    }
}
