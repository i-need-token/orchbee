import {
	keyboardShortcutChordKey,
	type KeyboardShortcutChord,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';

import { codeEditorKeyChords } from '../../../../../../../../../../../code-editor-keys';

/** The editor's keys that VS Code's search editor takes: Select All Matches and Toggle Context Lines. */
const TAKEN: Readonly<Record<KeyboardShortcutPlatform, readonly KeyboardShortcutChord[]>> = {
	apple: [
		{ code: 'KeyL', modifiers: ['mod', 'shift'] },
		{ code: 'KeyL', modifiers: ['alt', 'mod'] },
	],
	standard: [
		{ code: 'KeyL', modifiers: ['mod', 'shift'] },
		{ code: 'KeyL', modifiers: ['alt'] },
	],
};

const yieldsByKeys = new Map<readonly KeyboardShortcutChord[], readonly KeyboardShortcutChord[]>();

/**
 * The keys the editor of a search's results keeps from wider scopes. The same array returns for the
 * same editor's keys.
 */
export function searchEditorYields(
	platform: KeyboardShortcutPlatform,
	userAgent: string,
): readonly KeyboardShortcutChord[] {
	const bound = codeEditorKeyChords(platform, userAgent);
	const cached = yieldsByKeys.get(bound);
	if (cached !== undefined) return cached;
	const taken = new Set(TAKEN[platform].map((chord) => keyboardShortcutChordKey(chord, platform)));
	const yields = Object.freeze(
		bound.filter((chord) => !taken.has(keyboardShortcutChordKey(chord, platform))),
	);
	yieldsByKeys.set(bound, yields);
	return yields;
}
