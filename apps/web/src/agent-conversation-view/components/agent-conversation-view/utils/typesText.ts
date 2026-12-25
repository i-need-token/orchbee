import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';

/**
 * Whether a key puts something into a text field: a character, also one typed with AltGr or, on a Mac,
 * with Option, or a paste. A space counts for none, as it presses a button and scrolls a list.
 */
export function typesText(event: KeyboardEvent, platform: KeyboardShortcutPlatform): boolean {
	const { altKey, ctrlKey, key, metaKey, shiftKey } = event;
	if (event.isComposing || key.length !== 1 || key === ' ') return false;
	const apple = platform === 'apple';
	const pastes = key.toLowerCase() === 'v' && metaKey === apple && ctrlKey !== apple;
	if (pastes && !altKey && !shiftKey) return true;
	if (event.getModifierState('AltGraph')) return true;
	return !ctrlKey && !metaKey && (!altKey || apple);
}
