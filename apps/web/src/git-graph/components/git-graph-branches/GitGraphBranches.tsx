import { useMemoizedFn } from '@orchbee/foundation/react';
import { gitGraphMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import {
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import {
	VirtualTree,
	VirtualTreeRowAction,
	type VirtualTreeContextMenuEvent,
	type VirtualTreeDragAndDrop,
	type VirtualTreeOpenEvent,
	type VirtualTreeRow,
	type VirtualTreeRowLead,
	type VirtualTreeRowState,
} from '../../../virtual-tree';
import { GRAPH_COLORS, type GraphColor } from '../../graph/graph-colors';
import { useGraphDrops } from '../../hooks/useGraphDrops';
import { useGraphMenu } from '../../hooks/useGraphMenu';
import type { GitGraphModel } from '../../model/GitGraphModel';
import { graphBranches, type GraphBranchGroup } from '../../model/graphBranches';
import { GRAPH_DRAG } from '../../model/graph-drag';
import { rowOfKey, stashKey } from '../../model/graph-row-keys';
import { hiddenWith, scopeWith, type GraphViewOptions } from '../../model/graph-view-options';
import type { GraphBranchTreeItem } from '../../model/GraphBranchList';
import { remoteFolder, shownReferences, type ShownHistory } from '../../model/shown-history';
import type { GraphDropPlace, GraphMenuGroup, GraphMenuTarget } from '../../types/graph-menu';
import type { GraphPlace, GraphPlaces } from '../../types/git-graph-host';
import { formatGraphAge } from '../../utils/graph-time';
import { SHORT_COMMIT } from '../../utils/short-commit';
import { GitGraphField } from '../git-graph-field/GitGraphField';
import { GitGraphMenu } from '../git-graph-menu/GitGraphMenu';
import { GitGraphBranchGroupRow } from './components/git-graph-branch-group-row/GitGraphBranchGroupRow';
import { GitGraphBranchMenu } from './components/git-graph-branch-menu/GitGraphBranchMenu';
import { GitGraphBranchRow } from './components/git-graph-branch-row/GitGraphBranchRow';
import { GitGraphReferenceRow } from './components/git-graph-reference-row/GitGraphReferenceRow';
import styles from './GitGraphBranches.module.css';

interface GitGraphBranchesProps {
	readonly history: ShownHistory;
	readonly menuOf: (target: GraphMenuTarget) => readonly GraphMenuGroup[];
	readonly model: GitGraphModel;
	/** The time dates are told from. */
	readonly now: number;
	readonly onShowPlace: (place: GraphPlace) => void;
	/** Switches to a branch. */
	readonly onSwitch: (reference: string) => void;
	readonly options: GraphViewOptions;
	readonly places: GraphPlaces;
	readonly platform: KeyboardShortcutPlatform;
}

/** Headings are taller, so that the groups stand apart. */
const ROW_HEIGHT = 24;
const HEADING_HEIGHT = 30;

function heightOf({ element }: VirtualTreeRow<string, GraphBranchTreeItem>): number {
	return element.kind === 'group' ? HEADING_HEIGHT : ROW_HEIGHT;
}
/** Rows start at the edge, their icons in line with the headings' chevrons. */
const NO_INDENT: VirtualTreeRowLead = { content: null, depth: 0, twistie: false };

function renderLead({
	element,
}: VirtualTreeRow<string, GraphBranchTreeItem>): VirtualTreeRowLead | null {
	return element.kind === 'group' ? null : NO_INDENT;
}

function groupLabel(intl: IntlShape, group: GraphBranchGroup): string {
	switch (group.kind) {
		case 'branches':
			return intl.formatMessage(gitGraphMessages.branches);
		case 'remote':
			return group.remote;
		case 'stashes':
			return intl.formatMessage(gitGraphMessages.branchesStashes);
		case 'tags':
			return intl.formatMessage(gitGraphMessages.branchesTags);
	}
}

/** What the options become once a group is left out of the graph, or shows again; null for local branches. */
function toggledGroup(
	group: GraphBranchGroup,
	{ hidden, remotes, stashes, tags }: GraphViewOptions,
): { readonly change: Partial<GraphViewOptions>; readonly hidden: boolean } | null {
	switch (group.kind) {
		case 'branches':
			return null;
		case 'remote': {
			const folder = remoteFolder(group.remote);
			return remotes
				? { change: { hidden: hiddenWith(hidden, folder) }, hidden: hidden.includes(folder) }
				: { change: { remotes: true }, hidden: true };
		}
		case 'stashes':
			return { change: { stashes: !stashes }, hidden: !stashes };
		case 'tags':
			return { change: { tags: !tags }, hidden: !tags };
	}
}

/** What a drag onto a row is dropped on; null where nothing can be. */
function dropPlace(element: GraphBranchTreeItem | undefined): GraphDropPlace | null {
	switch (element?.kind) {
		case 'head':
			return { commit: element.commit, kind: 'commit' };
		case 'reference':
			return { kind: 'reference', name: element.reference.name };
		default:
			return null;
	}
}

function navigationLabel({ element }: VirtualTreeRow<string, GraphBranchTreeItem>): string {
	if (element.kind === 'reference') return element.reference.short;
	return element.kind === 'stash' ? element.stash.message : '';
}

/**
 * The repository's branches, tags and stashes, the ones used last first: a click goes to where one is in
 * the graph, a double click switches to it, and its buttons show it alone or leave it out.
 */
export function GitGraphBranches({
	history,
	menuOf,
	model,
	now,
	onShowPlace,
	onSwitch,
	options,
	places,
	platform,
}: GitGraphBranchesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const treeReference = useRef<HTMLDivElement>(null);
	const menu = useGraphMenu(treeReference);
	const [filter, setFilter] = useState('');
	const [whole, setWhole] = useState<ReadonlySet<string>>(new Set());
	const { branches } = model;
	const { distances, layout, references } = history;
	const { branchOrder: order, hidden, scope } = options;
	const picked = scope.kind === 'refs' ? scope.refs : null;
	const items = useMemo(
		() => graphBranches({ filter, history, order, whole }),
		[filter, history, order, whole],
	);
	useLayoutEffect(() => {
		branches.show(items);
	}, [branches, items]);
	const shown = useMemo(() => {
		const list = shownReferences(references, options);
		return list === null ? null : new Set(list);
	}, [options, references]);

	const renderRow = useMemo(() => {
		const colorOf = (key: string): GraphColor | null => {
			const row = rowOfKey(history, key);
			return row < 0 ? null : (GRAPH_COLORS[layout.colors[row] ?? 0] ?? null);
		};
		return (
			{ element }: VirtualTreeRow<string, GraphBranchTreeItem>,
			{ focused, hovered }: VirtualTreeRowState,
		): ReactNode => {
			const standsOut = focused || hovered;
			switch (element.kind) {
				case 'root':
					return null;
				case 'group': {
					const toggled = toggledGroup(element.group, options);
					return (
						<GitGraphBranchGroupRow
							action={
								toggled !== null && picked === null && (standsOut || toggled.hidden) ? (
									<VirtualTreeRowAction
										icon={toggled.hidden ? 'eye-closed' : 'eye'}
										label={intl.formatMessage(
											toggled.hidden ? gitGraphMessages.branchShow : gitGraphMessages.branchHide,
										)}
										onRun={() => model.setOptions(toggled.change)}
									/>
								) : null
							}
							count={element.count}
							hidden={toggled?.hidden === true}
							label={groupLabel(intl, element.group)}
						/>
					);
				}
				case 'head':
					return (
						<GitGraphBranchRow
							color='current'
							current
							icon='git-commit'
							name={intl.formatMessage(gitGraphMessages.branchHead, {
								commit: element.commit.slice(0, SHORT_COMMIT),
							})}
							standsOut={standsOut}
						/>
					);
				case 'more':
					return (
						<span className={styles['more']}>
							{intl.formatMessage(gitGraphMessages.branchesMore, { count: element.count })}
						</span>
					);
				case 'stash':
					return (
						<GitGraphBranchRow
							color={colorOf(stashKey(element.stash.commit))}
							icon='archive'
							name={element.stash.message}
							standsOut={standsOut}
							trailing={formatGraphAge(intl, element.stash.timeMs, now)}
						/>
					);
				case 'reference': {
					const { reference, upstream } = element;
					const { commit, name, worktree } = reference;
					const place = worktree === null ? undefined : places.get(worktree);
					const isShown = shown === null || shown.has(reference);
					return (
						<GitGraphReferenceRow
							branch={element}
							color={isShown ? colorOf(commit) : null}
							distance={upstream === null ? null : distances.between(commit, upstream.commit)}
							hidden={picked === null && scope.kind === 'all' && hidden.includes(name)}
							now={now}
							only={picked?.includes(name) === true}
							picking={picked !== null}
							place={place === undefined || place.here ? null : place}
							standsOut={standsOut}
							onHide={() => model.setOptions({ hidden: hiddenWith(hidden, name) })}
							onOnly={() => model.setOptions({ scope: scopeWith(scope, name) })}
							onShowPlace={onShowPlace}
						/>
					);
				}
			}
		};
	}, [
		distances,
		hidden,
		history,
		intl,
		layout,
		model,
		now,
		onShowPlace,
		options,
		picked,
		places,
		scope,
		shown,
	]);

	const { drop, offers, takes } = useGraphDrops(model, menu, menuOf);
	const dragAndDrop = useMemo(
		(): VirtualTreeDragAndDrop<string, GraphBranchTreeItem> => ({
			drag: (_items, { element }) => {
				if (element.kind !== 'reference') return null;
				const { name, short } = element.reference;
				return GRAPH_DRAG.carry({ dragged: { kind: 'reference', name }, model }, short);
			},
			drop: (drag, target, _side, point) => {
				const onto = dropPlace(target?.element);
				if (onto !== null) drop(drag, onto, point);
			},
			over: (drag, target) => {
				const onto = dropPlace(target?.element);
				return onto !== null && offers(drag, onto) ? {} : null;
			},
			takes,
		}),
		[drop, model, offers, takes],
	);
	const allBranches = (): readonly GraphMenuGroup[] => menuOf({ kind: 'branches' });

	const open = useMemoizedFn(
		({ middleClick, pinned, pointer, row }: VirtualTreeOpenEvent<string, GraphBranchTreeItem>) => {
			const { element } = row;
			switch (element.kind) {
				case 'group':
				case 'root':
					break;
				case 'head':
					model.goTo(element.commit);
					break;
				case 'more':
					setWhole((before) => new Set(before).add(element.group));
					break;
				case 'stash':
					model.goToStash(element.stash.commit);
					break;
				case 'reference': {
					const { name } = element.reference;
					if (pinned && pointer && !middleClick) onSwitch(name);
					else model.goToReference(name);
					break;
				}
			}
		},
	);
	const askMenu = useMemoizedFn(
		({ row }: VirtualTreeContextMenuEvent<string, GraphBranchTreeItem>) => {
			const element = row?.element;
			switch (element?.kind) {
				case 'head':
					menu.show(menuOf({ commit: element.commit, kind: 'commit' }));
					break;
				case 'reference':
					menu.show(menuOf({ kind: 'reference', name: element.reference.name }));
					break;
				case 'stash':
					menu.show(menuOf({ commit: element.stash.commit, kind: 'stash' }));
					break;
				case 'group':
					menu.show(element.group.kind === 'branches' ? allBranches() : []);
					break;
				case 'more':
				case 'root':
				case undefined:
					menu.show([]);
			}
		},
	);
	const onFilterKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLInputElement>) => {
		const { tree } = branches;
		if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
		event.preventDefault();
		const first = items.flatMap((item) => (item.kind === 'group' ? item.items : [item]))[0];
		if (first === undefined) return;
		tree.setFocus(first.key);
		tree.setSelection([first.key]);
		if (event.key === 'ArrowDown') treeReference.current?.focus({ preventScroll: true });
		else if (first.kind === 'reference') model.goToReference(first.reference.name);
	});
	const label = intl.formatMessage(gitGraphMessages.branches);
	const filterLabel = intl.formatMessage(gitGraphMessages.branchesFilter);
	return (
		<section aria-label={label} className={styles['root']}>
			<div className={styles['head']}>
				<GitGraphField
					icon='search'
					label={filterLabel}
					placeholder={filterLabel}
					value={filter}
					onChange={setFilter}
					onKeyDown={onFilterKeyDown}
				/>
				<GitGraphBranchMenu
					actions={allBranches}
					list={treeReference}
					order={order}
					onOrder={(branchOrder) => model.setOptions({ branchOrder })}
				/>
			</div>
			{items.length === 0 ? (
				<p className={styles['none']}>
					{intl.formatMessage(
						filter === '' ? gitGraphMessages.branchesEmpty : gitGraphMessages.branchesNone,
					)}
				</p>
			) : (
				<GitGraphMenu menu={menu}>
					<VirtualTree
						dragAndDrop={dragAndDrop}
						keyboardNavigationLabel={navigationLabel}
						keyboardScope={{ widget: 'git-graph-branches' }}
						label={label}
						maxStickyRows={1}
						model={branches.tree}
						multipleSelection={false}
						platform={platform}
						renderLead={renderLead}
						renderRow={renderRow}
						rowHeight={heightOf}
						treeReference={treeReference}
						onContextMenu={askMenu}
						onOpen={open}
					/>
				</GitGraphMenu>
			)}
		</section>
	);
}
