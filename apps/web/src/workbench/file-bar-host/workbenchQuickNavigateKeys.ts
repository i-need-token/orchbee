import { keyboardShortcutChordModifiers } from '@orchbee/keyboard-shortcuts';

import type { WorkbenchQuickNavigateKeys } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type { WorkbenchScopedShortcutBinding } from '../utils/workbench-shortcuts';

/**
 * The chords whose modifier keys a quick navigate waits on, as VS Code's waits on those of every
 * one-chord binding of the Action that moved it.
 */
export function workbenchQuickNavigateKeys(
	bindings: readonly WorkbenchScopedShortcutBinding[],
	actionId: string,
	platform: WorkbenchShortcutPlatform,
): readonly WorkbenchQuickNavigateKeys[] {
	return bindings.flatMap(({ definition, sequence }) =>
		definition.actionId === actionId && sequence.length === 1
			? [keyboardShortcutChordModifiers(sequence[0], platform)]
			: [],
	);
}
