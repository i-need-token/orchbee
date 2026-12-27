// @vitest-environment jsdom

import type { ActionExecution } from '@orchbee/actions';
import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement, type MouseEvent, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import type { WorkbenchWorktreeRemovalInput } from '../../actions/workbench-action-ids';
import type { WorkbenchSidebarWorkspaceLocation } from '../../components/workbench-sidebar/hooks/useWorkbenchSidebarWorkspaceLocations';
import type { WorkbenchWorktreeCommands } from '../../components/workbench-sidebar/types/workbench-sidebar-types';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import type {
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
} from '../../types/workbench-worktrees';
import { useWorkspaceWorktrees } from '../useWorkspaceWorktrees';

const WORKSPACE = 'workspace-1';

function I18nWrapper({ children }: { readonly children: ReactNode }) {
	return createElement(OrchbeeI18nProvider, { locale: 'en-US' }, children);
}

function rejected(): never {
	throw new Error('The test runs no Worktree command.');
}

/** The click a menu row receives; the rows here read nothing from it. */
const CLICK = {} as MouseEvent<HTMLElement>;

const REMOVED: ActionExecution<void> = {
	cancel: () => undefined,
	completion: Promise.resolve({ kind: 'completed' }),
	executionId: 'removed',
	getSnapshot: () => ({ progress: null, result: { kind: 'completed' }, state: 'completed' }),
	subscribe: () => ({ dispose: () => undefined }),
};

function location(
	line: WorkbenchSidebarWorkspaceLocation['line'],
): ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation> {
	return new Map([
		[
			WORKSPACE,
			{
				added: 0,
				branch: null,
				changesLabel: null,
				divergenceLabel: null,
				folder: null,
				heldName: null,
				line,
				removed: 0,
			},
		],
	]);
}

const NOT_REPOSITORY: WorkbenchWorktreeDiscoveryResult = {
	kind: 'failed',
	reason: 'not-repository',
	stoppedRemoval: null,
};
const TIMED_OUT: WorkbenchWorktreeDiscoveryResult = {
	kind: 'failed',
	reason: 'unavailable',
	stoppedRemoval: null,
};
const GIT: WorkbenchWorktreeDiscoveryResult = {
	discovery: { checkouts: [], removal: null, workspaceId: WORKSPACE },
	kind: 'discovered',
	stoppedRemoval: null,
};

/** A Workspace in a linked checkout it may remove, with `terminals` running there. */
function removable(terminals: number): WorkbenchWorktreeDiscoveryResult {
	return {
		discovery: {
			checkouts: [],
			removal: { branch: 'feature', path: 'C:\\worktrees\\feature', terminalCount: terminals },
			workspaceId: WORKSPACE,
		},
		kind: 'discovered',
		stoppedRemoval: null,
	};
}

function discovered(
	...checkouts: readonly (readonly [branch: string, workspaceStands: boolean])[]
): WorkbenchWorktreeDiscoveryResult {
	return {
		discovery: {
			checkouts: checkouts.map(([branch, workspaceStands]) => ({
				branch,
				path: `C:\\worktrees\\${branch}`,
				workspaceStands,
			})),
			removal: null,
			workspaceId: WORKSPACE,
		},
		kind: 'discovered',
		stoppedRemoval: null,
	};
}

/** The checkout group of a Worktrees ▸ entry: its heading and each row's label and state. */
function checkoutGroup(entry: WorkbenchActionMenuEntry | null) {
	if (entry?.kind !== 'search-submenu') return null;
	const group = entry.groups('').find((candidate) => candidate.id === 'worktree-checkouts');
	return {
		heading: group?.label,
		rows: group?.commands.map((row) => ({ disabled: row.disabled === true, label: row.label })),
	};
}

