import { gitGraphOperationsMessages } from '@orchbee/i18n';

import type { GraphReference } from '../../model/graphReferences';
import type { GraphPlaces } from '../../types/git-graph-host';
import type { BranchCleanUp, CleanableBranch } from '../facts/branch-clean-up';
import { placeName } from '../facts/placeName';
import type { GraphCheckRow, GraphDialogContent } from '../types/graph-dialog';
import { contentOn } from './contentOn';
import { gitCommand, gitCommands, MISSING_NAME } from './git-command-line';
import type { GraphDialogView } from './graph-dialog-parts';

const messages = gitGraphOperationsMessages;

export interface CleanUpChoices {
	/** What the person checked, or took the check from, by the branches' full names. */
	readonly picked: ReadonlyMap<string, boolean>;
}

/** Where a branch's work is: in one that finished work goes into, or not, as far as is known. */
interface BranchWork {
	readonly into: GraphReference | null;
	/** `content` for changes that are there while the commits are not. */
	readonly state: 'apart' | 'content' | 'merged' | 'reading';
}

function workOf(
	{ reads }: GraphDialogView,
	{ commit, mergedInto, parted }: CleanableBranch,
): BranchWork {
	if (mergedInto !== null) return { into: mergedInto, state: 'merged' };
	if (parted === null) return { into: null, state: 'apart' };
	const { base, from: into } = parted;
	const found = contentOn(reads, { base, there: into.commit, tip: commit });
	const states = { missing: 'apart', reading: 'reading', there: 'content' } as const;
	return { into, state: states[found] };
}

function isFinished({ state }: BranchWork): boolean {
	return state === 'content' || state === 'merged';
}

/** The branches that go: the finished ones, unless the person said otherwise. */
export function checkedBranches(
	view: GraphDialogView,
	{ branches }: BranchCleanUp,
	{ picked }: CleanUpChoices,
): readonly CleanableBranch[] {
	return branches.filter(
		(branch) => picked.get(branch.reference.name) ?? isFinished(workOf(view, branch)),
	);
}

/** Deleting many branches at once; null once there is none to delete. */
export function describeCleanUp(
	view: GraphDialogView,
	cleanUp: BranchCleanUp,
	places: GraphPlaces,
	choices: CleanUpChoices,
	change: (changed: Partial<CleanUpChoices>) => void,
): GraphDialogContent<'fetch'> | null {
	const { history, words } = view;
	const { branches, stuck } = cleanUp;
	if (branches.length === 0) return null;
	const checked = checkedBranches(view, cleanUp, choices);
	const deleted = new Set(checked.map(({ reference }) => reference.name));
	const count = checked.length;
	const lost = new Set(
		checked
			.filter((branch) => !isFinished(workOf(view, branch)))
			.flatMap((branch) => cleanUp.lostWith(branch, deleted)),
	).size;

	const rowOf = (branch: CleanableBranch): GraphCheckRow => {
		const { gone, name, short, timeMs } = branch.reference;
		const work = workOf(view, branch);
		const main = work.into?.short ?? '';
		const own = isFinished(work) ? [] : cleanUp.lostWith(branch, deleted);
		const [latest] = own;
		const loses = deleted.has(name) && latest !== undefined;
		const detail = (): string => {
			if (work.state === 'merged') return words.say(messages.cleanMerged, { name: main });
			if (work.state === 'content') return words.say(messages.cleanContent, { name: main });
			if (loses) {
				return words.say(messages.cleanLost, { count: own.length, name: words.commit(latest) });
			}
			if (work.state === 'reading') return words.say(messages.cleanReading, { name: main });
			if (own.length > 0) {
				return words.say(gone ? messages.cleanGone : messages.cleanOnly, { count: own.length });
			}
			const keeper = cleanUp.keeperOf(branch, deleted);
			if (keeper === null) return words.say(messages.cleanHeld);
			return work.into === null
				? words.say(messages.cleanMerged, { name: keeper.short })
				: words.say(messages.cleanKept, { main, name: keeper.short });
		};
		return {
			busy: work.state === 'reading' && !loses,
			checked: deleted.has(name),
			detail: detail(),
			disabled: false,
			id: name,
			label: short,
			time: words.time(timeMs),
			tone: loses ? 'danger' : 'plain',
		};
	};

	const stuckRow = (reference: GraphReference): GraphCheckRow => {
		const { name, short, timeMs, worktree } = reference;
		const place = worktree === null ? '' : placeName(places, worktree);
		const elsewhere = worktree === null ? messages.refusedUnread : messages.refusedWorktree;
		return {
			busy: false,
			checked: false,
			detail: words.say(
				reference === history.references.current ? messages.refusedCurrent : elsewhere,
				{ place },
			),
			disabled: true,
			id: name,
			label: short,
			time: words.time(timeMs),
			tone: 'plain',
		};
	};

	const namesOf = (forced: boolean): readonly string[] =>
		checked
			.filter(({ needsForce }) => needsForce === forced)
			.map(({ reference }) => reference.short);
	const [kept, forced] = [namesOf(false), namesOf(true)];
	return {
		blocks: [
			{
				all: words.say(messages.cleanAll, { count: branches.length }),
				id: 'branches',
				kind: 'checklist',
				label: words.say(messages.cleanList),
				onCheck: (names, value) =>
					change({
						picked: new Map([...choices.picked, ...names.map((name) => [name, value] as const)]),
					}),
				picked: choices.picked.size > 0,
				rows: [...branches.map(rowOf), ...stuck.map(stuckRow)],
			},
		],
		command:
			count === 0
				? gitCommand('branch', '-d', MISSING_NAME)
				: gitCommands(
						kept.length > 0 && gitCommand('branch', '-d', ...kept),
						forced.length > 0 && gitCommand('branch', '-D', ...forced),
					),
		// What was merged on the remote shows only once it was fetched.
		others:
			history.graph.remotes.length === 0
				? []
				: [{ id: 'fetch', label: words.say(messages.cleanFetch) }],
		primary: {
			destructive: lost > 0,
			disabled: count === 0,
			label: words.say(lost > 0 ? messages.cleanSubmitLost : messages.cleanSubmit, { count, lost }),
		},
		summary: words.say(messages.cleanSummary),
		title: words.say(messages.cleanTitle),
	};
}
