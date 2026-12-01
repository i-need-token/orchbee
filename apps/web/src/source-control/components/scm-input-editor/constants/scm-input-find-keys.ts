import type { KeyboardShortcutChord, KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

type Modifiers = KeyboardShortcutChord['modifiers'];

function keys(codes: readonly string[], modifiers: Modifiers): readonly KeyboardShortcutChord[] {
	return codes.map((code) => ({ code, modifiers }));
}

const SHARED = [
	...keys(['F3'], []),
	...keys(['F3'], ['shift']),
	...keys(['F3', 'KeyF'], ['mod']),
	...keys(['F3'], ['mod', 'shift']),
];

/** The keys that change how Monaco's find matches: case, whole words, regex, selection, kept case. */
const OPTIONS = ['KeyC', 'KeyW', 'KeyR', 'KeyL', 'KeyP'];

/**
 * The keys of Monaco's find, which VS Code's SCM input leaves out: the input's editor keeps them from
 * wider bindings and does nothing for them.
 */
export const SCM_INPUT_FIND_KEYS: Record<
	KeyboardShortcutPlatform,
	readonly KeyboardShortcutChord[]
> = {
	apple: [
		...SHARED,
		...keys(['KeyE', 'KeyG'], ['mod']),
		...keys(['KeyG'], ['mod', 'shift']),
		...keys(['KeyF', ...OPTIONS], ['alt', 'mod']),
	],
	standard: [...SHARED, ...keys(['KeyH'], ['mod']), ...keys(OPTIONS, ['alt'])],
};
