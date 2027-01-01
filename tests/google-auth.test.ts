import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AuthError, CALENDAR_LIST_SCOPE, CALENDAR_SCOPE, GoogleAuth, IDLE_LIMIT_MS, type AuthConfig } from "../src/google-auth";
import { NetworkError } from "../src/http";
import { fakeHttp, MemorySecrets, noSleep, ok } from "./helpers";

const CONFIG: AuthConfig = {
    clientId: "id.apps.googleusercontent.com",
    clientSecret: "test-secret",
    redirectUri: "https://example.com/callback.html",
};
const TOKENS = ok({ access_token: "a1", refresh_token: "r1", expires_in: 3600, scope: CALENDAR_SCOPE });
const TOKENS_KEY = "gcal-dashboard-tokens";

function setup(replies: Parameters<typeof fakeHttp> = [], config = CONFIG) {
    const { http, requests } = fakeHttp(...replies);
    const secrets = new MemorySecrets();
    const clock = { now: 1_000_000 };
    const create = () => new GoogleAuth(http, () => config, secrets, () => clock.now, noSleep);
    return { auth: create(), create, secrets, requests, clock };
}

async function start(auth: GoogleAuth): Promise<URLSearchParams> {
    await auth.prepare();
    return new URL(auth.startSignIn()).searchParams;
}

function connected(replies: Parameters<typeof fakeHttp>, expiresAt = 0) {
    const context = setup(replies);
    context.secrets.set(TOKENS_KEY, JSON.stringify({ accessToken: "a1", refreshToken: "r1", expiresAt }));
    return context;
}

const code = (expected: string) => expect.objectContaining({ name: "AuthError", code: expected }) as AuthError;

describe("ログイン", () => {
    it("PKCE付きで認証し、verifierがchallengeと対応する", async () => {
        const { auth, requests } = setup([TOKENS]);
        const query = await start(auth);
        await auth.completeSignIn({ code: "c1", state: query.get("state")! });

        const body = new URLSearchParams(requests[0]!.body);
        const hash = createHash("sha256").update(body.get("code_verifier")!).digest("base64url");
        expect(query.get("code_challenge")).toBe(hash);
        expect(query.get("code_challenge_method")).toBe("S256");
        expect(query.get("access_type")).toBe("offline");
        expect(query.get("scope")).toBe(`${CALENDAR_SCOPE} ${CALENDAR_LIST_SCOPE}`);
        expect(body.get("redirect_uri")).toBe(CONFIG.redirectUri);
        expect(await auth.getAccessToken()).toBe("a1");
    });

    it("ブラウザ表示中にアプリが終了しても、再起動後に完了できる", async () => {
        const { auth, create, secrets } = setup([TOKENS]);
        const query = await start(auth);
        const restarted = create();
        await restarted.completeSignIn({ code: "c1", state: query.get("state")! });
        expect(restarted.isConnected()).toBe(true);
        expect(secrets.get("gcal-dashboard-pending")).toBe("[]");
    });

    it("stateが違う呼び出しを拒否し、正しい呼び出しは続けて受け付ける", async () => {
        const { auth, requests } = setup([TOKENS]);
        const query = await start(auth);
        await expect(auth.completeSignIn({ code: "evil", state: "wrong" })).rejects.toEqual(code("state_mismatch"));
        await expect(auth.completeSignIn({ code: "evil" })).rejects.toEqual(code("state_mismatch"));
        expect(requests).toHaveLength(0);
        await auth.completeSignIn({ code: "c1", state: query.get("state")! });
        expect(auth.isConnected()).toBe(true);
    });

    it("同じ結果が2回届いても、2回目は通信もエラーもなく無視する", async () => {
        const { auth, requests } = setup([TOKENS]);
        const state = (await start(auth)).get("state")!;
        const results = await Promise.all([
            auth.completeSignIn({ code: "c1", state }),
            auth.completeSignIn({ code: "c1", state }),
        ]);
        expect(results).toEqual([true, false]);
        expect(await auth.completeSignIn({ code: "c1", state })).toBe(false);
        expect(requests).toHaveLength(1);
        expect(auth.isConnected()).toBe(true);
    });

    it("接続を2回押しても、先に開いた画面で完了できる", async () => {
        const { auth, requests } = setup([TOKENS]);
        const first = await start(auth);
        const second = await start(auth);
        expect(first.get("state")).not.toBe(second.get("state"));
        expect(await auth.completeSignIn({ code: "c1", state: first.get("state")! })).toBe(true);
        const verifier = new URLSearchParams(requests[0]!.body).get("code_verifier")!;
        expect(createHash("sha256").update(verifier).digest("base64url")).toBe(first.get("code_challenge"));
    });

    it("失敗したログインの結果をもう一度開くと、やり直しを案内する", async () => {
        const { auth } = setup([{ status: 400, json: { error: "invalid_grant" } }]);
        const state = (await start(auth)).get("state")!;
        await expect(auth.completeSignIn({ code: "c1", state })).rejects.toEqual(code("session_expired"));
        await expect(auth.completeSignIn({ code: "c1", state })).rejects.toEqual(code("no_pending"));
    });

    it("10分を過ぎたログインを拒否する", async () => {
        const { auth, clock } = setup();
        const state = (await start(auth)).get("state")!;
        clock.now += 10 * 60_000 + 1;
        await expect(auth.completeSignIn({ code: "c1", state })).rejects.toEqual(code("pending_expired"));
    });

    it("利用者が拒否した場合は接続しない", async () => {
        const { auth } = setup();
        const state = (await start(auth)).get("state")!;
        await expect(auth.completeSignIn({ error: "access_denied", state })).rejects.toEqual(code("denied"));
        expect(auth.isConnected()).toBe(false);
    });

    it("カレンダーの許可が外された場合は接続しない", async () => {
        const { auth } = setup([ok({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "openid" })]);
        const state = (await start(auth)).get("state")!;
        await expect(auth.completeSignIn({ code: "c1", state })).rejects.toEqual(code("scope_missing"));
        expect(auth.isConnected()).toBe(false);
    });

    it("設定が足りないときは始めない", async () => {
        const { auth } = setup([], { ...CONFIG, clientSecret: "" });
        await auth.prepare();
        expect(() => auth.startSignIn()).toThrow(code("config_incomplete"));
    });
});

