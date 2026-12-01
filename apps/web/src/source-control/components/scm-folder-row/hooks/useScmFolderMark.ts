import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ScmStatusColor } from '../../../model/scm-resource';
import type { ScmPathDecoration, ScmPathDecorations } from '../../../model/ScmPathDecorations';
import type { ScmChangeMark } from '../../scm-change-row/ScmChangeRow';

function subscribeToNothing(): () => void {
	return () => undefined;
}

/** The dot's color as VS Code merges decorations: the folder's own, then that of what lies below. */
function dotColor({ descendant, ignored, own }: ScmPathDecoration): ScmStatusColor | null {
	if (descendant === null) return null;
	return own?.color ?? (ignored ? 'ignored' : descendant.color);
}

/**
 * VS Code's dot on a folder's row, for the changes of the working tree below it whatever the row
 * lists. The row follows the decorations, and tells them that it shows, so Git is asked whether it
 * ignores the folder.
 */
export function useScmFolderMark(
	decorations: ScmPathDecorations | null,
	path: string,
): ScmChangeMark | null {
	const intl = useOrchbeeIntl();
	React.useSyncExternalStore(
		decorations?.subscribe ?? subscribeToNothing,
		() => decorations?.version ?? 0,
	);
	React.useEffect(() => decorations?.show(path), [decorations, path]);
	const color = decorations === null ? null : dotColor(decorations.decorationOf(path, true));
	if (color === null) return null;
	return {
		color,
		letters: null,
		text: intl.formatMessage(fileExplorerMessages.containsEmphasizedItems),
	};
}
