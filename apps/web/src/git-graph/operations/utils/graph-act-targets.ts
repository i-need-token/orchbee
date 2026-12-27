import type { GitGraphStash } from '../../../file-session';
import type { ReadHistory } from '../../model/shown-history';
import {
	commitPoint,
	headPoint,
	referencePoint,
	type GraphPoint,
	type NamedPoint,
} from '../facts/graph-points';
import type { GraphActTarget } from '../types/graph-act';

/** The commit or reference an act is done to; null for anything else, and for one that is gone. */
export function targetPoint(history: ReadHistory, target: GraphActTarget): GraphPoint | null {
	switch (target.kind) {
		case 'commit':
			return commitPoint(history, target.commit);
		case 'move':
			return targetPoint(history, target.onto);
		case 'reference':
			return referencePoint(history, target.name);
		case 'send':
			return referencePoint(history, target.tag);
		default:
			return null;
	}
}

/** The branch or tag an act is done to. */
export function targetReference(history: ReadHistory, target: GraphActTarget): NamedPoint | null {
	return target.kind === 'reference' ? referencePoint(history, target.name) : null;
}

/** The branch an act is done to, which is the one checked out for the whole repository. */
export function targetBranch(history: ReadHistory, target: GraphActTarget): NamedPoint | null {
	if (target.kind !== 'reference') return headPoint(history);
	const point = targetReference(history, target);
	return point?.reference.kind === 'branch' ? point : null;
}

/** The stash an act is done to, at its place in the list as it is now. */
export function targetStash(history: ReadHistory, target: GraphActTarget): GitGraphStash | null {
	if (target.kind !== 'stash') return null;
	return history.graph.stashes.find(({ commit }) => commit === target.commit) ?? null;
}

/** The commits an act is done to, as the graph lists them. */
export function targetCommits(target: GraphActTarget): readonly string[] {
	if (target.kind === 'commit') return [target.commit];
	return target.kind === 'commits' ? target.commits : [];
}
