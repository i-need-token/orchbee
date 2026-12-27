import { gitGraphOperationsMessages, sourceControlMessages } from '@orchbee/i18n';

import type { GraphMenuGroup, GraphMenuItem } from '../types/graph-menu';
import { GRAPH_ACT_LOOKS } from './constants/graph-act-looks';
import type { GraphWords } from './describe/graphWords';
import type { GraphActGround } from './facts/graphActAvailability';
import { headPoint, upstreamOf, usualRemote } from './facts/graph-points';
import { localTwin } from './facts/localTwin';
import { webPage } from './facts/webPage';
import { graphMenuRow } from './graphMenuRow';
import type { GraphActKind, GraphActTarget } from './types/graph-act';
import type { GraphActAvailability, GraphMessage } from './types/graph-act-availability';
import { targetCommits, targetPoint } from './utils/graph-act-targets';

const messages = gitGraphOperationsMessages;

/** What a menu can open on that has acts of its own. */
type GraphMenuPlace = Exclude<GraphActTarget, { kind: 'change' | 'move' | 'repository' | 'send' }>;

interface GraphMenuOptions {
	readonly availability: (act: GraphActKind, target: GraphActTarget) => GraphActAvailability;
	readonly ground: GraphActGround;
	readonly run: (act: GraphActKind, target: GraphActTarget) => void;
	/**
	 * The rows of a branch's menu that are about how the graph shows it, which whoever shows the graph
	 * gives: they change nothing in the repository, and stand after the acts that do.
	 */
	readonly view: GraphMenuGroup;
	readonly words: Pick<GraphWords, 'say'>;
}

/** A row for an act; null where the act makes no sense. */
type Row = GraphMenuItem | null;

function group(...rows: readonly Row[]): GraphMenuGroup {
	return rows.filter((row) => row !== null);
}

/**
 * The groups a line parts, of which none is one row between two lines: a row alone joins the rows
 * before it, and the first one the rows after it.
 */
function together(...groups: readonly GraphMenuGroup[]): readonly GraphMenuGroup[] {
	const joined: GraphMenuItem[][] = [];
	for (const rows of groups) {
		const before = joined.at(-1);
		if (rows.length === 0) continue;
		if (before !== undefined && (rows.length === 1 || before.length === 1)) before.push(...rows);
		else joined.push([...rows]);
	}
	return joined;
}

/**
 * What can be done to a part of the graph: every act that makes sense there, with why one cannot run.
 * A row says what it does and no more: the menu stands on what it is done to, and the dialog of an act
 * that asks names both sides.
 */
