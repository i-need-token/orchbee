import type { KeyboardInputEvent, WebContents } from 'electron';

import { menuCommand } from './page-keys';
import type { PageDebugger } from './PageDebugger';

/**
 * Whether the page keeps the next key it hears from doing what that key does. A message comes after
 * all of the page's listeners, also in a page that does not show; no answer comes from a frame of
 * another site, which the script cannot enter.
 */
const KEPT_EXPRESSION = `new Promise((resolve) => {
	let view = window;
	try {
		for (;;) {
			const inner = view.document.activeElement?.contentWindow;
			if (!inner?.document) break;
			view = inner;
		}
	} catch {}
	view.addEventListener(
		'keydown',
		(event) => {
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = () => resolve(event.defaultPrevented);
			port2.postMessage(null);
		},
		{ capture: true, once: true },
	);
	setTimeout(() => resolve(false), 500);
})`;

/**
 * Sends the page the events of one key. A key of macOS's Edit menu, such as Command+A, then runs the
 * menu's command unless the page kept the key for itself, as the menu does for a person's press.
 */
export async function pressKey(
	contents: WebContents,
	debug: PageDebugger,
	events: readonly KeyboardInputEvent[],
): Promise<void> {
	const down = events.find(({ type }) => type === 'keyDown');
	const command = down === undefined ? null : menuCommand(down);
	let kept: Promise<unknown> | null = null;
	if (command !== null) {
		kept = debug.evaluate(KEPT_EXPRESSION, true).catch(() => true);
		// The page answers in order, so once this one is answered it listens.
		await debug.evaluate('0').catch(() => undefined);
	}
	if (contents.isDestroyed()) return;
	for (const event of events) contents.sendInputEvent(event);
	if (command === null || (await kept) === true || contents.isDestroyed()) return;
	contents[command]();
}
