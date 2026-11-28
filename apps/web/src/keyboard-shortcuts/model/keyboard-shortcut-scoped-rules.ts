import {
	findKeyboardShortcutScopedConflict,
	findKeyboardShortcutScopedShadow,
	keyboardShortcutScopedDeclarations,
	normalizeKeyboardShortcutScopedSequence,
} from './keyboard-shortcut-scoped-catalog';
import {
	readKeyboardShortcutSteps,
	writeKeyboardShortcutSteps,
} from './keyboard-shortcut-steps-storage';

/**
 * What Settings and its storage apply to the File Bar family's shortcuts beyond the window's own:
 * their declarations, the keys each scope takes, their conflicts and shadows, and the v2 record.
 * `loadKeyboardShortcutScopedRules()` loads them as a chunk of their own, so a window that does not
 * offer the File Bar carries none of them.
 */
export const KEYBOARD_SHORTCUT_SCOPED_RULES = Object.freeze({
	declarations: keyboardShortcutScopedDeclarations,
	findConflict: findKeyboardShortcutScopedConflict,
	findShadow: findKeyboardShortcutScopedShadow,
	normalize: normalizeKeyboardShortcutScopedSequence,
	readSteps: readKeyboardShortcutSteps,
	writeSteps: writeKeyboardShortcutSteps,
});

export type KeyboardShortcutScopedRules = typeof KEYBOARD_SHORTCUT_SCOPED_RULES;
