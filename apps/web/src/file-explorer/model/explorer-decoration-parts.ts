import type { IntlShape } from '@orchbee/i18n';

import {
	SCM_INCOMING_MARKS,
	SCM_STATUS_MESSAGES,
	type ScmFileDecoration,
	type ScmStatusColor,
} from '../../source-control';
import type { ExplorerGitDecoration } from './ExplorerGitDecorations';

/** One decoration of a path, of the several that VS Code's decorations service merges. */
export interface ExplorerDecorationPart {
	readonly color: ScmStatusColor | null;
	readonly letter: string;
	readonly tooltip: string;
}

/** Git's gray for a path it ignores, which has no letter or hover text, as VS Code gives it. */
const IGNORED_PART: ExplorerDecorationPart = { color: 'ignored', letter: '', tooltip: '' };

/** A change's own decoration. */
export function explorerChangePart(
	{ color, letter, status }: ScmFileDecoration,
	intl: IntlShape,
): ExplorerDecorationPart {
	return { color, letter, tooltip: intl.formatMessage(SCM_STATUS_MESSAGES[status]) };
}

/**
 * Git's decorations of a path itself, in VS Code's order: what its upstream changed, its own change,
 * and that Git ignores it.
 */
export function explorerGitParts(
	{ ignored, incoming, own }: ExplorerGitDecoration,
	intl: IntlShape,
): readonly ExplorerDecorationPart[] {
	const parts: ExplorerDecorationPart[] = [];
	if (incoming !== null) {
		const { letter, tooltip } = SCM_INCOMING_MARKS[incoming];
		parts.push({ color: null, letter, tooltip: intl.formatMessage(tooltip) });
	}
	if (own !== null) parts.push(explorerChangePart(own, intl));
	if (ignored) parts.push(IGNORED_PART);
	return parts;
}

/**
 * Decorations merged as VS Code's decorations service does: the first color, the letters joined with
 * commas and the distinct hover texts with bullets.
 */
export function mergeExplorerParts(
	parts: readonly ExplorerDecorationPart[],
): ExplorerDecorationPart {
	const letters = parts.map(({ letter }) => letter).filter((letter) => letter !== '');
	const tooltips = new Set(parts.map(({ tooltip }) => tooltip).filter((text) => text !== ''));
	return {
		color: parts.find(({ color }) => color !== null)?.color ?? null,
		letter: letters.join(', '),
		tooltip: [...tooltips].join(' • '),
	};
}
