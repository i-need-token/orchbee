// @vitest-environment jsdom

import { OrchbeeI18nProvider } from '@orchbee/i18n';
import { act, render, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import {
	createSnapshotRuntime,
	fixturePresentationId,
	fixtureTabId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchAgentSnapshot } from '../../types/workbench-agent-observation';
import type { WorkbenchProjectWorkspaceRuntime } from '../../model/WorkbenchProjectWorkspaceRuntime';
import { WorkbenchAgentPanelViews } from '../../model/WorkbenchAgentPanelViews';
import { WorkbenchFloatingWindows } from '../../model/WorkbenchFloatingWindows';
import { WorkbenchHiddenDockedAreas } from '../../model/WorkbenchHiddenDockedAreas';
import { useWorkbenchAgentPresentation } from '../useWorkbenchAgentPresentation';

/** An Agent source whose snapshot `observe` replaces, telling the hook each time. */
function agentSource(snapshot: WorkbenchAgentSnapshot) {
	let current = snapshot;
	const listeners = new Set<() => void>();
	return {
		getSnapshot: () => current,
		observe: (next: WorkbenchAgentSnapshot) => {
			current = next;
			for (const listener of listeners) listener();
		},
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}

/** The Agent product marks a Tab's identity icon draws. */
function iconAgents(icon: ReactNode): (string | null)[] {
	const drawn = render(createElement('div', null, icon));
	return [...drawn.container.querySelectorAll('[data-agent-provider-icon]')].map((mark) =>
		mark.getAttribute('data-agent-provider-icon'),
	);
}

describe('useWorkbenchAgentPresentation', () => {
	it('shows a Tab’s Agent and state only while the Server observes one in it', () => {
		const presentationId = fixturePresentationId(1);
		const tabId = fixtureTabId(1);
		const projectWorkspaceRuntime = createSnapshotRuntime(
			oneWorkspaceSnapshot(1, [snapshotTab(1)]),
		);
		let snapshot: WorkbenchAgentSnapshot = {
			complete: true,
			presentations: new Map([
				[presentationId, { agent: 'claude', binding: 'terminal', sequence: 1n, state: 'working' }],
			]),
		};
		const listeners = new Set<() => void>();
		const source = {
			getSnapshot: () => snapshot,
			subscribe: (listener: () => void) => {
				listeners.add(listener);
				return () => {
					listeners.delete(listener);
				};
			},
		};

		const rendered = renderHook(
			() =>
				useWorkbenchAgentPresentation({
					floatingWindows: new WorkbenchFloatingWindows(),
					hiddenDockedAreas: new WorkbenchHiddenDockedAreas(),
					machineOf: () => 'local',
					navigateAgent: () => undefined,
					notificationObserver: undefined,
					notificationSession: () => null,
					panelViews: new WorkbenchAgentPanelViews(undefined, null),
					projectWorkspaceRuntime,
					root: { current: null },
					source,
				}),
			{
				wrapper: ({ children }: { readonly children: ReactNode }) =>
					createElement(OrchbeeI18nProvider, { locale: 'en-US' }, children),
			},
		);

		expect(rendered.result.current.tabStatusAdornments.get(tabId)).toMatchObject({
			accessibleLabel: 'Claude Code: Working',
			kind: 'active',
		});
		const activeIcon = render(
			createElement('div', null, rendered.result.current.tabIdentityIcons.get(tabId)),
		);
		expect(activeIcon.container.querySelector('[data-agent-provider-icon="claude"]')).toBeTruthy();
		const activeMark = render(
			createElement('div', null, rendered.result.current.tabStatusAdornments.get(tabId)?.mark),
		);
		const glyph = activeMark.container.querySelector('[data-agent-state-glyph]');
		expect(glyph?.getAttribute('data-tone')).toBe('working');

		// The Agent exited, so the Server reports none in the terminal.
		act(() => {
			snapshot = { complete: true, presentations: new Map() };
			for (const listener of listeners) listener();
		});

		expect(rendered.result.current.tabStatusAdornments.has(tabId)).toBe(false);
		expect(rendered.result.current.tabIdentityIcons.has(tabId)).toBe(false);
	});

	it('shows the Agent a new conversation starts, without a state, until the Server observes it', () => {
		const tabId = fixtureTabId(1);
		const source = agentSource({ complete: true, presentations: new Map() });
		const present = (
			projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime,
			starting: boolean,
		) =>
			renderHook(
				() =>
					useWorkbenchAgentPresentation({
						floatingWindows: new WorkbenchFloatingWindows(),
						hiddenDockedAreas: new WorkbenchHiddenDockedAreas(),
						machineOf: () => 'local',
						navigateAgent: () => undefined,
						notificationObserver: undefined,
						notificationSession: () => null,
						panelViews: new WorkbenchAgentPanelViews(undefined, null),
						projectWorkspaceRuntime,
						root: { current: null },
						source,
						starts: {
							agentOf: () => (starting ? { provider: 'antigravity', state: 'working' } : undefined),
							getSnapshot: () => 0,
							subscribe: () => () => undefined,
						},
					}),
				{
					wrapper: ({ children }: { readonly children: ReactNode }) =>
						createElement(OrchbeeI18nProvider, { locale: 'en-US' }, children),
				},
			);

		const draft = { choices: null, directory: null, machine: 'local', providerId: 'antigravity' };
		const drafted = present(
			createSnapshotRuntime(
				oneWorkspaceSnapshot(1, [
					snapshotTab(
						1,
						snapshotPanel(1, snapshotPresentation(1, { agentDraft: draft, binding: null })),
					),
				]),
			),
			false,
		);
		expect(iconAgents(drafted.result.current.tabIdentityIcons.get(tabId))).toEqual(['antigravity']);
		expect(drafted.result.current.tabStatusAdornments.has(tabId)).toBe(false);

		// The draft started, so the Presentation holds none, and its Agent runs.
		const started = present(createSnapshotRuntime(oneWorkspaceSnapshot(1, [snapshotTab(1)])), true);
		expect(iconAgents(started.result.current.tabIdentityIcons.get(tabId))).toEqual(['antigravity']);
		expect(started.result.current.tabStatusAdornments.has(tabId)).toBe(false);

		act(() => {
			source.observe({
				complete: true,
				presentations: new Map([
					[
						fixturePresentationId(1),
						{ agent: 'agy', binding: 'terminal', sequence: 1n, state: 'working' },
					],
				]),
			});
		});
		expect(started.result.current.tabStatusAdornments.get(tabId)).toMatchObject({ kind: 'active' });
	});
});
