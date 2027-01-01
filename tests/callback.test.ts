import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../docs/callback.html", import.meta.url), "utf8");
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;

/** 公開するHTMLのスクリプトを、そのまま動かす */
function open(search: string) {
    const elements = { message: { textContent: "" }, open: { href: "", hidden: true } };
    const location = { search, pathname: "/callback.html", href: "" };
    const replaced: string[] = [];
    runInNewContext(script, {
        URLSearchParams,
        location,
        history: { replaceState: (_state: unknown, _title: string, url: string) => replaced.push(url) },
        document: { getElementById: (id: keyof typeof elements) => elements[id] },
    });
    return { target: location.href, link: elements.open, message: elements.message.textContent, replaced };
}

describe("中継ページ", () => {
    it("codeとstateだけをObsidianへ渡し、アドレスバーから消す", () => {
        const page = open("?state=s-1&code=4%2F0A%2Bb&scope=x&vault=evil&iss=https%3A%2F%2Faccounts.google.com");
        expect(page.target.startsWith("obsidian://gcal-dashboard?")).toBe(true);
        const query = new URL(page.target).searchParams;
        expect([...query.keys()].sort()).toEqual(["code", "state"]);
        expect(query.get("code")).toBe("4/0A+b");
        expect(page.link).toEqual({ href: page.target, hidden: false });
        expect(page.replaced).toEqual(["/callback.html"]);
    });

    it("拒否された結果も渡す", () => {
        expect(open("?error=access_denied&state=s-1").target).toBe("obsidian://gcal-dashboard?state=s-1&error=access_denied");
    });

    it.each(["", "?code=c1", "?state=s1"])("情報が足りないときは移動しない: %s", (search) => {
        const page = open(search);
        expect(page.target).toBe("");
        expect(page.link.hidden).toBe(true);
        expect(page.message).toContain("もう一度");
    });

    it("プラグイン側の受け口と名前が一致する", () => {
        const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
        const action = /PROTOCOL_ACTION = "([^"]+)"/.exec(main)![1]!;
        expect(new URL(open("?code=c&state=s").target).host).toBe(action);
    });
});
