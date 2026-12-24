import type { WebContents } from 'electron';

import { runInPage } from './runInPage';

/** The page is refused at once after it starts a navigation; an older one was another's. */
const FRESH_MILLISECONDS = 1_000;

/** Keeps the last navigation the document started: its event comes before the page's leave check. */
const FOLLOW_SCRIPT = `(() => {
	if (globalThis.started !== undefined) return;
	globalThis.started = null;
	navigation.addEventListener('navigate', (event) => {
		globalThis.started = { at: Date.now(), event };
	});
})()`;

/**
 * Whether the document had just started a navigation when it was refused at `at`, which it then
 * keeps. A page that hides under the question may run this much later.
 */
const refusedScript = (at: number): string => `(() => {
	const { started } = globalThis;
	globalThis.started = null;
	if (!started || ${at} - started.at > ${FRESH_MILLISECONDS}) return false;
	globalThis.refused = started.event;
	return true;
})()`;

/** Starts the navigation kept as refused again, a form's with what the form holds now. */
const AGAIN_SCRIPT = `(() => {
	const { refused } = globalThis;
	globalThis.refused = null;
	if (!refused) return;
	const { destination, formData, navigationType, sourceElement } = refused;
	const form = sourceElement?.form ?? sourceElement;
	if (formData !== null && form instanceof HTMLFormElement) {
		form.requestSubmit(form === sourceElement ? undefined : sourceElement);
	} else if (navigationType === 'reload') location.reload();
	else if (navigationType === 'replace') location.replace(destination.url);
	else location.assign(destination.url);
})()`;

/**
 * Follows the navigations a page starts itself, as a link's: Chromium names none of one that the
 * page's own leave check then refuses, so going there once the person leaves takes the page's word.
 */
export class PageOwnNavigation {
	readonly #contents: WebContents;

	constructor(contents: WebContents) {
		this.#contents = contents;
		contents.on('dom-ready', () => {
			void runInPage(contents, FOLLOW_SCRIPT);
		});
	}

	/**
	 * What starts the navigation just refused again; null for one the document did not start, as a
	 * frame's inside it.
	 */
	async refused(): Promise<(() => void) | null> {
		// A step through the history to another document has no `navigate` event. Of what nobody
		// announced, it alone loads the page before the check, and a page that takes one goes back.
		const steps = this.#contents.isLoadingMainFrame();
		if ((await runInPage(this.#contents, refusedScript(Date.now()))) === true) {
			return () => {
				void runInPage(this.#contents, AGAIN_SCRIPT);
			};
		}
		if (!steps || this.#contents.isDestroyed()) return null;
		const { navigationHistory } = this.#contents;
		return navigationHistory.canGoBack() ? () => navigationHistory.goBack() : null;
	}
}
