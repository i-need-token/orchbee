import type { KeyboardInputEvent } from 'electron';

/**
 * Keys as page operations and debug connections name them, and the keyboard events of Electron that
 * press them: Electron delivers those to the page itself, where the protocol's own key events would
 * reach whatever holds the window's keyboard, Orchbee's own document among it.
 */

type Modifier = 'alt' | 'control' | 'meta' | 'shift';

/** Playwright's names for the keys that type no character of their own, as Electron's key codes. */
const NAMED_KEYS = new Map<string, string>([
	['ArrowDown', 'Down'],
	['ArrowLeft', 'Left'],
	['ArrowRight', 'Right'],
	['ArrowUp', 'Up'],
	['Backspace', 'Backspace'],
	['Delete', 'Delete'],
	['End', 'End'],
	['Enter', 'Enter'],
	['Escape', 'Escape'],
	['Home', 'Home'],
	['Insert', 'Insert'],
	['PageDown', 'PageDown'],
	['PageUp', 'PageUp'],
	['Space', 'Space'],
	['Tab', 'Tab'],
	...Array.from({ length: 12 }, (_unused, index): [string, string] => [
		`F${index + 1}`,
		`F${index + 1}`,
	]),
]);
const MODIFIERS = new Map<string, Modifier>([
	['Alt', 'alt'],
	['Control', 'control'],
	['ControlOrMeta', process.platform === 'darwin' ? 'meta' : 'control'],
	['Meta', 'meta'],
	['Shift', 'shift'],
]);

/** One press of a key: its code, its modifiers, and the text it types, if any. */
export interface KeyStroke {
	readonly keyCode: string;
	readonly modifiers: readonly Modifier[];
	readonly text: string | null;
}

/** The key a character of a page's printable ASCII stands for, which types that character. */
function printableKey(name: string): string | undefined {
	const letter = /^Key([A-Z])$/u.exec(name)?.[1];
	if (letter !== undefined) return letter.toLowerCase();
	const digit = /^Digit([0-9])$/u.exec(name)?.[1];
	if (digit !== undefined) return digit;
	return /^[!-~]$/u.test(name) ? name : undefined;
}

/** The key `key` names Playwright's way, modifiers first, as in `Control+a`; null for one unknown. */
export function keyStroke(key: string): KeyStroke | null {
	const parts = key.split('+');
	let name = parts.at(-1) ?? '';
	let modifierNames = parts.slice(0, -1);
	if (name === '') {
		// A last `+` is the plus key itself, as in `Control++`.
		if (parts.length < 2 || parts.at(-2) !== '') return null;
		name = '+';
		modifierNames = parts.slice(0, -2);
	}
	const modifiers: Modifier[] = [];
	for (const modifierName of modifierNames) {
		const modifier = MODIFIERS.get(modifierName);
		if (modifier === undefined) return null;
		modifiers.push(modifier);
	}
	const plain = !modifiers.some((modifier) => modifier !== 'shift');
	const named = NAMED_KEYS.get(name);
	if (named !== undefined) {
		let typed: string | null = null;
		if (plain && named === 'Enter') typed = '\r';
		if (plain && named === 'Space') typed = ' ';
		return { keyCode: named, modifiers, text: typed };
	}
	const character = printableKey(name);
	if (character === undefined) return null;
	const shifted = modifiers.includes('shift') ? character.toUpperCase() : character;
	return { keyCode: character, modifiers, text: plain ? shifted : null };
}

/** The keyboard events of Electron that press `stroke` and let it go. */
export function strokeEvents(stroke: KeyStroke): KeyboardInputEvent[] {
	const { keyCode, text } = stroke;
	const modifiers = [...stroke.modifiers];
	return [
		{ keyCode, modifiers, type: 'keyDown' },
		...(text === null ? [] : [{ keyCode: text, modifiers, type: 'char' as const }]),
		{ keyCode, modifiers, type: 'keyUp' },
	];
}

/** The commands of the Edit menu, as Electron's web contents name them. */
export type EditCommand =
	| 'copy'
	| 'cut'
	| 'delete'
	| 'paste'
	| 'pasteAndMatchStyle'
	| 'redo'
	| 'selectAll'
	| 'undo';

const MENU_COMMANDS = new Map<string, EditCommand>([
	['meta+a', 'selectAll'],
	['meta+c', 'copy'],
	['meta+shift+z', 'redo'],
	['meta+v', 'paste'],
	['meta+x', 'cut'],
	['meta+z', 'undo'],
]);

/**
 * The command of the Edit menu that a key down runs on macOS: Chromium leaves these keys to the menu
 * there, which Electron's key events never reach, and runs the commands itself elsewhere.
 */
export function menuCommand({ keyCode, modifiers = [] }: KeyboardInputEvent): EditCommand | null {
	if (process.platform !== 'darwin') return null;
	const key = [...[...modifiers].sort(), keyCode.toLowerCase()].join('+');
	return MENU_COMMANDS.get(key) ?? null;
}

/** The key that types `character`, for a character a keyboard types, else null. */
export function typedStroke(character: string): KeyStroke | null {
	if (character === '\n' || character === '\r')
		return { keyCode: 'Enter', modifiers: [], text: '\r' };
	if (character === '\t') return { keyCode: 'Tab', modifiers: [], text: null };
	if (character === ' ') return { keyCode: 'Space', modifiers: [], text: ' ' };
	return /^[!-~]$/u.test(character) ? { keyCode: character, modifiers: [], text: character } : null;
}

/** A key event of the DevTools protocol, `Input.dispatchKeyEvent`'s parameters that Electron needs. */
export interface ProtocolKeyEvent {
	readonly key?: string | undefined;
	readonly modifiers?: number | undefined;
	readonly text?: string | undefined;
	readonly type: 'char' | 'keyDown' | 'keyUp' | 'rawKeyDown';
}

/** The protocol's modifier bits, as Electron names them. */
const PROTOCOL_MODIFIERS: readonly (readonly [number, Modifier])[] = [
	[1, 'alt'],
	[2, 'control'],
	[4, 'meta'],
	[8, 'shift'],
];

/** Electron's key code for the key the DOM names `key`, else null. */
function electronKeyCode(key: string | undefined): string | null {
	if (key === undefined || key === '') return null;
	if (key === ' ') return 'Space';
	const named = NAMED_KEYS.get(key);
	if (named !== undefined) return named;
	return [...key].length === 1 ? key : null;
}

/**
 * The keyboard events of Electron that stand for the protocol's key event `event`: a key down types
 * its text as a person's press does, a raw key down types nothing, and a char only types.
 */
export function protocolKeyEvents(event: ProtocolKeyEvent): KeyboardInputEvent[] {
	const bits = event.modifiers ?? 0;
	const modifiers = PROTOCOL_MODIFIERS.filter(([bit]) => (bits & bit) !== 0).map(
		([, name]) => name,
	);
	const text = event.text ?? '';
	const keyCode = electronKeyCode(event.key) ?? electronKeyCode(text);
	switch (event.type) {
		case 'char':
			return text === '' ? [] : [{ keyCode: text, modifiers, type: 'char' }];
		case 'keyUp':
			return keyCode === null ? [] : [{ keyCode, modifiers, type: 'keyUp' }];
		case 'keyDown':
		case 'rawKeyDown': {
			const events: KeyboardInputEvent[] =
				keyCode === null ? [] : [{ keyCode, modifiers, type: 'keyDown' }];
			if (event.type === 'keyDown' && text !== '')
				events.push({ keyCode: text, modifiers, type: 'char' });
			return events;
		}
	}
}