describe("トークンの更新", () => {
    it("期限内なら通信しない", async () => {
        const { auth, requests } = connected([], 2_000_000);
        expect(await auth.getAccessToken()).toBe("a1");
        expect(requests).toHaveLength(0);
    });

    it("同時に呼ばれても更新は1回で、refresh tokenを保つ", async () => {
        const { auth, requests, secrets } = connected([ok({ access_token: "a2", expires_in: 3600 })]);
        expect(await Promise.all([auth.getAccessToken(), auth.getAccessToken()])).toEqual(["a2", "a2"]);
        expect(requests).toHaveLength(1);
        expect(JSON.parse(secrets.get(TOKENS_KEY)!)).toMatchObject({ accessToken: "a2", refreshToken: "r1" });
    });

    it("圏外では3回試して失敗し、ログイン状態は保つ", async () => {
        const { auth, requests } = connected([new NetworkError(), new NetworkError(), new NetworkError()]);
        await expect(auth.getAccessToken()).rejects.toBeInstanceOf(NetworkError);
        expect(requests).toHaveLength(3);
        expect(auth.isConnected()).toBe(true);
    });

    it("Googleの一時障害やクライアント設定の誤りでも、ログイン状態を保つ", async () => {
        const down = { status: 503, json: null };
        const outage = connected([down, down, down]);
        await expect(outage.auth.getAccessToken()).rejects.toEqual(code("token_failed"));
        expect(outage.auth.isConnected()).toBe(true);

        const rejected = connected([{ status: 401, json: { error: "invalid_client" } }]);
        await expect(rejected.auth.getAccessToken()).rejects.toEqual(code("client_rejected"));
        expect(rejected.auth.isConnected()).toBe(true);
    });

    it("Googleが無効と答えたときだけ、ログイン情報を消す", async () => {
        const { auth } = connected([{ status: 400, json: { error: "invalid_grant" } }]);
        await expect(auth.getAccessToken()).rejects.toEqual(code("session_expired"));
        expect(auth.isConnected()).toBe(false);
    });

    it("更新中に接続を解除したら、トークンを復活させない", async () => {
        const context = connected([
            () => {
                context.auth.disconnect();
                return ok({ access_token: "a2", expires_in: 3600 });
            },
        ]);
        await expect(context.auth.getAccessToken()).rejects.toEqual(code("not_connected"));
        expect(context.auth.isConnected()).toBe(false);
    });

    it("壊れた保存データは未接続として扱う", () => {
        const { auth, secrets } = setup();
        secrets.set(TOKENS_KEY, "{broken");
        expect(auth.isConnected()).toBe(false);
    });
});

