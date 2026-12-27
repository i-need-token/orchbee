import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GitRepositorySummary } from '../../../file-session';
import { isAncestor } from '../../graph/graph-queries';
import { NO_ROW, reachedFrom } from '../../graph/graph-rows';
import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';
import type { GraphPlaces } from '../../types/git-graph-host';
import type { GraphActKind, GraphActTarget } from '../types/graph-act';
import type { GraphActAvailability, GraphMessage } from '../types/graph-act-availability';
import { targetBranch, targetCommits, targetPoint } from '../utils/graph-act-targets';
import { hasCleanableBranch } from './branch-clean-up';
import { combinedCommits } from './combinedCommits';
import { headPoint, parentRows, type GraphHead, type GraphPoint } from './graph-points';
import { localTwin } from './localTwin';
import { movableBranches } from './movableBranches';
import { placeName } from './placeName';
import { pushedUpTo, pushState } from './push-state';
import { rewriteRange } from './rewriteRange';
import { unlessBusy } from './unlessBusy';
import { webPage } from './webPage';

const messages = gitGraphOperationsMessages;

/** How many commits Git copies or takes back at once. */
const MAXIMUM_APPLIED = 100;
/** How many commits one request can name for a change of them, whatever a message adds. */
const MAXIMUM_LISTED = 150;

const ENABLED: GraphActAvailability = { kind: 'enabled' };
const HIDDEN: GraphActAvailability = { kind: 'hidden' };

/** The acts that take only what the graph has read already, or tell for themselves what they need. */
const WITHOUT_GIT: ReadonlySet<GraphActKind> = new Set([
	'copy-link',
	'copy-name',
	'open-web',
	'show-place',
]);

/** What decides whether an act can be done: the repository as the graph shows it, and the window. */
export interface GraphActGround {
	/** Whether the machine that has the repository is not connected. */
	readonly away: boolean;
	readonly history: ReadHistory;
	/** Whether a session shows the repository now, without which Git does nothing there. */
	readonly live: boolean;
	/** What the window can open. */
	readonly opens: { readonly links: boolean; readonly worktrees: boolean };
	/** The Workspaces that stand in working trees, by path. */
	readonly places: GraphPlaces;
	readonly summary: GitRepositorySummary | null;
}

function refused(
	reason: GraphMessage,
	values?: Readonly<Record<string, string>>,
): GraphActAvailability {
	return { kind: 'disabled', reason, values };
}

/** Why Git does nothing in the repository while no session shows it. */
function unserved({ away }: GraphActGround): GraphActAvailability {
	return refused(away ? messages.refusedAway : messages.refusedClosed);
}

function isMerge(history: ReadHistory, row: number): boolean {
	return parentRows(history, row).length > 1;
}

/** Merging something into the branch checked out, or putting that one on top of it. */
function joining(
	ground: GraphActGround,
	head: GraphHead | null,
	point: GraphPoint | null,
): GraphActAvailability {
	if (point === null) return HIDDEN;
	if (head === null) return refused(messages.refusedDetached);
	if (point.reference?.name === head.reference.name) return HIDDEN;
	if (ground.history.distances.between(point.commit, head.commit)?.ahead === 0) {
		return point.reference === null
			? HIDDEN
			: refused(messages.refusedHas, { branch: head.reference.short });
	}
	return unlessBusy(ground.summary);
}

/** Copying commits to the branch checked out, or taking back what they did there. */
function applying(
	ground: GraphActGround,
	head: GraphHead | null,
	commits: readonly string[],
	kind: 'pick' | 'revert',
): GraphActAvailability {
	const { history } = ground;
	const rows = commits.map((commit) => history.index.rowOf(commit));
	if (rows.length === 0 || rows.includes(NO_ROW)) return HIDDEN;
	if (head === null) return kind === 'pick' ? refused(messages.refusedDetached) : HIDDEN;
	const reached = reachedFrom(history.graph.commits, [head.row]);
	const had = rows.filter((row) => reached[row] === 1);
	if (kind === 'pick' && had.length === rows.length) return HIDDEN;
	if (kind === 'revert' && had.length === 0) return HIDDEN;
	if (kind === 'revert' && had.length < rows.length) {
		return refused(messages.refusedElsewhere, { branch: head.reference.short });
	}
	if (rows.length > MAXIMUM_APPLIED) return refused(messages.refusedLong);
	// Which side of a merge counts can be asked for one of them only.
	if (rows.length > 1 && rows.some((row) => isMerge(history, row))) {
		return refused(messages.refusedMergeItself);
	}
	return unlessBusy(ground.summary);
}

