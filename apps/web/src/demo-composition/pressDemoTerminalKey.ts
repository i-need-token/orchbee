import type { DemoCues } from '../workbench-client';

type DemoKey = Parameters<DemoCues['press']>[1];

interface DemoKeyboardKey {
	readonly code: string;
	readonly key: string;
}

/**
 * The demo's keys that a keyboard has as one key, as it reports them. The rest are chords, which
 * the Workbench may claim for itself on some systems, so the tour sends them to the terminal
 * directly.
 */
const KEYBOARD_KEYS: Partial<Readonly<Record<DemoKey, DemoKeyboardKey>>> = {
	backspace: { code: 'Backspace', key: 'Backspace' },
	delete: { code: 'Delete', key: 'Delete' },
	down: { code: 'ArrowDown', key: 'ArrowDown' },
	end: { code: 'End', key: 'End' },
	enter: { code: 'Enter', key: 'Enter' },
	escape: { code: 'Escape', key: 'Escape' },
	home: { code: 'Home', key: 'Home' },
	left: { code: 'ArrowLeft', key: 'ArrowLeft' },
	right: { code: 'ArrowRight', key: 'ArrowRight' },
	tab: { code: 'Tab', key: 'Tab' },
	up: { code: 'ArrowUp', key: 'ArrowUp' },
};

/**
 * Presses `key` in the terminal `presentationId` of the Desktop window as a person's keyboard
 * would: the key goes down and up on the terminal's own input, where the Workbench's shortcuts hear
 * it first and the terminal then sends it on. Returns false where the window shows no such
 * terminal, or for a chord.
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
	if (pressed === undefined || !(input instanceof HTMLTextAreaElement)) return false;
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
