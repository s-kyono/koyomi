import { requestUrl } from "obsidian";
import { NetworkError, type HttpClient, type HttpResponse } from "./http";

const TIMEOUT_MS = 15_000;

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text) as unknown;
    } catch {
        return null;
    }
}

/** requestUrl は CORS の制限を受けず、Mac と iPhone の両方で使える */
export const obsidianHttp: HttpClient = async (request) => {
    let timer: number | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new NetworkError("timeout")), TIMEOUT_MS);
    });
    const send = async (): Promise<HttpResponse> => {
        try {
            const response = await requestUrl({ ...request, throw: false });
            return { status: response.status, json: parseJson(response.text) };
        } catch {
            // 元のエラーには URL などが含まれうるため、内容を引き継がない
            throw new NetworkError();
        }
    };
    try {
        return await Promise.race([send(), timeout]);
    } finally {
        window.clearTimeout(timer);
    }
};
