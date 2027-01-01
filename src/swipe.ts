interface Point {
    x: number;
    y: number;
}

/** これより短い横の動きは、タップのずれとみなす */
const MIN_DISTANCE = 50;

/** 左へのスワイプは 1、右へは -1。縦や斜めの動きと、短い動きは 0 */
export function swipeStep(from: Point, to: Point): -1 | 0 | 1 {
    const x = to.x - from.x;
    const y = to.y - from.y;
    if (Math.abs(x) < MIN_DISTANCE || Math.abs(x) < Math.abs(y) * 2) return 0;
    return x < 0 ? 1 : -1;
}

/**
 * 左右のスワイプで onSwipe を呼ぶ。スワイプは Obsidian 本体に伝えず、
 * コマンドパレットやサイドバーが同時に開くのを防ぐ。縦のスクロールはそのまま使える。
 */
export function handleSwipes(element: HTMLElement, onSwipe: (step: -1 | 1) => void): void {
    let start: Point | null = null;
    const toPoint = (touch: Touch): Point => ({ x: touch.clientX, y: touch.clientY });
    element.addEventListener(
        "touchstart",
        ({ touches }) => {
            const touch = touches[0];
            // 2 本指の操作は、スワイプとして扱わない
            start = touch && touches.length === 1 ? toPoint(touch) : null;
        },
        { passive: true },
    );
    element.addEventListener("touchmove", (event) => event.stopPropagation(), { passive: true });
    element.addEventListener("touchcancel", () => (start = null));
    element.addEventListener("touchend", (event) => {
        const touch = event.changedTouches[0];
        const step = start && touch ? swipeStep(start, toPoint(touch)) : 0;
        start = null;
        if (step === 0) return;
        // 指を離した場所の日付や予定が、押されたことになるのを防ぐ
        event.preventDefault();
        onSwipe(step);
    });
}
