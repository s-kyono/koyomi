export function isValidClientId(value: string): boolean {
    return /^[\w-]+\.apps\.googleusercontent\.com$/.test(value);
}

export function isValidRedirectUri(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.hash && !url.search;
    } catch {
        return false;
    }
}
