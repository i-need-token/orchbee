import { terminalPresentationId } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import {
	FIXTURE_INTL,
	activeTerminalContext,
	createSnapshotRuntime,
	fixturePresentationId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
	type FixtureRecord,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchProjectWorkspaceRuntime } from '../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchWorkspaceLocationSource } from '../../types/workbench-workspace-location';
import { projectWorkbenchAgentNotification } from '../projectWorkbenchAgentNotification';

const TITLE = 'Find why the cart total is off by a cent';

/** A window with one Tab for each terminal, named after that terminal unless a person named it. */
function windowWith(...terminals: readonly FixtureRecord[]): WorkbenchProjectWorkspaceRuntime {
	return createSnapshotRuntime(
		oneWorkspaceSnapshot(
			1,
			terminals.map(({ tabName, ...presentation }, index) =>
				snapshotTab(
					index + 1,
					snapshotPanel(index + 1, snapshotPresentation(index + 1, presentation)),
					typeof tabName === 'string' ? { label: tabName } : { automaticLabel: true },
				),
			),
		),
	);
}

/** What the window says of the Claude Code in its terminal `sequence`. */
function notify(
	runtime: WorkbenchProjectWorkspaceRuntime,
	sequence = 1,
	locations?: WorkbenchWorkspaceLocationSource,
	elsewhere?: string,
) {
	const projected = projectWorkbenchAgentNotification({
		candidate: {
			kind: 'request',
			observation: { agent: 'claude', binding: 'binding', sequence: 1n, state: 'blocked' },
			presentationId: fixturePresentationId(sequence),
		},
		intl: FIXTURE_INTL,
		locations,
		machineOf: (id) => (id === elsewhere ? 'build-box' : 'local'),
		navigateAgent: () => undefined,
		runtime,
		session: null,
	});
	if (projected === null) throw new Error('Expected a notification about the held terminal.');
	return projected.notification;
}

function report(
	runtime: WorkbenchProjectWorkspaceRuntime,
	sequence: number,
	observed: { readonly currentCwd?: string; readonly title?: string },
): void {
	runtime.applyTerminalMetadataObservation(
		terminalPresentationId(fixturePresentationId(sequence)),
		{
			currentDirectory:
				observed.currentCwd === undefined
					? { kind: 'ignored' }
					: { currentCwd: observed.currentCwd, kind: 'reported' },
			naturalTitle: observed.title ?? null,
		},
	);
}

describe('projectWorkbenchAgentNotification', () => {
	// What an Agent calls its conversation names its Tab on screen, yet never reaches a notification.
	it('carries no title of the Agent’s conversation, read from its record or set on its terminal', () => {
		const recorded = windowWith({ conversationTitle: TITLE });
		const written = windowWith({});
		report(written, 1, { title: TITLE });

		for (const runtime of [recorded, written]) {
			const [tab] = activeTerminalContext(runtime).tabModel.getSnapshot().tabs;
			expect(tab?.title).toBe(TITLE);
			expect(JSON.stringify(notify(runtime))).not.toContain(TITLE);
		}
	});

	it('tells two Agents of one kind in one Workspace apart', () => {
		const unnamed = windowWith({}, {});
		expect(notify(unnamed, 1).body).not.toBe(notify(unnamed, 2).body);

		const named = windowWith({}, { tabName: 'Checkout' });
		expect(notify(named, 2).body).toContain('Checkout');
	});

	it('names the Workspace’s branch only for an Agent in the folder that is on it', () => {
		const locations: WorkbenchWorkspaceLocationSource = {
			getSnapshot: () =>
				new Map([
					[
						fixtureWorkspaceId(1),
						{
							folder: '/code/storefront',
							git: { branch: 'fix-cart-total', changes: null, divergence: null },
							heldName: null,
						},
					],
				]),
			isObserved: () => true,
			subscribe: () => () => undefined,
		};
		const runtime = windowWith({}, {}, {}, {});
		report(runtime, 2, { currentCwd: '/code/storefront' });
		report(runtime, 3, { currentCwd: '/code/worktrees/new-search' });

		const bodies = [1, 2, 3, 4].map((sequence) => notify(runtime, sequence, locations).body);
		expect(bodies.map((body) => body.includes('fix-cart-total'))).toEqual([
			true,
			true,
			false,
			false,
		]);
		expect(bodies[2]).toContain('new-search');
		const moved = notify(runtime, 1, locations, fixturePresentationId(1));
		expect(moved.body).not.toContain('fix-cart-total');
	});
});
