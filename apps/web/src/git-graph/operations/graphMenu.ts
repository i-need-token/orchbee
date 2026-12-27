import { gitGraphOperationsMessages, sourceControlMessages } from '@orchbee/i18n';

import type { GraphMenuGroup, GraphMenuItem } from '../types/graph-menu';
import { GRAPH_ACT_LOOKS } from './constants/graph-act-looks';
import type { GraphWords } from './describe/graphWords';
import type { GraphActGround } from './facts/graphActAvailability';
import { headPoint, upstreamOf, usualRemote } from './facts/graph-points';
import { localTwin } from './facts/localTwin';
import { pushedUpTo, pushState } from './facts/push-state';
import { webPage } from './facts/webPage';
import { graphMenuRow } from './graphMenuRow';
import type { GraphActKind, GraphActTarget } from './types/graph-act';
import type { GraphActAvailability } from './types/graph-act-availability';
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

/** What can be done to a part of the graph: every act that makes sense there, with why one cannot run. */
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

	/** A row that names the branch checked out, or just the act while none is. */
	const onBranch = (act: GraphActKind, label: (name: string) => string): Row =>
		row(act, branch === null ? say(GRAPH_ACT_LOOKS[act].title) : label(branch));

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
	const showPlace = (path: string | null): Row => {
		const place = path === null ? undefined : ground.places.get(path);
		return place === undefined
			? row('show-place', say(sourceControlMessages.openWorktree))
			: row(
					'show-place',
					say(messages.menuShowWorkspace, { workspace: place.name }),
					'arrow-right',
				);
	};
	const merge = (): Row => onBranch('merge', (name) => say(messages.menuMerge, { branch: name }));
	const rebase = (): Row =>
		onBranch('rebase', (name) => say(messages.menuRebase, { branch: name }));
	const compareBranch = (): Row =>
		row('compare-branch', say(messages.menuCompareWith, { branch: branch ?? '' }));

	const onCommit = (): readonly GraphMenuGroup[] => {
		const pushed =
			head === null || point === null ? null : pushedUpTo(history, pushState(history, head), point);
		return together(
			group(
				row('create-branch', say(messages.menuBranchHere)),
				row('create-tag', say(messages.menuTagHere)),
			),
			group(
				row('switch', say(messages.menuLook), 'eye'),
				onBranch('pick', (name) => say(messages.menuPick, { branch: name })),
				row('revert', say(messages.menuRevert, { count: 1 })),
				submenu('change', 'edit', say(messages.menuChange), [
					group(
						row('reword', say(messages.menuReword)),
						row('combine', say(messages.menuCombine)),
						row('remove', say(messages.menuRemove, { branch: branch ?? '', count: 1 })),
					),
					group(row('edit', say(messages.menuEdit))),
				]),
			),
			group(
				merge(),
				rebase(),
				onBranch('reset', (name) => say(messages.menuReset, { branch: name })),
				row('take-back', say(messages.menuTakeBack)),
			),
			group(
				row('compare', say(messages.menuCompareFiles)),
				web(),
				row('copy-name', say(messages.menuCopyHash, { count: 1 })),
				row('copy-message', say(messages.menuCopyMessage)),
				more(
					group(
						row('push-up-to', say(messages.menuPushUpTo, { count: pushed ?? 0 })),
						row('move-branch', say(messages.menuMoveOther)),
						row('copy-link', say(messages.menuCopyLink)),
					),
				),
			),
		);
	};

	const onReference = (): readonly GraphMenuGroup[] => {
		if (reference === null) return [];
		const { kind, short, worktree } = reference;
		const upstream = upstreamOf(history, reference);
		const remote = reference.remote ?? usualRemote(history) ?? '';
		const branchFrom = row('create-branch', say(messages.menuBranchFrom, { name: short }));
		const copyName = row('copy-name', say(messages.menuCopyName));
		switch (kind) {
			case 'branch':
				return [
					...together(
						group(
							row('switch', say(messages.menuSwitch, { name: short })),
							showPlace(worktree),
							merge(),
							rebase(),
						),
						group(
							row('push', say(upstream === null ? messages.menuPublish : messages.menuPush)),
							row('pull', say(messages.menuPull)),
							row('update', say(messages.menuUpdate, { upstream: upstream?.short ?? '' })),
						),
						view,
					),
					group(
						row('rename', say(messages.menuRename)),
						web(),
						copyName,
						more(
							group(branchFrom, compareBranch()),
							group(
								row('upstream', say(messages.menuUpstream)),
								row('positions', say(messages.menuPositions, { branch: short })),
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
							row('switch', say(messages.menuSwitch, { name: short })),
							follower === null
								? null
								: rowOn(
										'update',
										{ kind: 'reference', name: follower.name },
										say(messages.menuUpdateLocal, { local: follower.short, name: short }),
									),
							// What the branch checked out follows is pulled, which fetches before it merges.
							pulled
								? rowOn(
										'pull',
										{ kind: 'repository' },
										say(messages.menuPullInto, { branch: branch ?? '' }),
									)
								: merge(),
							rebase(),
							onBranch('reset', (name) => say(messages.menuReset, { branch: name })),
						),
						view,
					),
					group(web(), copyName, more(group(branchFrom, compareBranch()))),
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
				const pushHere =
					remotes.length === 0
						? row('push-tag', say(messages.menuPush))
						: row('push-tag', say(messages.menuPushTag, { remote }));
				return [
					...together(
						group(
							row('show-tag', say(messages.menuTagDetails)),
							row('switch', say(messages.menuLookAt, { name: short }), 'eye'),
							remotes.length < 2
								? pushHere
								: submenu('push-tag-to', pushIcon, say(messages.menuPushTagTo), [
										// The usual one first, as the row of a single remote names it.
										group(pushTo(remote), ...remotes.filter((to) => to !== remote).map(pushTo)),
									]),
						),
						group(web(), copyName, more(group(branchFrom, merge(), compareBranch()))),
					),
					group(row('delete-tag', say(messages.menuDelete))),
				];
			}
		}
	};

	const onCommits = (count: number): readonly GraphMenuGroup[] => [
		group(
			onBranch('pick', (name) => say(messages.menuPickMany, { branch: name, count })),
			row('revert', say(messages.menuRevert, { count })),
		),
		group(
			row('combine', say(messages.menuCombineMany, { count })),
			row('remove', say(messages.menuRemove, { branch: branch ?? '', count })),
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
						row('fetch-prune', say(messages.menuPrune)),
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
						row('create-branch', say(messages.menuStashBranch)),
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
