/** obsidian に依存しない HTTP の型と再試行。テストでは偽の HttpClient を渡す。 */

export interface HttpRequest {
    url: string;
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    headers?: Record<string, string>;
    contentType?: string;
    body?: string;
}

export interface HttpResponse {
    status: number;
    /** JSON として読めない応答では null */
    json: unknown;
}

export type HttpClient = (request: HttpRequest) => Promise<HttpResponse>;

/** サーバーから応答を得られなかった（オフライン、タイムアウトなど） */
export class NetworkError extends Error {
    constructor(message = "network error") {
        super(message);
        this.name = "NetworkError";
    }
}

const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 500;
const JITTER_MS = 250;

export type Sleep = (ms: number) => Promise<void>;

const defaultSleep: Sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

function isTransient(status: number): boolean {
    return status === 429 || status >= 500;
}

/** 通信失敗・429・5xx だけを、間隔を空けて再試行する */
export async function sendWithRetry(
    http: HttpClient,
    request: HttpRequest,
    sleep: Sleep = defaultSleep,
): Promise<HttpResponse> {
    for (let attempt = 1; ; attempt++) {
        try {
            const response = await http(request);
            if (!isTransient(response.status) || attempt >= MAX_ATTEMPTS) return response;
        } catch (error) {
            if (!(error instanceof NetworkError) || attempt >= MAX_ATTEMPTS) throw error;
        }
        await sleep(BASE_DELAY_MS * 2 ** (attempt - 1) + Math.random() * JITTER_MS);
    }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
