import type { WebContents } from 'electron';

import { runInPage } from './runInPage';

/** Writes the error into the blank page of an answer without a body, and leaves any other alone. */
const NAME_ERROR_SCRIPT = `(() => {
	const [load] = performance.getEntriesByType('navigation');
	const { body, documentElement } = document;
	if (load === undefined || load.responseStatus < 400 || load.decodedBodySize > 0 || body === null) return;
	documentElement.style.colorScheme = 'light dark';
	Object.assign(body.style, {
		alignItems: 'center',
		display: 'flex',
		font: '16px system-ui',
		height: '100vh',
		justifyContent: 'center',
		margin: '0',
	});
	body.textContent = 'HTTP ERROR ' + load.responseStatus;
})()`;

/**
 * Says in the page which HTTP error its site answered with when the answer has nothing to show, as
 * Chrome does; Chromium alone leaves the page blank.
 */
export function nameEmptyError(contents: WebContents): void {
	void runInPage(contents, NAME_ERROR_SCRIPT);
}