describe("使わなかったときの接続解除", () => {
    const DAY_MS = 24 * 3_600_000;
    const signedIn = async (...replies: Parameters<typeof fakeHttp>) => {
        const context = setup([TOKENS, ...replies]);
        await context.auth.completeSignIn({ code: "c1", state: (await start(context.auth)).get("state")! });
        return context;
    };
    const refreshed = ok({ access_token: "a2", expires_in: 3600 });

    it("期限は7日", () => expect(IDLE_LIMIT_MS).toBe(7 * DAY_MS));

    it("ちょうど7日なら使え、超えたら通信せずにログイン情報を消す", async () => {
        const { auth, clock, secrets, requests } = await signedIn(refreshed);
        clock.now += IDLE_LIMIT_MS;
        expect(await auth.getAccessToken()).toBe("a2");
        clock.now += 1;
        expect(auth.isConnected()).toBe(false);
        await expect(auth.getAccessToken()).rejects.toEqual(code("idle_expired"));
        expect(secrets.get(TOKENS_KEY)).toBe("");
        expect(requests).toHaveLength(2);
    });

    it("使うたびに延び、毎日使えば7日を過ぎても続く", async () => {
        const { auth, clock } = await signedIn();
        for (let day = 0; day < 30; day++) {
            clock.now += DAY_MS;
            auth.markUsed();
        }
        expect(auth.isConnected()).toBe(true);
    });

    it("トークンの更新だけでは延びない", async () => {
        const { auth, clock } = await signedIn(refreshed);
        clock.now += 6 * DAY_MS;
        await auth.getAccessToken();
        clock.now += DAY_MS + 1;
        expect(auth.isConnected()).toBe(false);
    });

    it("期限切れの確認は、消したときだけtrueを返す", async () => {
        const { auth, clock } = await signedIn();
        expect(auth.expireIfIdle()).toBe(false);
        clock.now += IDLE_LIMIT_MS + 1;
        expect(auth.expireIfIdle()).toBe(true);
        expect(auth.expireIfIdle()).toBe(false);
    });

    it("以前の版でログインした端末は、更新した日から数える", () => {
        const { auth, clock } = connected([]);
        expect(auth.expireIfIdle()).toBe(false);
        clock.now += IDLE_LIMIT_MS;
        expect(auth.isConnected()).toBe(true);
        clock.now += 1;
        expect(auth.expireIfIdle()).toBe(true);
    });

    it("接続を解除したあとの利用記録で、ログインを復活させない", async () => {
        const { auth } = await signedIn();
        auth.disconnect();
        auth.markUsed();
        expect(auth.isConnected()).toBe(false);
    });
});

describe("登録の許可", () => {
    it.each([
        ["許可した", ` ${CALENDAR_LIST_SCOPE}`, true],
        ["外した", "", false],
    ])("カレンダー一覧の許可を%sとき、予定の登録はどちらでもできる", async (_name, extra, expected) => {
        const scope = `${CALENDAR_SCOPE}${extra}`;
        const { auth, clock } = setup([
            ok({ access_token: "a1", refresh_token: "r1", expires_in: 3600, scope }),
            ok({ access_token: "a2", expires_in: 3600 }),
        ]);
        await auth.completeSignIn({ code: "c1", state: (await start(auth)).get("state")! });
        clock.now += 2 * 3_600_000;
        await auth.getAccessToken();
        expect([auth.canWrite(), auth.canListCalendars()]).toEqual([true, expected]);
    });

    it("新しくログインすると登録でき、トークンを更新しても保つ", async () => {
        const { auth, clock } = setup([TOKENS, ok({ access_token: "a2", expires_in: 3600 })]);
        await auth.completeSignIn({ code: "c1", state: (await start(auth)).get("state")! });
        clock.now += 2 * 3_600_000;
        await auth.getAccessToken();
        expect(auth.canWrite()).toBe(true);
    });

    it("以前の版の端末は、閲覧を続けられるが登録はできない", async () => {
        const { auth } = connected([ok({ access_token: "a2", expires_in: 3600 })]);
        expect(await auth.getAccessToken()).toBe("a2");
        expect(auth.isConnected()).toBe(true);
        expect(auth.canWrite()).toBe(false);
    });

    it("閲覧だけの許可を、登録できる許可と取り違えない", async () => {
        const { auth } = setup([
            ok({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: `${CALENDAR_SCOPE}.readonly` }),
        ]);
        const state = (await start(auth)).get("state")!;
        await expect(auth.completeSignIn({ code: "c1", state })).rejects.toEqual(code("scope_missing"));
    });
});

describe("許可の取り消し", () => {
    it("成功したら端末の情報も消す", async () => {
        const { auth, requests } = connected([ok({})]);
        await auth.revoke();
        expect(requests[0]!.url).toBe("https://oauth2.googleapis.com/revoke");
        expect(auth.isConnected()).toBe(false);
    });

    it("失敗したら接続済みのままにする", async () => {
        const { auth } = connected([{ status: 400, json: { error: "invalid_request" } }]);
        await expect(auth.revoke()).rejects.toEqual(code("token_failed"));
        expect(auth.isConnected()).toBe(true);
    });
});
