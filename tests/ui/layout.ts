/** ブラウザの中で動かし、はみ出し・重なりを文章で返す。この関数の外の値は使えない */
export function findLayoutProblems(root: Element): string[] {
    interface Box {
        name: string;
        node: Element;
        isText: boolean;
        left: number;
        right: number;
        top: number;
        bottom: number;
    }
    const problems: string[] = [];
    const clips = (element: Element) => getComputedStyle(element).overflowX !== "visible";
    const ancestors = (element: Element | null): Element[] => (element ? [element, ...ancestors(element.parentElement)] : []);
    const describe = (element: Element, text: string) => `${element.tagName.toLowerCase()}.${element.className.toString().replaceAll(" ", ".")}「${text.trim().slice(0, 40)}」`;

    const boxes: Box[] = [];
    const add = (node: Element, rect: DOMRect, name: string, isText: boolean) => {
        if (rect.width === 0 || rect.height === 0) return;
        const around = ancestors(isText ? node : node.parentElement);
        // ボタンの文字は、ボタンの外に出ても切れずに見えてしまうため、ボタンも枠とみなす
        const frames = around.filter((each) => clips(each) || each.tagName === "BUTTON").map((each) => each.getBoundingClientRect());
        frames.push(new DOMRect(0, 0, window.innerWidth, window.innerHeight));
        const [left, right] = [Math.max(...frames.map((each) => each.left)), Math.min(...frames.map((each) => each.right))];
        // 文字の左右には、見えない余白がある
        const margin = isText ? 3 : 1;
        if (rect.left < left - margin || rect.right > right + margin) {
            problems.push(`はみ出し: ${name} ${Math.round(rect.left)}–${Math.round(rect.right)}（枠 ${Math.round(left)}–${Math.round(right)}）`);
        }
        const top = Math.max(rect.top, ...around.filter(clips).map((each) => each.getBoundingClientRect().top));
        const bottom = Math.min(rect.bottom, ...around.filter(clips).map((each) => each.getBoundingClientRect().bottom));
        // スクロールして隠れている部分は、重なりに数えない
        if (bottom > top) boxes.push({ name, node, isText, left: rect.left, right: rect.right, top, bottom });
    };

    for (const element of root.querySelectorAll("button, input, select, textarea")) {
        add(element, element.getBoundingClientRect(), describe(element, element.getAttribute("aria-label") ?? element.textContent ?? ""), false);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement!;
        const text = walker.currentNode.textContent ?? "";
        // 月表示の予定の名前は、幅に合わせて途中で切る
        if (!text.trim() || parent.closest(".gcal-bar, select, textarea")) continue;
        const range = document.createRange();
        range.selectNodeContents(parent);
        add(parent, range.getBoundingClientRect(), describe(parent, text), true);
    }

    boxes.forEach((a, index) => {
        for (const b of boxes.slice(index + 1)) {
            if (a.node.contains(b.node) || b.node.contains(a.node)) continue;
            // 予定の帯は、日付のマスの上に重ねて置く
            if ([a, b].some((each) => !each.isText && each.node.matches(".gcal-cell"))) continue;
            const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            // 文字の高さはフォントによって行より少し大きくなるため、わずかな重なりは許す
            if (width > 1 && height > 4) problems.push(`重なり: ${a.name} と ${b.name}`);
        }
    });
    return problems;
}
