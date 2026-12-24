import type { WebContents } from 'electron';

/** The script world Main's own scripts run in, which the page's scripts cannot reach. */
const WORLD = 1_000;

/** Runs `code` in the document once it loaded, which a page that goes meanwhile leaves unanswered. */
export async function runInPage(contents: WebContents, code: string): Promise<unknown> {
	if (contents.isDestroyed()) return undefined;
	try {
		const answer: unknown = await contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]);
		return answer;
	} catch {
		return undefined;
	}
}
