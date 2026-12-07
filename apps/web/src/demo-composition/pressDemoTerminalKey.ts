import type { DemoCues } from '../workbench-client';

type DemoKey = Parameters<DemoCues['press']>[1];

interface DemoKeyboardKey {
	readonly code: string;
	readonly key: string;
}

/** Each key the tour presses, as a keyboard reports it. */
const KEYBOARD_KEYS: Readonly<Record<DemoKey, DemoKeyboardKey>> = {
	enter: { code: 'Enter', key: 'Enter' },
};

/**
 * Presses `key` in the terminal `presentationId` of the Desktop window as a person's keyboard
 * would: the key goes down and up on the terminal's own input, where the Workbench's shortcuts hear
 * it first and the terminal then sends it on. Returns false where the window shows no such
 * terminal.
 */
export function pressDemoTerminalKey(
	window: HTMLElement | null,
	presentationId: string,
	key: DemoKey,
): boolean {
	const pressed = KEYBOARD_KEYS[key];
	const input = window?.querySelector(
		`[data-terminal-presentation-id="${CSS.escape(presentationId)}"] textarea`,
	);
	if (!(input instanceof HTMLTextAreaElement)) return false;
	const view = input.ownerDocument.defaultView;
	if (view === null) return false;
	for (const type of ['keydown', 'keyup']) {
		input.dispatchEvent(
			new view.KeyboardEvent(type, {
				...pressed,
				bubbles: true,
				cancelable: true,
				composed: true,
				view,
			}),
		);
	}
	return true;
}
