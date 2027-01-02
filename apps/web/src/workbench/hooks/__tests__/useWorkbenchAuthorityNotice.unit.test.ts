// @vitest-environment jsdom

import type { ActionExecution, ActionResult } from '@orchbee/actions';
import { OrchbeeI18nProvider, workbenchMessages } from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { inertWorkbenchAuthority } from '../../../__tests__/inertWorkbenchAuthority';
import {
	activeTerminalContext,
	createSnapshotRuntime,
	FIXTURE_INTL,
	fixtureContextId,
	fixtureDirectoryId,
	fixturePresentationId,
	fixtureTabId,
	fixtureWorkspaceId,
	publishSnapshot,
	snapshotContext,
	snapshotDirectory,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';
import type {
	WorkbenchAgentStartFailure,
	WorkbenchAuthority,
	WorkbenchAuthorityCloseContext,
	WorkbenchAuthorityClosure,
} from '../../types/workbench-authority';
import type { WorkbenchWorktreeOutcome, WorkbenchWorktrees } from '../../types/workbench-worktrees';
import { WorkbenchFloatingWindows } from '../../model/WorkbenchFloatingWindows';
import { WorkbenchHiddenDockedAreas } from '../../model/WorkbenchHiddenDockedAreas';
import { useWorkbenchAuthorityNotice } from '../useWorkbenchAuthorityNotice';

const STOPPED = FIXTURE_INTL.formatMessage(workbenchMessages.tabCloseFailed, {
	label: 'Workspace 1',
});

function I18nWrapper({ children }: { readonly children: ReactNode }) {
	return createElement(OrchbeeI18nProvider, { locale: 'en-US' }, children);
}

function localeWrapper(locale: 'en-US' | 'zh-CN') {
	return function LocaleWrapper({ children }: { readonly children: ReactNode }) {
		return createElement(OrchbeeI18nProvider, { locale }, children);
	};
}

/** An Action execution already settled as `result`, the way a refused button press settles. */
function settledExecution(result: ActionResult<unknown>): ActionExecution<unknown> {
	return {
		cancel: () => undefined,
		completion: Promise.resolve(result),
		executionId: 'settled-execution',
		getSnapshot: () => ({ progress: null, result, state: 'blocked' }),
		subscribe: () => ({ dispose: () => undefined }),
	};
}

const EXPECTED_NOTICE = {
	'en-US': {
		notApplied: "Couldn't apply the change.",
		update: "There's nothing to update right now.",
	},
	'zh-CN': {
		notApplied: '没能应用这项更改。',
		update: '目前没有需要更新的内容。',
	},
} as const;

/** Workspaces `sequences` in Recents, each in Directory 1 with one Tab numbered like it. */
function workspacesSnapshot(revision: number, sequences: readonly number[]) {
	return workbenchSnapshot(
		revision,
		{
			directories: [snapshotDirectory(1)],
			workspaces: sequences.map((sequence) =>
				snapshotWorkspace(sequence, { primaryDirectoryId: fixtureDirectoryId(1) }),
			),
		},
		sequences.map((sequence) => snapshotContext(sequence, [snapshotTab(sequence)])),
	);
}

/**
 * The window shows Workspace 1 of 1 and 2 and closes `closure` through an authority the test drives:
 * `leave` takes Workspace 1 out as its accepted close does, or for a Tab close only says the Tab
 * left, and `settle` ends the close.
 */
function closeShown(
	closure: WorkbenchAuthorityClosure = {
		type: 'workspace-close',
		workspaceId: fixtureWorkspaceId(1),
	},
) {
	let markLeft: (() => void) | undefined;
	let settle: ((result: ActionResult<void>) => void) | undefined;
	const authority = inertWorkbenchAuthority({
		close: (context) =>
			new Promise<ActionResult<void>>((resolve) => {
				markLeft = context.markLeft;
				settle = resolve;
			}),
	} satisfies Partial<WorkbenchAuthority>);
	const runtime = createSnapshotRuntime(workspacesSnapshot(1, [1, 2]));
	const rendered = renderHook(
		() =>
			useWorkbenchAuthorityNotice(
				authority,
				runtime,
				new WorkbenchFloatingWindows(),
				new WorkbenchHiddenDockedAreas(),
			),
		{
			wrapper: I18nWrapper,
		},
	);
	const context = {
		markCommitted: vi.fn<() => void>(),
		markLeft: vi.fn<() => void>(),
		signal: new AbortController().signal,
	} satisfies WorkbenchAuthorityCloseContext;
	let closing: Promise<ActionResult<void>> | undefined;
	act(() => {
		closing = rendered.result.current.authority.close(context, closure);
	});
	return {
		context,
		leave: () =>
			act(() => {
				if (closure.type === 'workspace-close')
					publishSnapshot(runtime, workspacesSnapshot(2, [2]));
				markLeft?.();
			}),
		/** The title the window gave the first Tab of Workspace 1. */
		tabLabel: activeTerminalContext(runtime).tabModel.getSnapshot().tabs[0]?.title ?? '',
		notice: () => rendered.result.current.notice,
		publishAgain: () =>
			act(() => {
				publishSnapshot(runtime, workspacesSnapshot(3, [2]));
			}),
		settle: (result: ActionResult<void>) =>
			act(async () => {
				settle?.(result);
				await closing;
			}),
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('useWorkbenchAuthorityNotice', () => {
	it('keeps each same-named Worktree visible only while its own creation is pending', async () => {
		const finish = new Map<string, (outcome: WorkbenchWorktreeOutcome) => void>();
		const authority = inertWorkbenchAuthority({
			worktrees: {
				branches: vi.fn<WorkbenchWorktrees['branches']>(),
				discover: vi.fn<WorkbenchWorktrees['discover']>(),
				known: () => null,
				leftBy: vi.fn<WorkbenchWorktrees['leftBy']>(),
				removalFacts: vi.fn<WorkbenchWorktrees['removalFacts']>(),
				repositoriesIn: vi.fn<WorkbenchWorktrees['repositoriesIn']>(),
				run: (command) => {
					if (command.kind !== 'create') throw new Error('Expected Worktree creation.');
					return new Promise((resolve) => {
						finish.set(command.workspaceId, resolve);
					});
				},
			},
		});
		const runtime = createSnapshotRuntime(workspacesSnapshot(1, [1, 2]));
		const { result } = renderHook(
			() =>
				useWorkbenchAuthorityNotice(
					authority,
					runtime,
					new WorkbenchFloatingWindows(),
					new WorkbenchHiddenDockedAreas(),
				),
			{
				wrapper: I18nWrapper,
			},
		);
		const worktrees = result.current.authority.worktrees;
		if (worktrees === undefined) throw new Error('Missing Worktree authority.');
		const create = (sequence: number) =>
			worktrees.run({
				branch: 'topic',
				kind: 'create',
				repositories: [{ directory: '/srv/app', root: '/srv/app' }],
				together: false,
				workspaceId: fixtureWorkspaceId(sequence),
			});
		let one: Promise<WorkbenchWorktreeOutcome>;
		let two: Promise<WorkbenchWorktreeOutcome>;
		act(() => {
			one = create(1);
			two = create(2);
		});
		const pending = result.current.progress;
		expect(pending.map(({ name }) => name)).toEqual(['topic', 'topic']);
		await act(async () => {
			finish.get(fixtureWorkspaceId(2))?.({ kind: 'failed', cause: 'git', resumable: null });
			await two;
		});
		expect(result.current.progress).toEqual([pending[0]]);
		await act(async () => {
			finish.get(fixtureWorkspaceId(1))?.({ kind: 'opened', workspaceId: fixtureWorkspaceId(3) });
			await one;
		});
		expect(result.current.progress).toEqual([]);
	});

	it('reports a close whose Workspace left and then stopped', async () => {
		const close = closeShown();
		close.leave();

		await close.settle({ failure: { code: 'cleanup-blocked' }, kind: 'failed' });
		expect(close.notice()).toEqual({ message: STOPPED, persistent: true });
	});

	it('keeps one Tab close off the status line unless it still runs a second after it began', async () => {
		const closeTab = () =>
			closeShown({
				tabIds: [fixtureTabId(1)],
				terminalContextId: fixtureContextId(1),
				type: 'tabs-close',
			});
		const quick = closeTab();
		act(() => vi.advanceTimersByTime(20));
		quick.leave();
		act(() => vi.advanceTimersByTime(700));
		expect(quick.notice()).toBeNull();
		await quick.settle({ kind: 'completed' });
		act(() => vi.advanceTimersByTime(10_000));
		expect(quick.notice()).toBeNull();
		cleanup();

		const slow = closeTab();
		const closing = {
			message: FIXTURE_INTL.formatMessage(workbenchMessages.tabCloseClosing, {
				label: slow.tabLabel,
			}),
			persistent: false,
		};
		act(() => vi.advanceTimersByTime(20));
		slow.leave();
		act(() => vi.advanceTimersByTime(979));
		expect(slow.notice()).toBeNull();
		act(() => vi.advanceTimersByTime(1));
		expect(slow.notice()).toEqual(closing);
		await slow.settle({ kind: 'completed' });
		expect(slow.notice()).toBeNull();
		cleanup();

		// A Tab still in the strip, such as one whose stopped close a new Close joined, says nothing yet.
		const held = closeTab();
		act(() => vi.advanceTimersByTime(1_500));
		expect(held.notice()).toBeNull();
		held.leave();
		expect(held.notice()).toEqual(closing);
		await held.settle({ kind: 'completed' });
	});

	it.each(['cleanup-blocked', 'awaiting-removal', 'outcome-unknown', 'status-unavailable'])(
		'says one sentence naming the Tab, until a press, when its close ends at %s',
		async (code) => {
			const close = closeShown({
				tabIds: [fixtureTabId(1)],
				terminalContextId: fixtureContextId(1),
				type: 'tabs-close',
			});
			close.leave();
			await close.settle({ failure: { code }, kind: 'failed' });
			expect(close.notice()).toEqual({
				message: FIXTURE_INTL.formatMessage(workbenchMessages.tabCloseFailed, {
					label: close.tabLabel,
				}),
				persistent: true,
			});
		},
	);

	it('says that a started Agent exited only where its terminal is not in front', () => {
		let tell: ((failure: WorkbenchAgentStartFailure) => void) | undefined;
		const authority = inertWorkbenchAuthority({
			agentStartNotices: {
				subscribe: (listener) => {
					tell = listener;
					return () => undefined;
				},
			},
		});
		const runtime = createSnapshotRuntime(workspacesSnapshot(1, [1, 2]));
		const { result } = renderHook(
			() =>
				useWorkbenchAuthorityNotice(
					authority,
					runtime,
					new WorkbenchFloatingWindows(),
					new WorkbenchHiddenDockedAreas(),
				),
			{ wrapper: I18nWrapper },
		);
		const exitedIn = (sequence: number) =>
			act(() => {
				const presentationId = fixturePresentationId(sequence) as TerminalPresentationId;
				tell?.({ presentationId, providerId: 'codex', reason: 'exited' });
			});
		exitedIn(1);
		expect(result.current.notice).toBeNull();
		exitedIn(2);
		expect(result.current.notice).not.toBeNull();
	});

	it.each(['en-US', 'zh-CN'] as const)(
		'says a refused button-run Action in %s, and keeps a notice a surface already wrote',
		async (locale) => {
			const authority = inertWorkbenchAuthority();
			const runtime = createSnapshotRuntime(workspacesSnapshot(1, [1, 2]));
			const refused = renderHook(
				() =>
					useWorkbenchAuthorityNotice(
						authority,
						runtime,
						new WorkbenchFloatingWindows(),
						new WorkbenchHiddenDockedAreas(),
					),
				{
					wrapper: localeWrapper(locale),
				},
			);
			await act(async () => {
				await refused.result.current.reportActionOutcome('button', () =>
					settledExecution({ code: 'workspace-not-found', kind: 'blocked' }),
				).completion;
			});
			expect(refused.result.current.notice).toEqual({
				message: EXPECTED_NOTICE[locale].notApplied,
				persistent: true,
			});

			const surfaced = renderHook(
				() =>
					useWorkbenchAuthorityNotice(
						authority,
						runtime,
						new WorkbenchFloatingWindows(),
						new WorkbenchHiddenDockedAreas(),
					),
				{
					wrapper: localeWrapper(locale),
				},
			);
			await act(async () => {
				await surfaced.result.current.reportActionOutcome('button', () => {
					surfaced.result.current.reportUpdateUnavailable();
					return settledExecution({ code: 'workspace-not-found', kind: 'blocked' });
				}).completion;
			});
			expect(surfaced.result.current.notice).toEqual({
				message: EXPECTED_NOTICE[locale].update,
				persistent: true,
			});
		},
	);
});
