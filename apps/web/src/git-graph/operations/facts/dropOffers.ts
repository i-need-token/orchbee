import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { BranchDistance } from '../../graph/BranchDistances';
import { reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import type { GraphDropPlace, GraphMenuTarget } from '../../types/graph-menu';
import type { GraphActKind, GraphActTarget } from '../types/graph-act';
import type { GraphActAvailability } from '../types/graph-act-availability';
import { targetPoint } from '../utils/graph-act-targets';
import { graphActAvailability, type GraphActGround } from './graphActAvailability';
import {
	commitPoint,
	referencePoint,
	upstreamOf,
	usualRemote,
	type GraphPoint,
	type NamedPoint,
} from './graph-points';
import { placeName } from './placeName';
import { unlessBusy } from './unlessBusy';

const messages = gitGraphOperationsMessages;

/** What a drop does with `from`, which is most often what was dragged. */
export type DropDeed =
	| 'back'
	| 'compare'
	| 'forward'
	| 'merge'
	| 'move'
	| 'pick'
	| 'pull'
	| 'push'
	| 'rebase'
	| 'update';

/** One thing that a drop can do, or could with another branch checked out. */
export interface DropOffer {
	readonly able: GraphActAvailability;
	readonly act: GraphActKind;
	/** Whether a dialog opens first, as far as that is known. */
	readonly asks: boolean;
	readonly deed: DropDeed;
	readonly from: GraphPoint;
	/** What the act is done to, in the way it knows. */
	readonly target: GraphActTarget;
	readonly to: GraphPoint;
}

/** The two that a drop brings together. */
type Pair = Pick<DropOffer, 'from' | 'to'>;

function placeOf({ commit, reference }: GraphPoint): GraphDropPlace {
	return reference === null
		? { commit, kind: 'commit' }
		: { kind: 'reference', name: reference.name };
}

/** Whether an act can run that needs a branch to be the one checked out here. */
function ableOn(
	ground: GraphActGround,
	{ name, short, worktree }: GraphReference,
	act: GraphActKind,
	target: GraphActTarget,
): GraphActAvailability {
	const { history, live, places, summary } = ground;
	if (name === history.references.current?.name || !live) {
		return graphActAvailability(ground, act, target);
	}
	// What is in progress keeps the person from switching as well.
	const free = unlessBusy(summary);
	if (free.kind === 'disabled') return free;
	return worktree === null
		? { kind: 'disabled', reason: messages.refusedSwitchFirst, values: { branch: short } }
		: {
				kind: 'disabled',
				reason: messages.refusedWorktree,
				values: { place: placeName(places, worktree) },
			};
}

function comparison(ground: GraphActGround, { from, to }: Pair): DropOffer {
	const target = { commits: [from.commit, to.commit], kind: 'commits' } as const;
	const able = graphActAvailability(ground, 'compare', target);
	return { able, act: 'compare', asks: false, deed: 'compare', from, target, to };
}

/** Moving a branch, which takes the files along where it is the one checked out. */
function movement(
	ground: GraphActGround,
	{ from, to }: { readonly from: NamedPoint; readonly to: GraphPoint },
	{ ahead, behind }: BranchDistance,
): DropOffer {
	const onto = placeOf(to);
	const here = from.reference === ground.history.references.current;
	const away = behind === 0 ? 'back' : 'move';
	const deed = ahead === 0 ? 'forward' : away;
	const inPlace = ahead === 0 ? 'forward' : 'reset';
	const act = here ? inPlace : 'move-branch';
	const target: GraphActTarget = here ? onto : { branch: from.reference.name, kind: 'move', onto };
	const able = graphActAvailability(ground, act, target);
	return { able, act, asks: ahead > 0, deed, from, target, to };
}

/** Bringing what was dropped on a branch into it. */
function joining(
	ground: GraphActGround,
	{ from, to }: { readonly from: NamedPoint; readonly to: NamedPoint },
	{ ahead, behind }: BranchDistance,
): readonly DropOffer[] {
	const { history } = ground;
	const branch = to.reference;
	const pair = { from, to };
	if (upstreamOf(history, branch) === from.reference) {
		// Without commits of its own, a branch gets those of its remote one wherever the files are.
		if (branch !== history.references.current && behind === 0) {
			const target = placeOf(to);
			const able = graphActAvailability(ground, 'update', target);
			return [{ ...pair, able, act: 'update', asks: false, deed: 'update', target }];
		}
		const target = { kind: 'repository' } as const;
		const able = ableOn(ground, branch, 'pull', target);
		return [{ ...pair, able, act: 'pull', asks: ahead > 0 && behind > 0, deed: 'pull', target }];
	}
	const target = placeOf(from);
	const able: GraphActAvailability =
		ahead === 0
			? { kind: 'disabled', reason: messages.refusedHas, values: { branch: branch.short } }
			: ableOn(ground, branch, 'merge', target);
	return [
		{ ...pair, able, act: 'merge', asks: true, deed: 'merge', target },
		...(behind === 0
			? [movement(ground, { from: to, to: from }, { ahead: behind, behind: ahead })]
			: []),
	];
}

/** Whether a push of the branch goes there: to the one it follows, or to the first of its name. */
function isPushedTo(history: ReadHistory, { from, to }: Pair, { behind }: BranchDistance): boolean {
	const [branch, there] = [from.reference, to.reference];
	if (branch === null || there?.kind !== 'remote-branch') return false;
	const upstream = upstreamOf(history, branch);
	return upstream === null
		? there.local === branch.local && there.remote === usualRemote(history) && behind === 0
		: upstream === there;
}

/** What a branch or tag can do where it is dropped, the safest first. */
function offersOf(ground: GraphActGround, from: NamedPoint, to: GraphPoint): readonly DropOffer[] {
	const { history } = ground;
	const distance = history.distances.between(from.commit, to.commit);
	if (distance === null || from.commit === to.commit) return [];
	const { ahead, behind } = distance;
	const pair = { from, to };
	const [dragged, there] = [from.reference, to.reference];
	const offers: DropOffer[] = [];
	if (there?.kind === 'branch') {
		offers.push(...joining(ground, { from, to: { ...to, reference: there } }, distance));
	}
	if (dragged.kind === 'branch') {
		if (ahead > 0 && isPushedTo(history, pair, distance)) {
			const target = placeOf(from);
			const able = graphActAvailability(ground, 'push', target);
			const asks = behind > 0 || upstreamOf(history, dragged) === null;
			offers.push({ ...pair, able, act: 'push', asks, deed: 'push', target });
		}
		if (ahead > 0 && behind > 0) {
			const target = placeOf(to);
			const able = ableOn(ground, dragged, 'rebase', target);
			offers.push({ ...pair, able, act: 'rebase', asks: true, deed: 'rebase', target });
		}
		// Two branches that are apart are joined; neither is thrown where the other is.
		if (ahead === 0 || there?.kind !== 'branch') offers.push(movement(ground, pair, distance));
	}
	return [...offers, comparison(ground, pair)];
}

/** What commits can do where they are dropped: go onto a branch, or be compared if it is only one. */
function offersOfCommits(
	ground: GraphActGround,
	commits: readonly string[],
	to: GraphPoint,
): readonly DropOffer[] {
	const { graph, index } = ground.history;
	const [first = '', ...others] = commits;
	const from = commitPoint(ground.history, first);
	if (from === null) return [];
	const single = others.length === 0;
	const { reference } = to;
	const offers: DropOffer[] = [];
	if (reference?.kind === 'branch') {
		const there = reachedFrom(graph.commits, [to.row]);
		if (commits.some((commit) => there[index.rowOf(commit)] !== 1)) {
			const target: GraphActTarget = single ? placeOf(from) : { commits, kind: 'commits' };
			const able = ableOn(ground, reference, 'pick', target);
			offers.push({ able, act: 'pick', asks: true, deed: 'pick', from, target, to });
		}
	}
	if (single && first !== to.commit) offers.push(comparison(ground, { from, to }));
	return offers;
}

/**
 * What can be made of a drop, whichever way round the two were brought together; nothing where it
 * would make no sense.
 */
export function dropOffers(
	ground: GraphActGround,
	{ dragged, onto }: Pick<Extract<GraphMenuTarget, { kind: 'drop' }>, 'dragged' | 'onto'>,
): readonly DropOffer[] {
	const { history } = ground;
	const to = targetPoint(history, onto);
	if (to === null) return [];
	if (dragged.kind === 'commits') return offersOfCommits(ground, dragged.commits, to);
	const from = referencePoint(history, dragged.name);
	return from === null ? [] : offersOf(ground, from, to);
}
