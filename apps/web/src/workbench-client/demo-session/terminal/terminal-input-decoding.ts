import type { ProjectedTerminalCommand } from '@orchbee/workbench-client-protocol';

import type { DemoKey, DemoTerminalInput } from './demo-program';

type KeyInputPayload = Extract<ProjectedTerminalCommand, { readonly kind: 'key-input' }>['payload'];

const NAMED_KEYS: Readonly<Partial<Record<KeyInputPayload['key'], DemoKey>>> = {
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right',
	ArrowUp: 'up',
	Backspace: 'backspace',
	Delete: 'delete',
	End: 'end',
	Enter: 'enter',
	Escape: 'escape',
	Home: 'home',
	NumpadEnter: 'enter',
	Tab: 'tab',
};

const CONTROL_KEYS: Readonly<Partial<Record<KeyInputPayload['key'], DemoKey>>> = {
	KeyA: 'home',
	KeyC: 'interrupt',
	KeyD: 'end-of-input',
	KeyE: 'end',
	KeyL: 'clear-screen',
	KeyU: 'kill-line',
};

/** The keys a terminal's keyboard sends as one control character. */
const CONTROL_BYTES: Readonly<Partial<Record<number, DemoKey>>> = {
	0x01: 'home',
	0x03: 'interrupt',
	0x04: 'end-of-input',
	0x05: 'end',
	0x08: 'backspace',
	0x09: 'tab',
	0x0a: 'enter',
	0x0c: 'clear-screen',
	0x0d: 'enter',
	0x15: 'kill-line',
	0x7f: 'backspace',
};

/** The keys a terminal's keyboard sends as a sequence that ends in a letter, in either cursor mode. */
const CURSOR_FINALS: Readonly<Partial<Record<string, DemoKey>>> = {
	A: 'up',
	B: 'down',
	C: 'right',
	D: 'left',
	F: 'end',
	H: 'home',
};

/** The keys a terminal's keyboard sends as a numbered sequence that ends in a tilde. */
const TILDE_NUMBERS: Readonly<Partial<Record<string, DemoKey>>> = {
	'1': 'home',
	'3': 'delete',
	'4': 'end',
	'7': 'home',
	'8': 'end',
};
const ESCAPE = '\u001b';

/**
 * What a person typed into a terminal, as the program reads it: a named key, or text with every line
 * break read as Enter. Key releases, unfinished composition and keys the demo has no use for read as
 * nothing.
 */
export function decodeDemoTerminalInput(
	command: ProjectedTerminalCommand,
): readonly DemoTerminalInput[] {
	switch (command.kind) {
		case 'key-input':
			return decodeKey(command.payload);
		case 'paste-input':
		case 'text-input':
			return splitLines(command.payload.text);
		default:
			return [];
	}
}

/**
 * What a terminal's keyboard sent, as the program reads it: the bytes a terminal writes for a key, in
 * either cursor mode, read as that key, and everything printable as text. An escape before another
 * character is Alt with that key, which demo programs leave be; an escape that ends the bytes is the
 * Escape key. Keys with modifiers the demo has no use for read as nothing.
 */
export function decodeDemoTerminalBytes(bytes: Uint8Array): readonly DemoTerminalInput[] {
	const characters = [...new TextDecoder().decode(bytes)];
	const inputs: DemoTerminalInput[] = [];
	let pending = '';
	const settle = (): void => {
		if (pending.length > 0) inputs.push({ kind: 'text', text: pending });
		pending = '';
	};
	const press = (key: DemoKey | undefined): void => {
		settle();
		if (key !== undefined) inputs.push({ key, kind: 'key' });
	};
	let index = 0;
	while (index < characters.length) {
		const character = characters[index] ?? '';
		index += 1;
		if (character === ESCAPE) {
			const next = characters[index];
			if (next === undefined) {
				press('escape');
			} else if (next === '[') {
				// A control sequence: its parameters, then one final character from @ to ~.
				let parameters = '';
				let final = '';
				for (index += 1; index < characters.length; index += 1) {
					const part = characters[index] ?? '';
					if (part >= '@' && part <= '~') {
						final = part;
						index += 1;
						break;
					}
					parameters += part;
				}
				if (final === '~') press(TILDE_NUMBERS[parameters]);
				else press(parameters === '' ? CURSOR_FINALS[final] : undefined);
			} else if (next === 'O') {
				press(CURSOR_FINALS[characters[index + 1] ?? '']);
				index += 2;
			} else {
				press(undefined);
				index += 1;
			}
			continue;
		}
		const code = character.codePointAt(0) ?? 0;
		if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
			press(CONTROL_BYTES[code]);
			continue;
		}
		pending += character;
	}
	settle();
	return inputs;
}

/** A paste into a terminal, as the program reads it: its text, with every line break read as Enter. */
export function decodeDemoTerminalPaste(bytes: Uint8Array): readonly DemoTerminalInput[] {
	return splitLines(new TextDecoder().decode(bytes));
}

function decodeKey(payload: KeyInputPayload): readonly DemoTerminalInput[] {
	if (payload.action === 'release' || payload.composing) return [];
	const { alt, control, meta } = payload.modifiers;
	if (meta) return [];
	if (control) {
		const key = alt ? undefined : CONTROL_KEYS[payload.key];
		return key === undefined ? [] : [{ key, kind: 'key' }];
	}
	const named = NAMED_KEYS[payload.key];
	if (named !== undefined) return [{ key: named, kind: 'key' }];
	return payload.text.length === 0 || alt ? [] : splitLines(payload.text);
}

function splitLines(text: string): readonly DemoTerminalInput[] {
	const inputs: DemoTerminalInput[] = [];
	let pending = '';
	let previous = '';
	for (const character of text) {
		if (character === '\r' || (character === '\n' && previous !== '\r')) {
			if (pending.length > 0) inputs.push({ kind: 'text', text: pending });
			pending = '';
			inputs.push({ key: 'enter', kind: 'key' });
		} else if (character >= ' ' && character !== '\u007f') {
			pending += character;
		}
		previous = character;
	}
	if (pending.length > 0) inputs.push({ kind: 'text', text: pending });
	return inputs;
}
