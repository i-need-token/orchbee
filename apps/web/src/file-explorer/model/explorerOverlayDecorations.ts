import { fileExplorerMessages, type IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitDecoration, FileOverlayGitDecorations } from '../../file-overlay';
import type { FileWorkspaceSession } from '../../file-session';
import { SCM_STATUS_MESSAGES } from '../../source-control';
import { ExplorerGitDecorations } from './ExplorerGitDecorations';

const IGNORED: FileOverlayGitDecoration = {
	below: false,
	color: 'ignored',
	letter: '',
	tooltip: '',
};

/**
 * The Explorer's Git decorations for the overlay's tabs and breadcrumbs, said in `intl`'s locale. They
 * follow the session while any of them does.
 */
export function explorerOverlayDecorations(
	session: FileWorkspaceSession,
	intl: IntlShape,
): FileOverlayGitDecorations {
	let followed: { readonly decorations: ExplorerGitDecorations; uses: number } | null = null;
	const follow = (start: (decorations: ExplorerGitDecorations) => () => void): (() => void) => {
		followed ??= { decorations: new ExplorerGitDecorations(session), uses: 0 };
		const following = followed;
		following.uses += 1;
		const stop = start(following.decorations);
		return () => {
			stop();
			following.uses -= 1;
			if (following.uses > 0) return;
			following.decorations.dispose();
			followed = null;
		};
	};
	return {
		decorationOf: (path, folder = false) => {
			const decoration = followed?.decorations.decorationOf(path, folder);
			if (decoration === undefined) return null;
			const { descendant, ignored, own } = decoration;
			if (descendant !== null) {
				let { color } = descendant;
				if (own !== null) ({ color } = own);
				else if (ignored) ({ color } = IGNORED);
				return {
					below: true,
					color,
					letter: '',
					tooltip: intl.formatMessage(fileExplorerMessages.containsEmphasizedItems),
				};
			}
			// A submodule is a folder, which no tab shows.
			if (own === null || (own.color === 'submodule' && !folder)) return ignored ? IGNORED : null;
			return {
				below: false,
				color: own.color,
				letter: own.letter,
				tooltip: intl.formatMessage(SCM_STATUS_MESSAGES[own.status]),
			};
		},
		show: (path) => follow((decorations) => decorations.show(path)),
		subscribe: (listener) => follow((decorations) => decorations.subscribe(listener)),
		version: () => followed?.decorations.version ?? 0,
	};
}
