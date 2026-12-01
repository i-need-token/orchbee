import type { IntlShape } from '@orchbee/i18n';

import type { FileOverlayGitDecoration, FileOverlayGitDecorations } from '../../file-overlay';
import type { FileWorkspaceSession } from '../../file-session';
import { SCM_STATUS_MESSAGES } from '../../source-control';
import { ExplorerGitDecorations } from './ExplorerGitDecorations';

const IGNORED: FileOverlayGitDecoration = { color: 'ignored', letter: '', tooltip: '' };

/**
 * The Explorer's Git decorations of files for the overlay's tabs, said in `intl`'s locale. They follow
 * the session while any tab does.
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
		decorationOf: (path) => {
			const decoration = followed?.decorations.decorationOf(path, false);
			if (decoration === undefined) return null;
			const { ignored, own } = decoration;
			// A submodule is a folder, which no tab shows.
			if (own === null || own.color === 'submodule') return ignored ? IGNORED : null;
			return {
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
