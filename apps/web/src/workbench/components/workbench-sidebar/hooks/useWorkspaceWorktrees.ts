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
	WorkbenchWorktreeFailureCause,
} from '../../../types/workbench-worktrees';
import type { WorkbenchWorktreeCommands } from '../types/workbench-sidebar-types';
import {
	sameWorktreeRowLine,
	worktreeRowsShown,
	type WorktreeRowsEvidence,
} from '../utils/worktree-rows-evidence';
import type { WorkbenchSidebarWorkspaceLocation } from './useWorkbenchSidebarWorkspaceLocations';

type WorkspaceDiscovery = { readonly kind: 'reading' } | WorkbenchWorktreeDiscoveryResult;

const READING: WorkspaceDiscovery = { kind: 'reading' };

/** What reads of a Workspace's repository said, and whether Git is being asked again. */
interface WorkspaceWorktreeState {
	readonly reading: boolean;
	/** The last read that settled, with the line its row showed as that read began. */
	readonly settled: {
		readonly line: WorktreeRowsEvidence['line'];
		readonly result: WorkbenchWorktreeDiscoveryResult;
	} | null;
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
	/**
	 * Reads the Workspace's repository ahead of its menu, where nothing Git said still speaks for what
	 * its row shows; the pointer or keyboard focus coming to the row calls it.
	 */
	readonly prefetch: (workspaceId: string) => void;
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

/** Why a removal chosen from an earlier answer cannot go on, by Git's answer now, as the File Bar says. */
function refusalCause(answer: WorkbenchWorktreeDiscoveryResult): WorkbenchWorktreeFailureCause {
	if (answer.kind === 'discovered') return 'source-changed';
	return answer.reason === 'not-repository' ? 'not-repository' : 'listing-unavailable';
}

/** Whether `query` names a row: any part of one of its texts, without regard to case. */
function matches(query: string, ...texts: readonly (string | null)[]): boolean {
	const wanted = query.trim().toLocaleLowerCase();
	return wanted === '' || texts.some((text) => text?.toLocaleLowerCase().includes(wanted) === true);
}

/**
 * The Worktrees ▸ submenu of Project and Workspace menus, as the TUI offers it: New Worktree… and,
 * under a search and their heading, the checkouts no Workspace stands in, since opening one with a
 * Workspace would only enter it. A Workspace's Close and Remove Worktree… stands under its Close.
 * Each opening asks Git again. Until it answers, the rows show the last answer that found Git while
 * the row still shows what it showed as that read began, as the TUI keeps its answers; otherwise
 * they stay disabled. The pointer or keyboard focus coming to a row reads ahead where nothing known
 * speaks for it, so a first opening usually finds its answer. The submenu shows only where Git is known, from the
 * row's branch or a discovery that found Git, so a Workspace outside Git never shows it. A Project
 * reads the repository of its first Workspace. The rows invoke Workbench Actions, which own the
 * decisions; a checkout's row waits while one opens it, and a removal's while one removes it.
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
	/** The checkouts being opened, by path, and the Workspaces being removed, by ID. */
	const [pending, setPending] = React.useState<ReadonlySet<string>>(() => new Set());
	/** The read under way for each Workspace; an opening meanwhile awaits it rather than asking again. */
	const reads = React.useRef(new Map<string, Promise<WorkbenchWorktreeDiscoveryResult>>());
	const mounted = React.useRef(true);

	React.useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	const read = (available: WorkbenchWorktreeCommands, workspaceId: string): void => {
		// The answer speaks for what the row shows as the read begins.
		const line = locations.get(workspaceId)?.line ?? null;
		const reading = available.discover(workspaceId).catch(
			(): WorkbenchWorktreeDiscoveryResult => ({
				kind: 'failed',
				reason: 'unavailable',
				stoppedRemoval: null,
			}),
		);
		reads.current.set(workspaceId, reading);
		setDiscoveries((current) =>
			new Map(current).set(workspaceId, {
				reading: true,
				settled: current.get(workspaceId)?.settled ?? null,
			}),
		);
		void reading.then((result) => {
			reads.current.delete(workspaceId);
			if (!mounted.current) return;
			setDiscoveries((current) =>
				new Map(current).set(workspaceId, { reading: false, settled: { line, result } }),
			);
		});
	};

	const refresh = useMemoizedFn((workspaceId: string) => {
		// A read already under way is as fresh as a new one.
		if (commands === undefined || reads.current.has(workspaceId)) return;
		read(commands, workspaceId);
	});

