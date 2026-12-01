import { fileExplorerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { ScmStatusColor } from '../../../../source-control';
import type { ExplorerGitDecorations } from '../../../model/ExplorerGitDecorations';
import {
	explorerChangePart,
	explorerGitParts,
	mergeExplorerParts,
	type ExplorerDecorationPart,
} from '../../../model/explorer-decoration-parts';
import type { ExplorerItem } from '../../../model/explorer-item';

/** What sits at a row's far end: its letters, or the dot that stands for changes below a folder. */
type ExplorerRowBadge =
	| { readonly kind: 'descendants' }
	| { readonly kind: 'letters'; readonly text: string };

/** A row's decorations, merged. */
export interface ExplorerRowDecoration {
	readonly badge: ExplorerRowBadge | null;
	/** The color of the row's name and badge; null leaves them their own. */
	readonly color: ScmStatusColor | null;
	/** The badge's accessible name and tooltip. */
	readonly tooltip: string;
}

function subscribeToNothing(): () => void {
	return () => undefined;
}

/**
 * A row's decorations as VS Code's Explorer draws them: Git's, from the session's decorations,
 * which the row follows and tells that it shows, so Git is asked whether it ignores the path, and
 * after them the Explorer's own mark for a link or for an entry that is neither a file nor a folder.
 * Changes below a folder turn its letters into a dot that says so.
 */
export function useExplorerRowDecoration(
	decorations: ExplorerGitDecorations | null,
	item: ExplorerItem,
): ExplorerRowDecoration | null {
	const intl = useOrchbeeIntl();
	React.useSyncExternalStore(
		decorations?.subscribe ?? subscribeToNothing,
		() => decorations?.version ?? 0,
	);
	React.useEffect(() => decorations?.show(item.path), [decorations, item.path]);
	const git = decorations?.decorationOf(item.path, item.directory) ?? null;
	const parts: ExplorerDecorationPart[] = git === null ? [] : [...explorerGitParts(git, intl)];
	const descendant = git?.descendant ?? null;
	if (descendant !== null) parts.push(explorerChangePart(descendant, intl));
	if (item.entry?.symlink === true) {
		const tooltip = intl.formatMessage(fileExplorerMessages.symbolicLink);
		parts.push({ color: null, letter: '⤷', tooltip });
	} else if (item.entry?.type === 'unknown') {
		const tooltip = intl.formatMessage(fileExplorerMessages.unknownType);
		parts.push({ color: null, letter: '?', tooltip });
	}
	if (parts.length === 0) return null;
	const { color, letter, tooltip } = mergeExplorerParts(parts);
	if (descendant !== null) {
		return {
			badge: { kind: 'descendants' },
			color,
			tooltip: intl.formatMessage(fileExplorerMessages.containsEmphasizedItems),
		};
	}
	return { badge: letter === '' ? null : { kind: 'letters', text: letter }, color, tooltip };
}