/** Changing commits of the branch checked out where they are. */
function rewriting(
	ground: GraphActGround,
	head: GraphHead | null,
	chosen: readonly string[],
	kind: 'combine' | 'edit' | 'remove' | 'reword',
): GraphActAvailability {
	const { history } = ground;
	const { commits } = history.graph;
	const rows = chosen.map((commit) => history.index.rowOf(commit));
	if (head === null || rows.length === 0 || rows.includes(NO_ROW)) return HIDDEN;
	const [first = NO_ROW] = rows;
	const single = rows.length === 1;
	if (single && !isAncestor(commits, first, head.row)) return HIDDEN;
	// Editing down to the latest commit is changing that one.
	if (kind === 'edit' && single && first === head.row) return HIDDEN;
	const changed = kind === 'combine' ? combinedCommits(history, chosen) : chosen;
	if (changed.some((commit) => isMerge(history, history.index.rowOf(commit)))) {
		return refused(messages.refusedMergeItself);
	}
	if (changed.length < 2 && kind === 'combine') {
		return refused(
			parentRows(history, first).length === 0 ? messages.refusedFirst : messages.refusedUnread,
		);
	}
	const range = rewriteRange(history, head, changed);
	if (range.kind === 'refused') {
		const { reason } = range;
		const reasons = {
			elsewhere: messages.refusedElsewhere,
			merge: messages.refusedMerge,
			unread: messages.refusedUnread,
		} as const;
		return refused(reasons[reason], { branch: head.reference.short });
	}
	const places = changed.map((commit) => range.commits.indexOf(commit));
	if (
		kind === 'combine' &&
		places.some((place, at) => at > 0 && place !== (places[at - 1] ?? 0) + 1)
	) {
		return refused(messages.refusedApart);
	}
	// Git goes through the commits above the latest one that changes by itself.
	const above = kind === 'edit' ? 0 : Math.min(...places);
	if (range.commits.length - above > MAXIMUM_LISTED) return refused(messages.refusedLong);
	// A branch cannot lose the last commit it has.
	if (kind === 'remove' && range.base === null && range.commits.length === changed.length) {
		return refused(messages.refusedFirst);
	}
	return unlessBusy(ground.summary);
}

/** Changing where a branch is that is not checked out here, which another working tree prevents. */
function relocating(ground: GraphActGround, { worktree }: GraphReference): GraphActAvailability {
	return worktree === null
		? unlessBusy(ground.summary)
		: refused(messages.refusedWorktree, { place: placeName(ground.places, worktree) });
}

/** Moving a branch that is not checked out here: the one given, or one that is still to be chosen. */
function moving(
	ground: GraphActGround,
	target: GraphActTarget,
	point: GraphPoint | null,
): GraphActAvailability {
	const { history } = ground;
	if (point === null) return HIDDEN;
	if (target.kind !== 'move') {
		return movableBranches(history, point.commit).length === 0
			? refused(messages.refusedNoBranch)
			: unlessBusy(ground.summary);
	}
	const { byName, current } = history.references;
	const branch = byName.get(target.branch);
	return branch === undefined || branch === current ? HIDDEN : relocating(ground, branch);
}

/** Moving a branch that is not checked out to where its remote one is. */
function updating(ground: GraphActGround, point: GraphPoint | null): GraphActAvailability {
	const { history } = ground;
	const reference = point?.reference ?? null;
	if (point === null || reference?.kind !== 'branch') return HIDDEN;
	const state = pushState(history, { ...point, reference });
	if (reference === history.references.current || state.kind === 'unpublished') return HIDDEN;
	return state.ahead.length > 0 && reference.worktree === null
		? refused(messages.refusedOwn)
		: relocating(ground, reference);
}

