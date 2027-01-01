import { expect, it } from "vitest";
import { isValidClientId, isValidRedirectUri } from "../src/validation";

it.each([
    ["123-abc.apps.googleusercontent.com", true],
    ["123-abc", false],
    ["https://123.apps.googleusercontent.com", false],
])("クライアントID %s → %s", (value, expected) => expect(isValidClientId(value)).toBe(expected));

it.each([
    ["https://example.github.io/repo/callback.html", true],
    ["http://example.com/callback.html", false],
    ["https://example.com/callback.html#x", false],
    ["callback.html", false],
])("中継ページ %s → %s", (value, expected) => expect(isValidRedirectUri(value)).toBe(expected));
