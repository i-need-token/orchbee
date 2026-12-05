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