/** Pushing a branch, or publishing one that no remote has. */
function pushing(
	ground: GraphActGround,
	head: GraphHead | null,
	target: GraphActTarget,
): GraphActAvailability {
	const { history } = ground;
	const point = target.kind === 'reference' ? targetPoint(history, target) : head;
	const reference = point?.reference ?? null;
	if (point === null) return refused(messages.refusedDetached);
	if (reference?.kind !== 'branch') return HIDDEN;
	if (history.graph.remotes.length === 0) return refused(messages.refusedNoRemote);
	const state = pushState(history, { ...point, reference });
	if (state.kind === 'followed' && state.ahead.length === 0) {
		return refused(
			state.behind.length === 0 ? messages.refusedUpToDate : messages.refusedPullFirst,
		);
	}
	return unlessBusy(ground.summary);
}

/** Putting the files at a branch, a tag or a commit. */
function switching(ground: GraphActGround, point: GraphPoint | null): GraphActAvailability {
	if (point === null) return HIDDEN;
	const { graph, references } = ground.history;
	const { current } = references;
	const { reference } = point;
	if (reference === null || reference.kind === 'tag') {
		return point.commit === graph.head.commit ? HIDDEN : unlessBusy(ground.summary);
	}
	if (reference.kind === 'branch') {
		// One that is checked out elsewhere is gone to instead.
		return reference === current || reference.worktree !== null
			? HIDDEN
			: unlessBusy(ground.summary);
	}
	const twin = localTwin(ground.history, reference);
	return twin.kind === 'local' && twin.branch === current ? HIDDEN : unlessBusy(ground.summary);
}

/** Going to the working tree that has a branch: to the Workspace there, or to one made for it. */
function opening(ground: GraphActGround, target: GraphActTarget): GraphActAvailability {
	const { history, live, opens, places } = ground;
	const reference = targetPoint(history, target)?.reference ?? null;
	const elsewhere = reference === history.references.current ? null : (reference?.worktree ?? null);
	const path = target.kind === 'worktree' ? target.path : elsewhere;
	if (path === null) return HIDDEN;
	if (places.has(path)) return ENABLED;
	if (!opens.worktrees) return HIDDEN;
	return live ? ENABLED : unserved(ground);
}

function linking(
	{ history, opens }: GraphActGround,
	point: GraphPoint | null,
	kind: 'copy-link' | 'open-web',
): GraphActAvailability {
	const page = point === null ? null : webPage(history, point);
	if (page === null || (kind === 'open-web' && !opens.links)) return HIDDEN;
	return page.there ? ENABLED : refused(messages.refusedUnpushed);
}

/** Going on with the operation in progress. */
function goingOn(
	{ summary }: GraphActGround,
	kind: 'abort' | 'continue' | 'skip',
): GraphActAvailability {
	const operation = summary?.operation ?? 'none';
	if (summary === null || operation === 'none') return HIDDEN;
	if (kind === 'skip' && operation === 'merge') return HIDDEN;
	// Going on looks into the files with conflicts itself, which may be settled but not staged.
	return summary.busy === null || summary.busy === 'fetch'
		? ENABLED
		: refused(messages.refusedBusy);
}