export function graphMenu(
	{ availability, ground, run, view, words: { say } }: GraphMenuOptions,
	target: GraphMenuPlace,
): readonly GraphMenuGroup[] {
	const { history } = ground;
	const head = headPoint(history);
	const branch = head?.reference.short ?? null;
	const point = targetPoint(history, target);
	const reference = point?.reference ?? null;

	const row = (act: GraphActKind, label: string, icon?: GraphMenuItem['icon']): Row =>
		graphMenuRow(
			{ able: availability(act, target), act, icon, label, run: () => run(act, target) },
			say,
		);
	/** A row for an act on something else than what the menu opened on. */
	const rowOn = (act: GraphActKind, on: GraphActTarget, label: string): Row =>
		graphMenuRow({ able: availability(act, on), act, label, run: () => run(act, on) }, say);

	/** A row that says how the branch checked out takes part, or just the act while none is. */
	const onBranch = (act: GraphActKind, label: GraphMessage): Row =>
		row(act, say(branch === null ? GRAPH_ACT_LOOKS[act].title : label));

	const submenu = (
		id: string,
		icon: GraphMenuItem['icon'],
		label: string,
		groups: readonly GraphMenuGroup[],
	): Row => {
		const items = groups.filter((rows) => rows.length > 0);
		return items.length === 0 ? null : { icon, id, items, label, run: () => undefined };
	};
	/** What few people use, behind the last row before Delete. */
	const more = (...groups: readonly GraphMenuGroup[]): Row =>
		submenu('more', 'ellipsis', say(messages.menuMore), together(...groups));

	const site = point === null ? '' : (webPage(history, point)?.site ?? '');
	const web = (): Row => row('open-web', say(messages.menuWeb, { site }));
	const showPlace = (path: string | null): Row =>
		path === null || !ground.places.has(path)
			? row('show-place', say(messages.menuWorktree))
			: row('show-place', say(messages.menuWorkspace), 'arrow-right');
	const createBranch = (): Row => row('create-branch', say(messages.menuCreateBranch));
	const merge = (): Row => onBranch('merge', messages.menuMerge);
	const rebase = (): Row => onBranch('rebase', messages.menuRebase);
	const reset = (): Row => onBranch('reset', messages.menuReset);
	const compareBranch = (): Row => row('compare-branch', say(messages.menuCompareWith));

	const onCommit = (): readonly GraphMenuGroup[] =>
		together(
			group(createBranch(), row('create-tag', say(messages.menuCreateTag))),
			group(
				row('switch', say(messages.menuLook), 'eye'),
				row('pick', say(messages.menuPick, { count: 1 })),
				row('revert', say(messages.menuRevert, { count: 1 })),
				submenu('change', 'edit', say(messages.menuChange), [
					group(
						row('reword', say(messages.menuReword)),
						row('combine', say(messages.menuCombine)),
						row('remove', say(messages.menuRemove, { count: 1 })),
					),
					group(row('edit', say(messages.menuEdit))),
				]),
			),
			group(merge(), rebase(), reset(), row('take-back', say(messages.menuTakeBack))),
			group(
				row('compare', say(messages.menuCompareFiles)),
				web(),
				row('copy-name', say(messages.menuCopyHash, { count: 1 })),
				row('copy-message', say(messages.menuCopyMessage)),
				more(
					group(
						row('push-up-to', say(messages.menuPushUpTo)),
						row('move-branch', say(messages.menuMoveOther)),
						row('copy-link', say(messages.menuCopyLink)),
					),
				),
			),
		);

	const onReference = (): readonly GraphMenuGroup[] => {
		if (reference === null) return [];
		const { kind, worktree } = reference;
		const upstream = upstreamOf(history, reference);
		const remote = reference.remote ?? usualRemote(history) ?? '';
		const copyName = row('copy-name', say(messages.menuCopyName));
		switch (kind) {
			case 'branch':
				return [
					...together(
						group(row('switch', say(messages.menuSwitch)), showPlace(worktree), merge(), rebase()),
						group(
							row('push', say(upstream === null ? messages.menuPublish : messages.menuPush)),
							row('pull', say(messages.menuPull)),
							row('update', say(messages.menuUpdate)),
						),
						view,
					),
					group(
						row('rename', say(messages.menuRename)),
						web(),
						copyName,
						more(
							group(createBranch(), compareBranch()),
							group(
								row('upstream', say(messages.menuUpstream)),
								row('positions', say(messages.undoPositions)),
							),
						),
					),
					group(row('delete-branch', say(messages.menuDelete))),
				];
			case 'remote-branch': {
				const twin = localTwin(history, reference);
				// One of its name that follows another branch, or none, is not brought up to this one.
				const follower =
					twin.kind === 'local' && twin.branch.upstream === reference.name ? twin.branch : null;
				const pulled = head !== null && upstreamOf(history, head.reference) === reference;
				return [
					...together(
						group(
							row('switch', say(messages.menuSwitch)),
							follower === null
								? null
								: rowOn(
										'update',
										{ kind: 'reference', name: follower.name },
										say(messages.menuUpdateLocal),
									),
							// What the branch checked out follows is pulled, which fetches before it merges.
							pulled ? rowOn('pull', { kind: 'repository' }, say(messages.menuPullInto)) : merge(),
							rebase(),
							reset(),
						),
						view,
					),
					group(web(), copyName, more(group(createBranch(), compareBranch()))),
					group(row('delete-remote-branch', say(messages.menuDeleteRemote, { remote }))),
				];
			}
			case 'tag': {
				const remotes = history.graph.remotes.map(({ name }) => name);
				/** A tag goes to the remote that is chosen, where the repository has several. */
				const pushTo = (to: string): Row => {
					const item = rowOn('push-tag', { kind: 'send', remote: to, tag: reference.name }, to);
					return item === null ? null : { ...item, id: `push-tag:${to}` };
				};
				const pushIcon = GRAPH_ACT_LOOKS['push-tag'].icon;
				return [
					...together(
						group(
							row('show-tag', say(messages.menuTagDetails)),
							row('switch', say(messages.menuLook), 'eye'),
							remotes.length < 2
								? row('push-tag', say(messages.menuPush))
								: submenu('push-tag-to', pushIcon, say(messages.menuPushTagTo), [
										// The usual one first, as the row of a single remote names it.
										group(pushTo(remote), ...remotes.filter((to) => to !== remote).map(pushTo)),
									]),
						),
						group(web(), copyName, more(group(createBranch(), merge(), compareBranch()))),
					),
					group(row('delete-tag', say(messages.menuDelete))),
				];
			}
		}
	};

	const onCommits = (count: number): readonly GraphMenuGroup[] => [
		group(
			row('pick', say(messages.menuPick, { count })),
			row('revert', say(messages.menuRevert, { count })),
		),
		group(
			row('combine', say(messages.menuCombineMany, { count })),
			row('remove', say(messages.menuRemove, { count })),
			row('edit', say(messages.menuEdit)),
		),
		group(
			row('compare', say(messages.menuCompareTwo)),
			row('copy-name', say(messages.menuCopyHash, { count })),
		),
	];

	const groups = (): readonly GraphMenuGroup[] => {
		switch (target.kind) {
			case 'branches':
				return [
					group(
						row('clean-up', say(messages.menuClean)),
						row('fetch-prune', say(sourceControlMessages.fetchPrune)),
					),
				];
			case 'commit':
				return onCommit();
			case 'commits':
				return onCommits(targetCommits(target).length);
			case 'reference':
				return onReference();
			case 'stash':
				return [
					group(
						row('apply-stash', say(messages.menuStashApply)),
						row('pop-stash', say(messages.menuStashPop)),
						createBranch(),
					),
					group(row('copy-name', say(messages.menuCopyHash, { count: 1 }))),
					group(row('drop-stash', say(messages.menuDeleteStash))),
				];
			case 'uncommitted':
				return [
					group(row('show-changes', say(messages.menuCommit))),
					group(row('stash', say(messages.menuStash))),
					group(row('discard', say(messages.menuDiscard))),
				];
			case 'worktree':
				return [group(showPlace(target.path)), group(row('copy-name', say(messages.menuCopyPath)))];
		}
	};
	return groups().filter((rows) => rows.length > 0);
}
