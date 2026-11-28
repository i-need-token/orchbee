import type { KeyboardShortcutScopedRules } from './keyboard-shortcut-scoped-rules';

/**
 * Loads the File Bar family's shortcut rules as a chunk of their own. A window that offers the File
 * Bar awaits them with the File Bar's host, before it builds its shortcut settings.
 */
export async function loadKeyboardShortcutScopedRules(): Promise<KeyboardShortcutScopedRules> {
	const { KEYBOARD_SHORTCUT_SCOPED_RULES } = await import('./keyboard-shortcut-scoped-rules');
	return KEYBOARD_SHORTCUT_SCOPED_RULES;
}
