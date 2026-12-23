import type { GitGraphStash, GitWorktree } from '../../file-session';
import { NO_ROW } from '../graph/graph-rows';
import { rowOfKey, rowTarget } from './graph-row-keys';
import type { GraphSelection } from './graph-selection';
import type { ShownHistory } from './shown-history';

/** Two versions to compare: from one commit's files to another's, or to the files as they are now. */
export interface GraphComparison {
	readonly from: string;
	readonly to: string | null;
}

/** What the details tell of. */
export type GraphSubject =
	| { readonly commit: string; readonly kind: 'commit' }
	/** Several commits, as the graph lists them. */
	| { readonly commits: readonly string[]; readonly kind: 'commits' }
	| { readonly comparison: GraphComparison; readonly kind: 'comparison' }
	| { readonly kind: 'stash'; readonly stash: GitGraphStash }
	| { readonly kind: 'uncommitted' }
	/** Another working tree's uncommitted changes. */
	| { readonly kind: 'worktree'; readonly worktree: GitWorktree };

function subjectOfRow({ extras }: ShownHistory, key: string): GraphSubject | null {
	const target = rowTarget(key);
	switch (target.kind) {
		case 'commit':
		case 'uncommitted':
			return target;
		case 'stash': {
			const found = extras.find(
				(extra) => extra.kind === 'stash' && extra.stash.commit === target.commit,
			);
			return found?.kind === 'stash' ? found : null;
		}
		case 'worktree': {
			const found = extras.find(
				(extra) => extra.kind === 'worktree' && extra.worktree.path === target.path,
			);
			return found?.kind === 'worktree' ? found : null;
		}
	}
}

/** The two versions two chosen rows stand for, the older one first; null where one has none here. */
function comparisonOf(history: ShownHistory, keys: readonly string[]): GraphComparison | null {
	const versions = keys.map((key) => {
		const target = rowTarget(key);
		if (target.kind === 'worktree') return null;
		return target.kind === 'uncommitted'
			? { row: NO_ROW, version: null }
			: { row: rowOfKey(history, key), version: target.commit };
	});
	const [one, other] = versions;
	if (one === null || one === undefined || other === null || other === undefined) return null;
	const [newer, older] = one.row < other.row ? [one, other] : [other, one];
	return older.version === null ? null : { from: older.version, to: newer.version };
}

/**
 * What the details tell of: the versions compared on purpose, else what is chosen. Two rows are
 * compared, as a person chooses two to see how they differ.
 */
export function graphSubject(
	history: ShownHistory,
	{ active, chosen }: GraphSelection,
	compared: GraphComparison | null,
): GraphSubject | null {
	if (compared !== null) return { comparison: compared, kind: 'comparison' };
	const [only, ...others] = chosen;
	if (only === undefined) return null;
	if (others.length === 0) return subjectOfRow(history, only);
	const comparison = others.length === 1 ? comparisonOf(history, chosen) : null;
	if (comparison !== null) return { comparison, kind: 'comparison' };
	const commits = chosen
		.filter((key) => rowTarget(key).kind === 'commit')
		.sort((one, other) => rowOfKey(history, one) - rowOfKey(history, other));
	return commits.length > 1 ? { commits, kind: 'commits' } : subjectOfRow(history, active ?? only);
}
