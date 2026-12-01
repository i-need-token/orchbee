import { fileExplorerMessages, type IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitDecorations } from '../../file-overlay';
import type { FileWorkspaceSession } from '../../file-session';
import { followScmPathDecorations, type ScmPathDecorations } from '../../source-control';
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
	let followed: {
		readonly decorations: ScmPathDecorations;
		readonly release: () => void;
		uses: number;
	} | null = null;
	const follow = (start: (decorations: ScmPathDecorations) => () => void): (() => void) => {
		followed ??= { ...followScmPathDecorations(session), uses: 0 };
		const following = followed;
		following.uses += 1;
		const stop = start(following.decorations);
		return () => {
			stop();
			following.uses -= 1;
			if (following.uses > 0) return;
			following.release();
			followed = null;
		};
	};
	return {
		decorationOf: (path, folder = false) => {
			const decoration = followed?.decorations.decorationOf(path, folder);
			if (decoration === undefined) return null;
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
		show: (path) => follow((decorations) => decorations.show(path)),
		subscribe: (listener) => follow((decorations) => decorations.subscribe(listener)),
		version: () => followed?.decorations.version ?? 0,
	};
}
