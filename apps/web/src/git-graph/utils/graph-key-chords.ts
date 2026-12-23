import type { KeyboardShortcutChord } from '@orchbee/keyboard-shortcuts';

/** The keys the list of commits moves by, which reach further rows with Shift. */
const MOVES = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'];

/** The keys a graph answers itself while it has them, so that no wider binding takes them. */
export const GRAPH_KEY_CHORDS: readonly KeyboardShortcutChord[] = [
	...MOVES.flatMap((code): readonly KeyboardShortcutChord[] => [
		{ code, modifiers: [] },
		{ code, modifiers: ['shift'] },
	]),
	{ code: 'ArrowLeft', modifiers: [] },
	{ code: 'ArrowRight', modifiers: [] },
	{ code: 'Enter', modifiers: [] },
	{ code: 'Escape', modifiers: [] },
	{ code: 'F10', modifiers: ['shift'] },
	{ code: 'KeyF', modifiers: ['mod'] },
];
