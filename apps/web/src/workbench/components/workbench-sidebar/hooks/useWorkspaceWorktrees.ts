import type { ActionExecution, ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { type MessageDescriptor, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { WorkbenchWorktreeOpening } from '../../../actions/workbench-action-ids';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../../types/workbench-action-menu';
import type {
	WorkbenchWorktreeDiscovery,
	WorkbenchWorktreeDiscoveryResult,
} from '../../../types/workbench-worktrees';
import type { WorkbenchWorktreeCommands } from '../types/workbench-sidebar-types';
import { worktreeRowsShown, type WorktreeRowsEvidence } from '../utils/worktreeRowsShown';
import type { WorkbenchSidebarWorkspaceLocation } from './useWorkbenchSidebarWorkspaceLocations';

type WorkspaceDiscovery = { readonly kind: 'reading' } | WorkbenchWorktreeDiscoveryResult;

/** The current read of a Workspace's repository, and what the last settled one decided. */
interface WorkspaceWorktreeState {
	readonly current: WorkspaceDiscovery;
	readonly settled: WorktreeRowsEvidence['settled'];
}

export interface WorkspaceWorktreeMenu {
	/** Worktrees ▸, while Git is known there. */
	readonly entry: WorkbenchActionMenuEntry | null;
	/** Whether the Workspace stands in a checkout it may remove, which keeps it with its repository. */
	readonly linked: boolean;
	/**
	 * Close and Remove Worktree…, which stands under Close: for a checkout the Workspace may remove,
	 * or a removal of it that stopped.
	 */
	readonly removal: WorkbenchActionMenuCommand | null;
}

export interface WorkspaceWorktreesView {
	readonly menu: (workspaceId: string) => WorkspaceWorktreeMenu;
	/**
	 * A Project's Worktrees ▸, read from its first Workspace, the one named; null for a Project with
	 * none or where Git is not known there.
	 */
	readonly projectEntry: (sourceWorkspaceId: string | null) => WorkbenchActionMenuEntry | null;
	/** Reads the Workspace's repository again; a menu calls it each time it opens. */
	readonly refresh: (workspaceId: string) => void;
}

interface UseWorkspaceWorktreesOptions {
	readonly beginWorkspaceActivation: () => (workspaceId: string) => void;
	readonly commands: WorkbenchWorktreeCommands | undefined;
	/** What each Workspace row shows of where it stands, including the branch Git reported there. */
	readonly locations: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>;
}

const NO_MENU: WorkspaceWorktreeMenu = { entry: null, linked: false, removal: null };

/** Whether `query` names a row: any part of one of its texts, without regard to case. */
function matches(query: string, ...texts: readonly (string | null)[]): boolean {
	const wanted = query.trim().toLocaleLowerCase();
	return wanted === '' || texts.some((text) => text?.toLocaleLowerCase().includes(wanted) === true);
}

/**
 * The Worktrees ▸ submenu of Project and Workspace menus, as the TUI offers it: New Worktree… and,
 * under a search and their heading, the checkouts no Workspace stands in, since opening one with a
 * Workspace would only enter it. A Workspace's Close and Remove Worktree… stands under its Close.
 * Discovery starts when the menu opens and the rows stay disabled until Git answers. The submenu
 * shows only where Git is known, from the row's branch or a discovery that found Git, so a
 * Workspace outside Git never shows it. A Project reads the repository of its first Workspace. The
 * rows invoke Workbench Actions, which own the decisions; while one runs, the rows wait for it.
 */
export function useWorkspaceWorktrees({
	beginWorkspaceActivation,
	commands,
	locations,
}: UseWorkspaceWorktreesOptions): WorkspaceWorktreesView {
	const intl = useOrchbeeIntl();
	const [discoveries, setDiscoveries] = React.useState<ReadonlyMap<string, WorkspaceWorktreeState>>(
		() => new Map(),
	);
	const [pending, setPending] = React.useState(false);
	const generations = React.useRef(new Map<string, number>());
	const mounted = React.useRef(true);

	React.useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const refresh = useMemoizedFn((workspaceId: string) => {
		if (commands === undefined) return;
		// Only the newest read speaks for the Workspace.
		const generation = (generations.current.get(workspaceId) ?? 0) + 1;
		generations.current.set(workspaceId, generation);
		// The answer speaks for what the row shows as the read begins.
		const line = locations.get(workspaceId)?.line ?? null;
		setDiscoveries((current) =>
			new Map(current).set(workspaceId, {
				current: { kind: 'reading' },
				settled: current.get(workspaceId)?.settled ?? null,
			}),
		);
		void commands
			.discover(workspaceId)
			.catch(
				(): WorkbenchWorktreeDiscoveryResult => ({
					kind: 'failed',
					reason: 'unavailable',
					stoppedRemoval: null,
				}),
			)
			.then((result) => {
				if (!mounted.current || generations.current.get(workspaceId) !== generation) return;
				setDiscoveries((current) =>
					new Map(current).set(workspaceId, {
						current: result,
						settled: { git: result.kind === 'discovered', line },
					}),
				);
			});
	});

	const follow = <Output>(
		start: () => ActionExecution<Output>,
		settle: (result: ActionResult<Output>) => void,
	): void => {
		setPending(true);
		void start()
			.completion.then((result) => {
				if (mounted.current) settle(result);
			})
			.finally(() => {
				if (mounted.current) setPending(false);
			});
	};

	/** A Worktree that opens becomes where the person is, unless they have moved on meanwhile. */
	const openInto = (start: () => ActionExecution<WorkbenchWorktreeOpening>): void => {
		const completeActivation = beginWorkspaceActivation();
		follow(start, (result) => {
			if (result.kind === 'completed' && result.value !== undefined) {
				completeActivation(result.value.workspaceId);
			}
		});
	};

	const discoveryOf = (workspaceId: string): WorkspaceDiscovery =>
		discoveries.get(workspaceId)?.current ?? { kind: 'reading' };

	const rowsShown = (workspaceId: string): boolean =>
		worktreeRowsShown({
			line: locations.get(workspaceId)?.line ?? null,
			settled: discoveries.get(workspaceId)?.settled ?? null,
		});

	const newWorktreeRow = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		discovery: WorkbenchWorktreeDiscovery | null,
	): WorkbenchActionMenuCommand => ({
		disabled: discovery === null || pending,
		icon: 'git-branch',
		id: 'new-worktree',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.worktreeNew),
		onSelect: () => openInto(() => available.create({ workspaceId })),
	});

	/**
	 * The checkouts a query names among those no Workspace stands in. Until Git lists them, or where
	 * none is left to open, one disabled row says what is known, which a query leaves in place, since
	 * it speaks for the whole list.
	 */
	const checkoutRows = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		state: WorkspaceDiscovery,
		query: string,
	): readonly WorkbenchActionMenuCommand[] => {
		const status = (message: MessageDescriptor): readonly WorkbenchActionMenuCommand[] => [
			{
				disabled: true,
				icon: 'git-branch',
				id: 'worktree-status',
				kind: 'command',
				label: intl.formatMessage(message),
				onSelect: () => undefined,
			},
		];
		if (state.kind === 'reading') return status(workbenchMessages.worktreeReading);
		if (state.kind === 'failed') {
			return status(
				state.reason === 'not-repository'
					? workbenchMessages.worktreeNotRepository
					: workbenchMessages.worktreeListingUnavailable,
			);
		}
		const { checkouts } = state.discovery;
		const unopened = checkouts.some((checkout) => !checkout.workspaceStands);
		if (!unopened) {
			if (query.trim() !== '') return [];
			return status(
				checkouts.length === 0
					? workbenchMessages.worktreeNoOtherCheckouts
					: workbenchMessages.worktreeAllOpen,
			);
		}
		return checkouts.flatMap((checkout, index): WorkbenchActionMenuCommand[] =>
			!checkout.workspaceStands && matches(query, checkout.branch, checkout.path)
				? [
						{
							disabled: pending,
							icon: 'git-branch',
							id: `worktree-checkout-${index}`,
							kind: 'command',
							label: checkout.branch ?? checkout.path,
							onSelect: () => openInto(() => available.open({ path: checkout.path, workspaceId })),
						},
					]
				: [],
		);
	};

	const worktreeSubmenu = (
		groups: (query: string) => readonly WorkbenchActionMenuGroup[],
	): WorkbenchActionMenuEntry => ({
		emptyLabel: () => intl.formatMessage(workbenchMessages.worktreeNoMatch),
		groups,
		icon: 'git-branch',
		id: 'worktrees',
		kind: 'search-submenu',
		label: intl.formatMessage(workbenchMessages.worktreeMenu),
		searchLabel: intl.formatMessage(workbenchMessages.worktreeSearch),
	});

	/** What choosing a checkout does, which heads every list of them. */
	const openExisting = intl.formatMessage(workbenchMessages.worktreeOpenExisting);

	/** The rows a query names among commands that are no checkout, by their labels. */
	const named = (
		rows: readonly WorkbenchActionMenuCommand[],
		query: string,
	): readonly WorkbenchActionMenuCommand[] => rows.filter((row) => matches(query, row.label));

	const projectEntry = (sourceWorkspaceId: string | null): WorkbenchActionMenuEntry | null => {
		// A Project without Workspaces has no source.
		if (commands === undefined || sourceWorkspaceId === null || !rowsShown(sourceWorkspaceId)) {
			return null;
		}
		const state = discoveryOf(sourceWorkspaceId);
		const discovery = state.kind === 'discovered' ? state.discovery : null;
		return worktreeSubmenu((query) => [
			{
				commands: named([newWorktreeRow(commands, sourceWorkspaceId, discovery)], query),
				id: 'worktree-create',
			},
			{
				commands: checkoutRows(commands, sourceWorkspaceId, state, query),
				id: 'worktree-checkouts',
				label: openExisting,
			},
		]);
	};

	const menu = (workspaceId: string): WorkspaceWorktreeMenu => {
		if (commands === undefined) return NO_MENU;
		const state = discoveryOf(workspaceId);
		const discovery = state.kind === 'discovered' ? state.discovery : null;
		const removalRow = (onSelect: () => void): WorkbenchActionMenuCommand => ({
			destructive: true,
			disabled: pending,
			icon: 'trash',
			id: 'remove-worktree',
			kind: 'command',
			label: intl.formatMessage(workbenchMessages.worktreeRemove),
			onSelect,
		});
		/**
		 * Close and Remove Worktree… is the one removal entry. Where a removal of this Workspace
		 * stopped, it continues that removal, since a new one beside it is not proven safe; that row
		 * stays reachable even where Git no longer answers there.
		 */
		const removal = (): WorkbenchActionMenuCommand | null => {
			const stopped = state.kind === 'reading' ? null : state.stoppedRemoval;
			if (stopped !== null) {
				return removalRow(() =>
					follow(
						() =>
							commands.resume({
								cause: stopped.cause,
								operationId: stopped.operationId,
								workspaceId,
							}),
						() => undefined,
					),
				);
			}
			const target = discovery?.removal ?? null;
			if (target === null) return null;
			return removalRow(() =>
				follow(
					() =>
						commands.remove({
							branch: target.branch,
							path: target.path,
							terminalCount: target.terminalCount,
							workspaceId,
						}),
					() => undefined,
				),
			);
		};
		const removalEntry = removal();
		return {
			entry: rowsShown(workspaceId)
				? worktreeSubmenu((query) => [
						{
							commands: named([newWorktreeRow(commands, workspaceId, discovery)], query),
							id: 'worktree-create',
						},
						{
							commands: checkoutRows(commands, workspaceId, state, query),
							id: 'worktree-checkouts',
							label: openExisting,
						},
					])
				: null,
			linked: removalEntry !== null,
			removal: removalEntry,
		};
	};

	return { menu, projectEntry, refresh };
}
