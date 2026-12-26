import type { KeyboardShortcutChord, KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

/** The ways a find can read its text; a content's find offers those it has. */
export type FindBarOptionName = 'caseSensitive' | 'regex' | 'wholeWord';

/**
 * The fixed keys that switch a find bar's options while the bar has the keys, the same in every
 * content, like Enter and Escape. Apple adds Command because Option with a letter types a character
 * there.
 */
export const FIND_BAR_OPTION_KEYS: Readonly<
	Record<FindBarOptionName, Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>>>
> = {
	caseSensitive: {
		apple: { code: 'KeyC', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyC', modifiers: ['alt'] },
	},
	regex: {
		apple: { code: 'KeyR', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyR', modifiers: ['alt'] },
	},
	wholeWord: {
		apple: { code: 'KeyW', modifiers: ['alt', 'mod'] },
		standard: { code: 'KeyW', modifiers: ['alt'] },
	},
};
