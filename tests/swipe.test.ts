import { expect, it } from "vitest";
import { swipeStep } from "../src/swipe";

it.each([
    ["左スワイプは翌月", { x: -80, y: 10 }, 1],
    ["右スワイプは前月", { x: 80, y: -10 }, -1],
    ["短い動きは何もしない", { x: -49, y: 0 }, 0],
    ["縦のスクロールは何もしない", { x: 10, y: 200 }, 0],
    ["斜めの動きは何もしない", { x: 80, y: 60 }, 0],
])("%s", (_name, to, expected) => expect(swipeStep({ x: 0, y: 0 }, to)).toBe(expected));
