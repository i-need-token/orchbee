import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';

import type { FileError, GitCommitDetails } from '../../../../file-session';
import type { GitGraphModel, GitGraphState } from '../../../model/GitGraphModel';
import {
	asksTheSame,
	graphParents,
	graphReadRequest,
	type GraphVersions,
} from '../../../model/graph-read-request';
import type { GraphChange, GraphReadState } from '../../../model/GraphChangeReads';
import type { GraphSubject } from '../../../model/graphSubject';
import type { ShownHistory } from '../../../model/shown-history';

/** What the details know of what they tell of. */
export interface GraphDetails {
	/** The files that changed; null while they are read. */
	readonly changes: readonly GraphChange[] | null;
	/** Whether there is anything to list files of. */
	readonly comparing: boolean;
	/** Everything the commit says; null while it is read, and for anything but a commit. */
	readonly details: GitCommitDetails | null;
	readonly error: FileError | null;
	/** Which of the commit's parents its changes are told against; null for none. */
	readonly parent: string | null;
	readonly parents: readonly string[];
	/** Tells a merge's changes against another one of its parents. */
	readonly setParent: (parent: string) => void;
	/** What the commit's tags say. */
	readonly tags: GraphReadState['tags'];
	/** The versions its files are compared between, where one pair covers them all. */
	readonly versions: GraphVersions | null;
}

const NO_PARENTS: readonly string[] = [];
const NO_TAGS: GraphReadState['tags'] = [];

/** Reads what the details show, for as long as they do. */
export function useGraphDetails(
	{ changes: reads }: GitGraphModel,
	history: ShownHistory,
	{ summary, tag }: GitGraphState,
	subject: GraphSubject,
): GraphDetails {
	const read = useSyncExternalStore(reads.subscribe, reads.state);
	const commit = subject.kind === 'commit' ? subject.commit : null;
	/** The parent chosen for a merge, which another commit does not have. */
	const [chosen, setChosen] = useState<{
		readonly commit: string | null;
		readonly parent: string;
	} | null>(null);
	const parent = chosen !== null && chosen.commit === commit ? chosen.parent : null;
	const details = read.details !== null && read.details.commit === commit ? read.details : null;
	const readParents = details?.parents ?? null;
	const asked = tag?.name ?? null;
	const request = useMemo(
		() => graphReadRequest({ history, parent, parents: readParents, subject, summary, tag: asked }),
		[asked, history, parent, readParents, subject, summary],
	);
	useLayoutEffect(() => {
		reads.want(request);
	}, [reads, request]);
	useLayoutEffect(() => () => reads.want(null), [reads]);
	const parents =
		commit === null ? NO_PARENTS : (graphParents(history, commit) ?? readParents ?? NO_PARENTS);
	// What was read for another row must not show below the name of this one.
	const current = request !== null && asksTheSame(read.request, request);
	const [versions = null, ...others] = request?.versions ?? [];
	return {
		changes: current ? read.changes : null,
		comparing: request !== null,
		details,
		error: current ? read.error : null,
		parent: parent ?? parents[0] ?? null,
		parents,
		setParent: (next) => setChosen({ commit, parent: next }),
		tags: current ? read.tags : NO_TAGS,
		versions: others.length === 0 ? versions : null,
	};
}
