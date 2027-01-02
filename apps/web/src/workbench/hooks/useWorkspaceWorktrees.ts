import type { ActionExecution } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { type MessageDescriptor, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { standsInRepository } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { WorkbenchWorktreeCommands } from '../components/workbench-sidebar/types/workbench-sidebar-types';
import {
	branchRowDetails,
	matchesBranchRow,
	type WorkbenchBranchRow,
	workbenchBranchRows,
} from '../model/workbench-branch-rows';
import { workbenchRepositoryAddition } from '../model/workbenchRepositoryAddition';
import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../types/workbench-action-menu';
import type { WorkbenchRepositorySurvey } from '../types/workbench-repositories';
import type {
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
} from '../types/workbench-worktrees';
import type { WorkbenchWorkspace } from '../../project-workspace';
import { ROWS_WITHOUT_SEARCH } from '../utils/menu-search';
import {
	lineSaysGit,
	sameWorktreeRowLine,
	worktreeRowsShown,
	type WorktreeRowsEvidence,
} from '../utils/worktree-rows-evidence';

/** How many branches the submenu shows at once; a search finds the others. */
const SHOWN_BRANCHES = 100;
/** How long a typed text rests before the Session is asked for what the list does not reach. */
const SEARCH_REST_MILLISECONDS = 200;

type WorkspaceDiscovery = { readonly kind: 'reading' } | WorkbenchWorktreeDiscoveryResult;

const READING: WorkspaceDiscovery = { kind: 'reading' };

/** What reads of a Workspace's repositories said, and whether Git is being asked again. */
interface WorkspaceWorktreeState {
	readonly reading: boolean;
	/** The last read that settled, with the line its row showed as that read began. */
	readonly settled: {
		readonly line: WorktreeRowsEvidence['line'];
		readonly result: WorkbenchWorktreeDiscoveryResult;
	} | null;
}

/** The branches the Session has for a typed text, of repositories with more than a read lists. */
interface BranchSearch {
	/** Null where the Session did not say. */
	readonly found: WorkbenchRepositorySurvey | 'reading' | null;
	readonly text: string;
	readonly workspaceId: string;
}

/** What a Workspace's menu says of its own worktrees. */
export interface WorkspaceOwnWorktrees {
	/** Add a Repository…, where the folder of its worktrees takes one more. */
	readonly addRepository: WorkbenchActionMenuCommand | null;
	/** Whether the Workspace has a worktree that it may remove, which keeps it with its repository. */
	readonly linked: boolean;
	/**
	 * Close and Remove Worktree…, which stands under Close: for what the Workspace may remove, or a
	 * removal of it that stopped.
	 */
	readonly removal: WorkbenchActionMenuCommand | null;
}

export interface WorkspaceWorktreesView {
	/**
	 * New Branch… and Open Existing Branch ▸ from a Workspace; none while no repository is known in its
	 * reach.
	 */
	readonly branches: (workspaceId: string) => readonly WorkbenchActionMenuEntry[];
	/**
	 * Whether Git is known where the Workspace itself stands, rather than only where others of its
	 * Project do.
	 */
	readonly inGit: (workspaceId: string) => boolean;
	readonly own: (workspaceId: string) => WorkspaceOwnWorktrees;
	/**
	 * Reads the Workspace's repositories ahead of its menu, where nothing Git said still speaks for
	 * what its row shows; the pointer or keyboard focus coming to the row calls it.
	 */
	readonly prefetch: (workspaceId: string) => void;
	/** Reads the Workspace's repositories again; a menu calls it each time it opens. */
	readonly refresh: (workspaceId: string) => void;
}

interface UseWorkspaceWorktreesOptions {
	readonly commands: WorkbenchWorktreeCommands | undefined;
	/** What each Workspace's row shows of where it stands, including the branch Git reported there. */
	readonly locations: {
		readonly get: (
			workspaceId: string,
		) => { readonly line: WorktreeRowsEvidence['line'] } | undefined;
	};
	readonly workspaces: readonly WorkbenchWorkspace[];
}

const NO_OWN_WORKTREES: WorkspaceOwnWorktrees = {
	addRepository: null,
	linked: false,
	removal: null,
};

/** Why a removal chosen from an earlier answer cannot go on, by Git's answer now, as the File Bar says. */
function refusalCause(answer: WorkbenchWorktreeDiscoveryResult): WorkbenchWorktreeFailureCause {
	if (answer.kind === 'discovered') return 'source-changed';
	return answer.reason === 'not-repository' ? 'not-repository' : 'listing-unavailable';
}

/**
 * What Git says of the Workspaces' repositories, as the rows of Project and Workspace menus: the two
 * that open a branch with its own files, a new one or one that exists, and what a Workspace may do
 * with its own worktrees. Each opening asks Git again. Until it answers, the rows show the last
 * answer that found Git while the row still shows what it showed as that read began, as the TUI keeps
 * its answers. The pointer or keyboard focus coming to a row reads ahead where nothing known speaks
 * for it, so a first opening usually finds its answer. The rows show only where Git is known, from
 * the row's line or a discovery that found Git, so a Workspace outside Git never shows them. They
 * invoke Workbench Actions, which own the decisions and enter what opens; a branch's row waits while
 * one opens it, and a removal's while one removes it.
 */
export function useWorkspaceWorktrees({
	commands,
	locations,
	workspaces,
}: UseWorkspaceWorktreesOptions): WorkspaceWorktreesView {
	const intl = useOrchbeeIntl();
	const [discoveries, setDiscoveries] = React.useState<ReadonlyMap<string, WorkspaceWorktreeState>>(
		() => new Map(),
	);
	/** The rows of branches being opened, and the Workspaces being removed, by ID. */
	const [pending, setPending] = React.useState<ReadonlySet<string>>(() => new Set());
	const [search, setSearch] = React.useState<BranchSearch | null>(null);
	const searchRest = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	/** The read under way for each Workspace; an opening meanwhile awaits it rather than asking again. */
	const reads = React.useRef(new Map<string, Promise<WorkbenchWorktreeDiscoveryResult>>());
	const mounted = React.useRef(true);

	React.useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			clearTimeout(searchRest.current);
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

	/** Asks the Session for the branches a typed text names, once the typing rests. */
	const searchFurther = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		query: string,
	): void => {
		clearTimeout(searchRest.current);
		const text = query.trim();
		if (text === '') {
			setSearch(null);
			return;
		}
		setSearch({ found: 'reading', text, workspaceId });
		const settle = (found: WorkbenchRepositorySurvey | null): void => {
			if (!mounted.current) return;
			setSearch((current) =>
				current?.text === text && current.workspaceId === workspaceId
					? { found, text, workspaceId }
					: current,
			);
		};
		searchRest.current = setTimeout(
			() => void available.branches(workspaceId, text).then(settle, () => settle(null)),
			SEARCH_REST_MILLISECONDS,
		);
	};

	/** Runs a command with the rows of `target` waiting for it. */
	const follow = async (target: string, start: () => ActionExecution<void>): Promise<void> => {
		setPending((current) => new Set(current).add(target));
		try {
			await start().completion;
		} finally {
			if (mounted.current) {
				setPending((current) => new Set([...current].filter((kept) => kept !== target)));
			}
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

	const inGit = (workspaceId: string): boolean => {
		const line = locations.get(workspaceId)?.line ?? null;
		if (lineSaysGit(line)) return true;
		const settled = discoveries.get(workspaceId)?.settled ?? null;
		if (settled?.result.kind !== 'discovered' || !sameWorktreeRowLine(settled.line, line)) {
			return false;
		}
		const { repositories, source } = settled.result.discovery.survey;
		return standsInRepository(repositories, source);
	};

	/** One dim row that says what is known in place of the branches. */
	const status = (message: MessageDescriptor): WorkbenchActionMenuCommand => ({
		disabled: true,
		icon: 'git-branch',
		id: 'branch-status',
		kind: 'command',
		label: intl.formatMessage(message),
		onSelect: () => undefined,
	});

	const branchRow = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		row: WorkbenchBranchRow,
	): WorkbenchActionMenuCommand => {
		const { opening } = row;
		const end = branchRowDetails(row, intl).join(' · ');
		return {
			detail: end === '' ? undefined : end,
			disabled: pending.has(row.id),
			icon: 'git-branch',
			id: row.id,
			kind: 'command',
			label: row.name,
			onSelect: () => void follow(row.id, () => available.open({ opening, workspaceId })),
		};
	};

	/**
	 * The branches that a query names, the first hundred of them: those on disk that no Workspace has
	 * and the others, each under its heading. What the Session found for the query takes the place of
	 * what the last read lists once it is there.
	 */
	const branchGroups = (
		available: WorkbenchWorktreeCommands,
		workspaceId: string,
		state: WorkspaceDiscovery,
		query: string,
	): readonly WorkbenchActionMenuGroup[] => {
		const alone = (message: MessageDescriptor): readonly WorkbenchActionMenuGroup[] => [
			{ commands: [status(message)], id: 'branch-status' },
		];
		if (state.kind === 'reading') return alone(workbenchMessages.branchesReading);
		if (state.kind === 'failed') {
			return alone(
				state.reason === 'not-repository'
					? workbenchMessages.worktreeNotRepository
					: workbenchMessages.worktreeListingUnavailable,
			);
		}
		const text = query.trim();
		const asked =
			search !== null && search.workspaceId === workspaceId && search.text === text
				? search.found
				: null;
		const { survey } = state.discovery;
		const further = asked === 'reading' ? null : asked;
		const rows = workbenchBranchRows(further ?? survey).filter((row) =>
			matchesBranchRow(row, text),
		);
		if (rows.length === 0) {
			if (asked === 'reading') return alone(workbenchMessages.branchesReading);
			return text === '' ? alone(workbenchMessages.branchesNone) : [];
		}
		const shown = rows.slice(0, SHOWN_BRANCHES);
		const commandsOf = (onDisk: boolean) =>
			shown
				.filter((row) => row.onDisk === onDisk)
				.map((row) => branchRow(available, workspaceId, row));
		const onDisk = commandsOf(true);
		const more =
			rows.length > shown.length ||
			(further ?? survey).repositories.some(({ moreBranches }) => moreBranches);
		return [
			{
				commands: onDisk,
				id: 'branches-on-disk',
				label: intl.formatMessage(workbenchMessages.branchesOnDisk),
			},
			{
				commands: [...commandsOf(false), ...(more ? [status(workbenchMessages.branchesMore)] : [])],
				id: 'branches',
				label:
					onDisk.length === 0 ? undefined : intl.formatMessage(workbenchMessages.branchesOthers),
			},
		];
	};

	const branches = (workspaceId: string): readonly WorkbenchActionMenuEntry[] => {
		if (commands === undefined || !rowsShown(workspaceId)) return [];
		const state = discoveryOf(workspaceId);
		const survey = state.kind === 'discovered' ? state.discovery.survey : null;
		const moreBranches =
			survey?.repositories.some((repository) => repository.moreBranches) === true;
		const groups = (query: string) => branchGroups(commands, workspaceId, state, query);
		const rows = groups('').reduce((count, group) => count + group.commands.length, 0);
		return [
			{
				icon: 'worktree',
				id: 'new-branch',
				kind: 'command',
				label: intl.formatMessage(workbenchMessages.branchNew),
				onSelect: () => void commands.create({ workspaceId }),
				whole: true,
			},
			{
				emptyLabel: () => intl.formatMessage(workbenchMessages.branchesNoMatch),
				groups,
				icon: 'git-branch',
				id: 'existing-branch',
				kind: 'search-submenu',
				label: intl.formatMessage(workbenchMessages.branchOpen),
				...(moreBranches
					? { onQueryChange: (query: string) => searchFurther(commands, workspaceId, query) }
					: {}),
				searchLabel:
					rows > ROWS_WITHOUT_SEARCH
						? intl.formatMessage(workbenchMessages.branchesSearch)
						: undefined,
				wide: true,
			},
		];
	};

	const own = (workspaceId: string): WorkspaceOwnWorktrees => {
		if (commands === undefined) return NO_OWN_WORKTREES;
		const state = discoveryOf(workspaceId);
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
			const removal = answer.kind === 'discovered' ? answer.discovery.removal : null;
			return removal === null
				? null
				: () => void follow(workspaceId, () => commands.remove({ removal, workspaceId }));
		};
		const remove = removalIn(state);
		const removal: WorkbenchActionMenuCommand | null =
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
		const workspace = workspaces.find(({ id }) => id === workspaceId);
		const addable =
			workspace !== undefined &&
			state.kind === 'discovered' &&
			workbenchRepositoryAddition(workspace, state.discovery.survey) !== null;
		return {
			addRepository: addable
				? {
						icon: 'repo',
						id: 'add-repository',
						kind: 'command',
						label: intl.formatMessage(workbenchMessages.workspaceAddRepository),
						onSelect: () => void commands.addRepository(workspaceId),
					}
				: null,
			linked: removal !== null,
			removal,
		};
	};

	return { branches, inGit, own, prefetch, refresh };
}
