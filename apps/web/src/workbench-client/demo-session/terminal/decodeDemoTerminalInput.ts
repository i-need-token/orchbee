import type { ProjectedTerminalCommand } from '@orchbee/workbench-client-protocol';

import type { DemoTerminalInput } from './demo-program';

type KeyInputPayload = Extract<ProjectedTerminalCommand, { readonly kind: 'key-input' }>['payload'];

/** The keyboard's Enter keys: Enter is the one key a demo program answers. */
const ENTER_KEYS: ReadonlySet<KeyInputPayload['key']> = new Set(['Enter', 'NumpadEnter']);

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
	if (meta || control) return [];
	if (ENTER_KEYS.has(payload.key)) return [{ key: 'enter', kind: 'key' }];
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
