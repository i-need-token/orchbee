import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';

/** Whether the browser pastes on a press: Cmd+V on a Mac and Ctrl+V elsewhere, by the letter typed. */
export function isBrowserPastePress(
	event: Pick<KeyboardEvent, 'altKey' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'>,
	platform: WorkbenchShortcutPlatform,
): boolean {
	const apple = platform === 'apple';
	return (
		event.key.toLowerCase() === 'v' &&
		event.metaKey === apple &&
		event.ctrlKey !== apple &&
		!event.altKey &&
		!event.shiftKey
	);
}
