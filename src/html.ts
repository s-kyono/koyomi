/** Google カレンダーのメモは HTML を含むことがある */
export function hasMarkup(text: string): boolean {
    return /<\/?[a-z][^>]*>|&(?:#\d+|[a-z]+);/i.test(text);
}

/** HTML は表示に使わず、文字だけを取り出す */
export function plainText(html: string): string {
    const withBreaks = html.replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, "\n");
    return new DOMParser().parseFromString(withBreaks, "text/html").body.textContent.trim();
}