/** Whether an act can be done to a target, as far as the repository goes. */
function availabilityIn(
	ground: GraphActGround,
	kind: GraphActKind,
	target: GraphActTarget,
): GraphActAvailability {
	const { history, summary } = ground;
	const { graph, references } = history;
	const head = headPoint(history);
	const point = targetPoint(history, target);
	const reference = point?.reference ?? null;
	const commits = targetCommits(target);
	const onCurrent = reference !== null && reference === references.current;
	const onRemote =
		graph.remotes.length > 0 ? unlessBusy(ground.summary) : refused(messages.refusedNoRemote);
	switch (kind) {
		case 'abort':
		case 'continue':
		case 'skip':
			return goingOn(ground, kind);
		case 'apply-stash':
		case 'drop-stash':
		case 'pop-stash':
			return target.kind === 'stash' ? unlessBusy(ground.summary) : HIDDEN;
		case 'clean-up':
			return hasCleanableBranch(history)
				? unlessBusy(ground.summary)
				: refused(messages.refusedNothing);
		case 'combine':
		case 'edit':
		case 'remove':
		case 'reword':
			return rewriting(ground, head, commits, kind);
		case 'compare':
			return commits.length === 1 || commits.length === 2 ? ENABLED : HIDDEN;
		case 'compare-branch':
			return reference === null || head === null || point?.commit === head.commit
				? HIDDEN
				: ENABLED;
		case 'copy-link':
		case 'open-web':
			return linking(ground, point, kind);
		case 'copy-message':
			return target.kind === 'commit' ? ENABLED : HIDDEN;
		case 'copy-name':
		case 'show-changes':
		case 'undo':
			return ENABLED;
		case 'create-branch':
		case 'create-tag':
			return point === null && target.kind !== 'stash' ? HIDDEN : unlessBusy(ground.summary);
		case 'delete-branch':
			if (reference?.kind !== 'branch') return HIDDEN;
			return onCurrent ? refused(messages.refusedCurrent) : relocating(ground, reference);
		case 'delete-remote-branch':
			if (reference?.kind !== 'remote-branch') return HIDDEN;
			return references.main.includes(reference) ? refused(messages.refusedMain) : onRemote;
		case 'delete-tag':
			return reference?.kind === 'tag' ? unlessBusy(ground.summary) : HIDDEN;
		case 'discard':
		case 'stash': {
			const { index = 0, untracked = 0, workingTree = 0 } = summary?.counts ?? {};
			return index + untracked + workingTree === 0
				? refused(messages.refusedChanges)
				: unlessBusy(ground.summary);
		}
		case 'fetch':
		case 'fetch-prune':
			// What is in progress is no matter to what others have.
			return graph.remotes.length > 0 ? ENABLED : refused(messages.refusedNoRemote);
		case 'forward':
			return head === null || point === null ? HIDDEN : unlessBusy(ground.summary);
		case 'merge':
		case 'rebase':
			return joining(ground, head, point);
		case 'move-branch':
			return moving(ground, target, point);
		case 'pick':
		case 'revert':
			return applying(ground, head, commits, kind);
		case 'positions':
			return targetBranch(history, target) === null ? HIDDEN : unlessBusy(ground.summary);
		case 'pull':
			if (target.kind === 'reference' && !onCurrent) return HIDDEN;
			return head === null ? refused(messages.refusedDetached) : onRemote;
		case 'push':
			return pushing(ground, head, target);
		case 'push-tag':
			if (reference?.kind !== 'tag') return HIDDEN;
			// A remote that is named has to be one the repository still has.
			return target.kind === 'send' && !graph.remotes.some(({ name }) => name === target.remote)
				? HIDDEN
				: onRemote;
		case 'push-up-to':
			return head === null ||
				point === null ||
				pushedUpTo(history, pushState(history, head), point) === null
				? HIDDEN
				: unlessBusy(ground.summary);
		case 'rename':
			return reference?.kind === 'branch' ? unlessBusy(ground.summary) : HIDDEN;
		case 'reset':
			return head === null || point === null || point.commit === head.commit
				? HIDDEN
				: unlessBusy(ground.summary);
		case 'show-place':
			return opening(ground, target);
		case 'show-tag':
			// A tag without a message says nothing beyond its name.
			return reference?.kind === 'tag' && reference.object !== null ? ENABLED : HIDDEN;
		case 'switch':
			return switching(ground, point);
		case 'take-back': {
			if (head === null || point?.commit !== head.commit) return HIDDEN;
			const [parent] = parentRows(history, head.row);
			if (parent === undefined && !graph.shallow) return refused(messages.refusedFirst);
			return parent === undefined || parent === NO_ROW
				? refused(messages.refusedUnread)
				: unlessBusy(ground.summary);
		}
		case 'update':
			return updating(ground, point);
		case 'upstream':
			if (reference?.kind !== 'branch') return HIDDEN;
			return references.all.some((each) => each.kind === 'remote-branch')
				? unlessBusy(ground.summary)
				: refused(messages.refusedNoRemote);
	}
}

/** Whether an act can be done to a target now, and why not. */
export function graphActAvailability(
	ground: GraphActGround,
	kind: GraphActKind,
	target: GraphActTarget,
): GraphActAvailability {
	const able = availabilityIn(ground, kind, target);
	return ground.live || able.kind === 'hidden' || WITHOUT_GIT.has(kind) ? able : unserved(ground);
}