/** Each read waits until the test answers it. */
function renderWorktrees(initial: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>) {
	const answers: ((result: WorkbenchWorktreeDiscoveryResult) => void)[] = [];
	const removed: WorkbenchWorktreeRemovalInput[] = [];
	const refused: WorkbenchWorktreeFailureCause[] = [];
	const commands: WorkbenchWorktreeCommands = {
		create: rejected,
		discover: () =>
			new Promise((resolve) => {
				answers.push(resolve);
			}),
		open: rejected,
		refuse: (cause) => refused.push(cause),
		remove: (input) => {
			removed.push(input);
			return REMOVED;
		},
		resume: rejected,
	};
	const rendered = renderHook(
		({ locations }) =>
			useWorkspaceWorktrees({
				beginWorkspaceActivation: () => () => undefined,
				commands,
				locations,
			}),
		{ initialProps: { locations: initial }, wrapper: I18nWrapper },
	);
	/** Whether the Workspace menu and the Project menu each show Worktrees ▸ now. */
	const shown = () => {
		const { menu, projectEntry } = rendered.result.current;
		return {
			project: projectEntry(WORKSPACE) !== null,
			workspace: menu(WORKSPACE).entry !== null,
		};
	};
	/** Opens the menu again, so Git is asked again; `answer` settles that read. */
	const reopen = () => act(() => rendered.result.current.refresh(WORKSPACE));
	const answer = async (result: WorkbenchWorktreeDiscoveryResult) => {
		await act(async () => answers.at(-1)?.(result));
	};
	const read = async (result: WorkbenchWorktreeDiscoveryResult) => {
		reopen();
		const during = shown();
		await answer(result);
		return { after: shown(), during };
	};
	const removal = () => rendered.result.current.menu(WORKSPACE).removal;
	/** The checkout group of the Workspace menu's and the Project menu's Worktrees ▸. */
	const listed = () => {
		const { menu, projectEntry } = rendered.result.current;
		return {
			project: checkoutGroup(projectEntry(WORKSPACE)),
			workspace: checkoutGroup(menu(WORKSPACE).entry),
		};
	};
	return {
		answer,
		listed,
		read,
		refused,
		removal,
		removed,
		reopen,
		rerender: rendered.rerender,
		shown,
	};
}

afterEach(() => cleanup());

describe('useWorkspaceWorktrees', () => {
	const hidden = { project: false, workspace: false };
	const visible = { project: true, workspace: true };

	it('never shows Worktrees ▸ for a folder outside Git, before, during, or after its read', async () => {
		const worktrees = renderWorktrees(location({ kind: 'folder', text: 'C:\\notes' }));

		expect(worktrees.shown()).toEqual(hidden);
		await expect(worktrees.read(NOT_REPOSITORY)).resolves.toEqual({
			after: hidden,
			during: hidden,
		});
		await expect(worktrees.read(TIMED_OUT)).resolves.toEqual({ after: hidden, during: hidden });
	});

	it('shows Worktrees ▸ once Git is known there, and hides it again after a failed read', async () => {
		const worktrees = renderWorktrees(location({ kind: 'folder', text: 'C:\\notes' }));
		await worktrees.read(NOT_REPOSITORY);

		// The terminal changed into a repository, and Git named its branch.
		worktrees.rerender({ locations: location({ kind: 'branch', text: 'main' }) });
		expect(worktrees.shown()).toEqual(visible);
		await expect(worktrees.read(TIMED_OUT)).resolves.toEqual({ after: hidden, during: visible });

		// A detached checkout shows no branch, so only a read that finds Git shows the submenu.
		worktrees.rerender({ locations: location({ kind: 'folder', text: 'C:\\repo' }) });
		expect(worktrees.shown()).toEqual(hidden);
		await expect(worktrees.read(GIT)).resolves.toEqual({ after: visible, during: hidden });
	});

	it('offers to open only the checkouts no Workspace stands in, under a heading', async () => {
		const worktrees = renderWorktrees(location({ kind: 'branch', text: 'main' }));
		await worktrees.read(discovered(['taken', true], ['free', false]));
		const { project, workspace } = worktrees.listed();
		expect(workspace).toEqual(project);
		expect(workspace?.heading).toEqual(expect.any(String));
		expect(workspace?.rows).toEqual([{ disabled: false, label: 'free' }]);

		// Every other checkout has its Workspace, so one disabled row says so in place of the list.
		await worktrees.read(discovered(['taken', true]));
		const rows = worktrees.listed().workspace?.rows;
		expect(rows).toHaveLength(1);
		expect(rows?.[0]).toMatchObject({ disabled: true });
		expect(rows?.[0]?.label).not.toEqual('taken');
	});

	it('shows the last answer at once while Git is asked again, and acts on the new one', async () => {
		const worktrees = renderWorktrees(location({ kind: 'branch', text: 'feature' }));
		await worktrees.read(removable(1));

		// Opened again, the menu ends with the removal before Git answers, and a choice waits for it,
		// so the confirmation counts the terminals running now.
		worktrees.reopen();
		expect(worktrees.removal()).not.toBeNull();
		act(() => worktrees.removal()?.onSelect(CLICK));
		expect(worktrees.removed).toEqual([]);
		await worktrees.answer(removable(3));
		expect(worktrees.removed).toEqual([expect.objectContaining({ terminalCount: 3 })]);

		// An answer that no longer offers the removal says why instead.
		worktrees.reopen();
		act(() => worktrees.removal()?.onSelect(CLICK));
		await worktrees.answer(GIT);
		expect(worktrees.removed).toHaveLength(1);
		expect(worktrees.refused).toEqual(['source-changed']);
		expect(worktrees.removal()).toBeNull();
	});
});
