/**
 * An address as a page writes the one it shows, as `https://example.com/` for `https://example.com`;
 * null for one no page opens.
 */
export function webPageHref(url: string): string | null {
	return URL.canParse(url) ? new URL(url).href : null;
}
