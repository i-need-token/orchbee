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
import type { WorkbenchRepositorySurvey } from '../../types/workbench-repositories';
import type {
	WorkbenchWorktreeDiscoveryResult,
	WorkbenchWorktreeFailureCause,
	WorkbenchWorktreeRemoval,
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

/** A repository with a worktree for each branch, and whether a Workspace stands there. */
function survey(
	...checkouts: readonly (readonly [branch: string, workspaceStands: boolean])[]
): WorkbenchRepositorySurvey {
	return {
		groupName: null,
		repositories: [
			{
				base: null,
				branches: [],
				checkouts: checkouts.map(([branch, workspaceStands]) => ({
					branch,
					linked: true,
					missing: false,
					path: `C:\\worktrees\\${branch}`,
					workspaces: workspaceStands ? [{ workspaceId: `in-${branch}` }] : [],
				})),
				commonDirectory: 'C:\\repo\\.git',
				directory: 'C:\\repo',
				moreBranches: false,
				name: 'repo',
				root: 'C:\\repo',
				stoodIn: true,
			},
		],
		source: 'C:\\repo',
		together: true,
	};
}

function discovered(
	found: WorkbenchRepositorySurvey,
	removal: WorkbenchWorktreeRemoval | null = null,
): WorkbenchWorktreeDiscoveryResult {
	return {
		discovery: { removal, survey: found, workspaceId: WORKSPACE },
		kind: 'discovered',
		stoppedRemoval: null,
	};
}

const GIT = discovered(survey());

/** A Workspace in a linked checkout it may remove, with `terminals` running there. */
function removable(terminals: number): WorkbenchWorktreeDiscoveryResult {
	return discovered(survey(), {
		branch: 'feature',
		path: 'C:\\worktrees\\feature',
		terminalCount: terminals,
	});
}

/** The groups of Open Existing Branch ▸: each heading with its rows. */
function branchGroups(entries: readonly WorkbenchActionMenuEntry[]) {
	const entry = entries.find(({ id }) => id === 'existing-branch');
	return entry?.kind === 'search-submenu'
		? entry.groups('').map(({ commands, label }) => ({
				heading: label,
				rows: commands.map((row) => ({
					detail: row.detail,
					disabled: row.disabled === true,
					label: row.label,
				})),
			}))
		: null;
}

/** Each read waits until the test answers it. */
function renderWorktrees(initial: ReadonlyMap<string, WorkbenchSidebarWorkspaceLocation>) {
	const answers: ((result: WorkbenchWorktreeDiscoveryResult) => void)[] = [];
	const removed: WorkbenchWorktreeRemovalInput[] = [];
	const refused: WorkbenchWorktreeFailureCause[] = [];
	const commands: WorkbenchWorktreeCommands = {
		addRepository: rejected,
		branches: () => Promise.resolve(null),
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
		({ locations }) => useWorkspaceWorktrees({ commands, locations, workspaces: [] }),
		{ initialProps: { locations: initial }, wrapper: I18nWrapper },
	);
	/** Whether the rows that open a branch show now. */
	const shown = () => rendered.result.current.branches(WORKSPACE).length > 0;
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
	const inGit = () => rendered.result.current.inGit(WORKSPACE);
	const removal = () => rendered.result.current.own(WORKSPACE).removal;
	const listed = () => branchGroups(rendered.result.current.branches(WORKSPACE));
	return {
		answer,
		inGit,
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
	it('never shows the branches for a folder outside Git, before, during, or after its read', async () => {
		const worktrees = renderWorktrees(location({ kind: 'folder', text: 'C:\\notes' }));

		expect(worktrees.shown()).toBe(false);
		await expect(worktrees.read(NOT_REPOSITORY)).resolves.toEqual({ after: false, during: false });
		await expect(worktrees.read(TIMED_OUT)).resolves.toEqual({ after: false, during: false });
	});

	it('shows the branches once Git is known there, and hides them after a failed read', async () => {
		const worktrees = renderWorktrees(location({ kind: 'folder', text: 'C:\\notes' }));
		await worktrees.read(NOT_REPOSITORY);

		// The terminal changed into a repository, and Git named its branch.
		worktrees.rerender({ locations: location({ kind: 'branch', text: 'main' }) });
		expect(worktrees.shown()).toBe(true);
		await expect(worktrees.read(TIMED_OUT)).resolves.toEqual({ after: false, during: true });

		// A detached checkout shows no branch, so only a read that finds Git shows the rows.
		worktrees.rerender({ locations: location({ kind: 'folder', text: 'C:\\repo' }) });
		expect(worktrees.shown()).toBe(false);
		await expect(worktrees.read(GIT)).resolves.toEqual({ after: true, during: false });
	});

	it('tells a folder outside Git from the repositories that others of the Project stand in', async () => {
		const worktrees = renderWorktrees(location({ kind: 'folder', text: 'C:\\notes' }));
		await worktrees.read(discovered({ ...survey(), source: 'C:\\notes' }));
		// The Project's `+` still offers their branches.
		expect({ inGit: worktrees.inGit(), shown: worktrees.shown() }).toEqual({
			inGit: false,
			shown: true,
		});

		// The folder that holds the repositories shows no branch of its own.
		worktrees.rerender({ locations: location({ kind: 'folder', text: 'C:\\' }) });
		await worktrees.read(discovered({ ...survey(['feature', true]), source: 'C:\\worktrees' }));
		expect(worktrees.inGit()).toBe(true);
		await worktrees.read(NOT_REPOSITORY);
		expect(worktrees.inGit()).toBe(false);

		worktrees.rerender({ locations: location({ kind: 'branch', text: 'main' }) });
		expect(worktrees.inGit()).toBe(true);
	});

	it('lists what is left on disk apart from what a Workspace has, and says where there is nothing', async () => {
		const worktrees = renderWorktrees(location({ kind: 'branch', text: 'main' }));
		await worktrees.read(discovered(survey(['taken', true], ['free', false])));
		expect(worktrees.listed()).toEqual([
			{
				heading: expect.any(String),
				rows: [{ detail: undefined, disabled: false, label: 'free' }],
			},
			{
				heading: expect.any(String),
				rows: [{ detail: expect.any(String), disabled: false, label: 'taken' }],
			},
		]);

		await worktrees.read(GIT);
		expect(worktrees.listed()).toEqual([
			{
				heading: undefined,
				rows: [{ detail: undefined, disabled: true, label: expect.any(String) }],
			},
		]);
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
		expect(worktrees.removed.map(({ removal }) => removal.terminalCount)).toEqual([3]);

		// An answer that no longer offers the removal says why instead.
		worktrees.reopen();
		act(() => worktrees.removal()?.onSelect(CLICK));
		await worktrees.answer(GIT);
		expect(worktrees.removed).toHaveLength(1);
		expect(worktrees.refused).toEqual(['source-changed']);
		expect(worktrees.removal()).toBeNull();
	});
});
