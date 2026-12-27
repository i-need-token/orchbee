import type { GitRepositorySummary } from '../../file-session';
import { isAncestor } from '../graph/graph-queries';
import { NO_ROW } from '../graph/graph-rows';
import type { GraphSubject } from './graphSubject';
import type { ReadHistory } from './shown-history';

/** The versions a change lies between: null before for nothing, null after for the files as they are now. */
export interface GraphVersions {
	readonly from: string | null;
	readonly to: string | null;
}

/** A tag that may have a message, by its full name and the object that holds the message. */
interface GraphTagObject {
	readonly name: string;
	readonly object: string;
}

/** What to read for what the details tell of. */
export interface GraphReadRequest {
	/** The commit to read in full; null for none. */
	readonly commit: string | null;
	/** Which status of the working tree the changes are read at; 0 where they do not end in it. */
	readonly revision: number;
	/** The tags on the commit to read in full. */
	readonly tags: readonly GraphTagObject[];
	/** Whether files Git does not track yet count as added. */
	readonly untracked: boolean;
	readonly versions: readonly GraphVersions[];
}

/** Whether two requests ask for the same thing, though the working tree may have moved between them. */
export function asksTheSame(one: GraphReadRequest | null, other: GraphReadRequest | null): boolean {
	if (one === null || other === null) return one === other;
	return (
		one.commit === other.commit &&
		one.untracked === other.untracked &&
		one.tags.length === other.tags.length &&
		one.tags.every(({ name, object }, at) => {
			const tag = other.tags[at];
			return name === tag?.name && object === tag.object;
		}) &&
		one.versions.length === other.versions.length &&
		one.versions.every(
			({ from, to }, at) => from === other.versions[at]?.from && to === other.versions[at]?.to,
		)
	);
}

/** A commit's parents by name, first parent first; null while the graph does not hold all of them. */
export function graphParents(
	{ graph, index }: ReadHistory,
	commit: string,
): readonly string[] | null {
	const { parentStarts, parents } = graph.commits;
	const row = index.rowOf(commit);
	if (row === NO_ROW) return null;
	const rows = parents.subarray(parentStarts[row], parentStarts[row + 1]);
	return rows.includes(NO_ROW) ? null : Array.from(rows, (parent) => index.nameOf(parent));
}

/** How many of a commit's tags are read in full. */
const MOST_TAGS = 4;

/** The tags on a commit to read: the first few, and before them the one asked for by name. */
function tagsOn(
	{ references }: ReadHistory,
	commit: string,
	asked: string | null,
): readonly GraphTagObject[] {
	const labels = references.labels.get(commit) ?? [];
	const tags = labels.flatMap(({ reference: { kind, name, object } }) =>
		kind === 'tag' && object !== null ? [{ name, object }] : [],
	);
	const first = tags.slice(0, MOST_TAGS);
	const wanted = tags.find(({ name }) => name === asked);
	return wanted === undefined || first.includes(wanted) ? first : [wanted, ...first];
}

interface GraphReadRequestOf {
	readonly history: ReadHistory;
	/** A commit's parents once it was read in full, for one whose parents the graph does not hold. */
	readonly parents: readonly string[] | null;
	/** The parent a merge's changes are told against, in place of its first one. */
	readonly parent: string | null;
	readonly subject: GraphSubject | null;
	readonly summary: GitRepositorySummary | null;
	/** The tag whose details were asked for, by its full name, which is read whichever come first. */
	readonly tag: string | null;
}

/** What to read for what the details tell of; null for nothing. */
export function graphReadRequest({
	history,
	parent,
	parents,
	subject,
	summary,
	tag,
}: GraphReadRequestOf): GraphReadRequest | null {
	const { index } = history;
	const revision = summary?.revision ?? 0;
	const request: GraphReadRequest = {
		commit: null,
		revision: 0,
		tags: [],
		untracked: false,
		versions: [],
	};
	const firstParent = (commit: string): string | null | undefined => {
		const known = graphParents(history, commit) ?? parents;
		return known === null ? undefined : (known[0] ?? null);
	};
	switch (subject?.kind) {
		case undefined:
		case 'worktree':
			return null;
		case 'commit': {
			const { commit } = subject;
			const from = parent ?? firstParent(commit);
			return {
				...request,
				commit,
				tags: tagsOn(history, commit, tag),
				versions: from === undefined ? [] : [{ from, to: commit }],
			};
		}
		case 'commits': {
			// Only commits that stand on one another change something together.
			const newest = subject.commits[0] ?? '';
			const oldest = subject.commits.at(-1) ?? '';
			const from = firstParent(oldest);
			const joined = isAncestor(history.graph.commits, index.rowOf(oldest), index.rowOf(newest));
			return joined && from !== undefined ? { ...request, versions: [{ from, to: newest }] } : null;
		}
		case 'comparison':
			return {
				...request,
				revision: subject.comparison.to === null ? revision : 0,
				versions: [subject.comparison],
			};
		case 'stash': {
			const { base, commit, untracked } = subject.stash;
			return {
				...request,
				versions: [
					{ from: base, to: commit },
					...(untracked === null ? [] : [{ from: null, to: untracked }]),
				],
			};
		}
		case 'uncommitted':
			return summary === null
				? null
				: {
						...request,
						revision,
						untracked: true,
						versions: [{ from: summary.head.commit, to: null }],
					};
	}
}
