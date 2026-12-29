import { fileExplorerMessages, type IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitDecorations } from '../../file-overlay';
import type { FileWorkspaceSession } from '../../file-session';
import { scmPathDecorationsOf } from '../../source-control';
import {
	explorerChangePart,
	explorerGitParts,
	mergeExplorerParts,
} from './explorer-decoration-parts';

/**
 * The Explorer's Git decorations for the overlay's tabs and breadcrumbs, said in `intl`'s locale. They
 * follow the session while any of them does.
 */
export function explorerOverlayDecorations(
	session: FileWorkspaceSession,
	intl: IntlShape,
): FileOverlayGitDecorations {
	const decorations = scmPathDecorationsOf(session);
	const follow = (start: () => () => void): (() => void) => {
		const rest = decorations.wake();
		const stop = start();
		return () => {
			stop();
			rest();
		};
	};
	return {
		decorationOf: (path, folder = false) => {
			const decoration = decorations.decorationOf(path, folder);
			const { descendant, own } = decoration;
			// A submodule is a folder, which no tab shows.
			const hidden = own?.color === 'submodule' && !folder;
			const parts = [...explorerGitParts(hidden ? { ...decoration, own: null } : decoration, intl)];
			if (descendant !== null) parts.push(explorerChangePart(descendant, intl));
			if (parts.length === 0) return null;
			const { color, letter, tooltip } = mergeExplorerParts(parts);
			if (descendant === null) return { below: false, color, letter, tooltip };
			const below = intl.formatMessage(fileExplorerMessages.containsEmphasizedItems);
			return { below: true, color, letter: '', tooltip: below };
		},
		show: (path) => follow(() => decorations.show(path)),
		subscribe: (listener) => follow(() => decorations.subscribe(listener)),
		version: () => decorations.version,
	};
}