	/**
	 * Only while no read is under way here, so reading ahead never takes the place the Server keeps
	 * for one waiting read away from a menu.
	 */
	const prefetch = useMemoizedFn((workspaceId: string) => {
		if (commands === undefined || reads.current.size > 0) return;
		const settled = discoveries.get(workspaceId)?.settled ?? null;
		if (
			settled !== null &&
			sameWorktreeRowLine(settled.line, locations.get(workspaceId)?.line ?? null)
		) {
			return;
		}
		read(commands, workspaceId);
	});

	/** Runs a command with the rows of `target` waiting for it. */
	const follow = async <Output>(
		target: string,
		start: () => ActionExecution<Output>,
	): Promise<ActionResult<Output>> => {
		setPending((current) => new Set(current).add(target));
		try {
			return await start().completion;
		} finally {
			setPending((current) => new Set([...current].filter((kept) => kept !== target)));
		}
	};

	/** A Worktree that opens becomes where the person is, unless they have moved on meanwhile. */
	const openInto = async (
		run: () => Promise<ActionResult<WorkbenchWorktreeOpening>>,
	): Promise<void> => {
		const completeActivation = beginWorkspaceActivation();
		const result = await run();
		if (mounted.current && result.kind === 'completed' && result.value !== undefined) {
			completeActivation(result.value.workspaceId);
		}
	};

	/** What the rows show: the last answer, or while Git is asked again, the one that still holds. */
	const discoveryOf = (workspaceId: string): WorkspaceDiscovery => {
		const state = discoveries.get(workspaceId);
		if (state === undefined || state.settled === null) return READING;
		const { reading, settled } = state;
		if (!reading) return settled.result;
		return settled.result.kind === 'discovered' &&
			sameWorktreeRowLine(settled.line, locations.get(workspaceId)?.line ?? null)
			? settled.result
			: READING;
	};

	const rowsShown = (workspaceId: string): boolean => {
		const settled = discoveries.get(workspaceId)?.settled ?? null;
		return worktreeRowsShown({
			line: locations.get(workspaceId)?.line ?? null,
			settled:
				settled === null ? null : { git: settled.result.kind === 'discovered', line: settled.line },
		});
	};

	const newWorktreeRow = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		discovery: WorkbenchWorktreeDiscovery | null,
	): WorkbenchActionMenuCommand => ({
		disabled: discovery === null,
		icon: 'git-branch',
		id: 'new-worktree',
		kind: 'command',
		label: intl.formatMessage(workbenchMessages.worktreeNew),
		onSelect: () => void openInto(() => available.create({ workspaceId }).completion),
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
							disabled: pending.has(checkout.path),
							icon: 'git-branch',
							id: `worktree-checkout-${index}`,
							kind: 'command',
							label: checkout.branch ?? checkout.path,
							onSelect: () =>
								void openInto(() =>
									follow(checkout.path, () => available.open({ path: checkout.path, workspaceId })),
								),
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
		/**
		 * Close and Remove Worktree… is the one removal entry. Where a removal of this Workspace
		 * stopped, it continues that removal, since a new one beside it is not proven safe; that row
		 * stays reachable even where Git no longer answers there.
		 */
		const removalIn = (answer: WorkspaceDiscovery): (() => void) | null => {
			const stopped = answer.kind === 'reading' ? null : answer.stoppedRemoval;
			if (stopped !== null) {
				return () =>
					void follow(workspaceId, () =>
						commands.resume({
							cause: stopped.cause,
							operationId: stopped.operationId,
							workspaceId,
						}),
					);
			}
			const target = answer.kind === 'discovered' ? answer.discovery.removal : null;
			if (target === null) return null;
			return () =>
				void follow(workspaceId, () =>
					commands.remove({
						branch: target.branch,
						path: target.path,
						terminalCount: target.terminalCount,
						workspaceId,
					}),
				);
		};
		const remove = removalIn(state);
		const removalEntry: WorkbenchActionMenuCommand | null =
			remove === null
				? null
				: {
						destructive: true,
						disabled: pending.has(workspaceId),
						icon: 'trash',
						id: 'remove-worktree',
						kind: 'command',
						label: intl.formatMessage(workbenchMessages.worktreeRemove),
						// Shown from an earlier answer, the row waits for Git's answer now and acts on it, so
						// the confirmation names the terminals and branch as they are. An answer that no
						// longer offers it says why, as the TUI does.
						onSelect: () => {
							const reading = reads.current.get(workspaceId);
							if (reading === undefined) {
								remove();
								return;
							}
							void reading.then((answer) => {
								if (!mounted.current) return;
								const current = removalIn(answer);
								if (current === null) commands.refuse(refusalCause(answer));
								else current();
							});
						},
					};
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

	return { menu, prefetch, projectEntry, refresh };
}
