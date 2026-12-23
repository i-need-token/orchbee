import { distanceBetween } from '../../graph/graph-queries';
import type { ReadHistory } from '../../model/shown-history';
import {
	parentRows,
	referencePoint,
	upstreamOf,
	type GraphHead,
	type GraphPoint,
	type NamedPoint,
} from './graph-points';

/** What merging a commit into the branch checked out does. */
export interface MergeFacts {
	/** How many commits come into the branch. */
	readonly brings: number;
	/** Whether the branch has nothing the other lacks, so that it can just move forward. */
	readonly forward: boolean;
	readonly head: GraphHead;
	readonly theirs: GraphPoint;
}

/** Null where the branch has the commit already. */
export function mergeFacts(
	{ graph }: ReadHistory,
	head: GraphHead,
	theirs: GraphPoint,
): MergeFacts | null {
	const { ahead, behind } = distanceBetween(graph.commits, theirs.row, head.row);
	return ahead.length === 0
		? null
		: { brings: ahead.length, forward: behind.length === 0, head, theirs };
}

/** What putting the branch checked out on top of a commit does. */
export interface RebaseFacts {
	readonly head: GraphHead;
	/** How many merges go, whose changes stay in the commits they brought. */
	readonly merges: number;
	/** The commits that are made again, by name, the latest first; none for a branch that moves forward. */
	readonly moved: readonly string[];
	readonly onto: GraphPoint;
}

/** Null where the branch is on top of the commit already. */
export function rebaseFacts(
	history: ReadHistory,
	head: GraphHead,
	onto: GraphPoint,
): RebaseFacts | null {
	const { graph, index } = history;
	const { ahead, behind } = distanceBetween(graph.commits, head.row, onto.row);
	if (behind.length === 0) return null;
	const moved = ahead.filter((row) => parentRows(history, row).length < 2);
	return {
		head,
		merges: ahead.length - moved.length,
		moved: moved.map((row) => index.nameOf(row)),
		onto,
	};
}

/** What the branch checked out and the remote one it follows are to each other when it is pulled into. */
export interface PullFacts extends RebaseFacts {
	/** The commits that only the remote branch has, by name, the latest first. */
	readonly brought: readonly string[];
	readonly onto: NamedPoint;
	/** How many commits only the branch checked out has. */
	readonly own: number;
}

/** Null where the remote branch has nothing that the one checked out lacks. */
export function pullFacts(history: ReadHistory, head: GraphHead): PullFacts | null {
	const { graph, index } = history;
	const upstream = upstreamOf(history, head.reference);
	const onto = upstream === null ? null : referencePoint(history, upstream.name);
	const facts = onto === null ? null : rebaseFacts(history, head, onto);
	if (onto === null || facts === null) return null;
	const brought = distanceBetween(graph.commits, onto.row, head.row).ahead;
	return {
		...facts,
		brought: brought.map((row) => index.nameOf(row)),
		onto,
		own: facts.merges + facts.moved.length,
	};
}
