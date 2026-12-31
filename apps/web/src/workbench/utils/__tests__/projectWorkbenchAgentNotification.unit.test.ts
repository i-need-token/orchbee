import { workbenchMessages } from '@orchbee/i18n';
import { TerminalPresentationIdSchema } from '@orchbee/workbench-client-protocol';
import { expect, it } from 'vitest';

import {
	FIXTURE_INTL,
	activeTerminalContext,
	createSnapshotRuntime,
	fixturePresentationId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	snapshotContext,
	snapshotDirectory,
	snapshotLayout,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
	type FixtureTab,
} from '../../../__tests__/server-workbench-snapshot';
import type { WorkbenchProjectWorkspaceRuntime } from '../../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchSessionAgent } from '../../types/workbench-sessions';
import type { WorkbenchWorkspaceLocationSource } from '../../types/workbench-workspace-location';
import { projectWorkbenchAgentNotification } from '../projectWorkbenchAgentNotification';
import { projectWorkbenchSessionAgentNotification } from '../projectWorkbenchSessionAgentNotification';

const TITLE = 'Find why the cart total is off by a cent';

function windowWith(tabs: readonly FixtureTab[]): WorkbenchProjectWorkspaceRuntime {
	return createSnapshotRuntime(oneWorkspaceSnapshot(1, tabs));
}

/** A Tab nobody named, which the terminal its Agent runs in names on screen. */
function unnamedTab(sequence: number, presentation: Record<string, unknown> = {}): FixtureTab {
	return snapshotTab(
		sequence,
		snapshotPanel(
			sequence,
			snapshotPresentation(sequence, { launchProgram: 'claude.exe', ...presentation }),
		),
		{ automaticLabel: true },
	);
}

/** A window whose Workspace holds `areas` side by side, with the last one in a floating window. */
function windowWithAreas(
	...areas: readonly (readonly FixtureTab[])[]
): WorkbenchProjectWorkspaceRuntime {
	const contexts = areas.map((_, index) => index + 1);
	return createSnapshotRuntime(
		workbenchSnapshot(
			1,
			{
				directories: [snapshotDirectory(1)],
				workspaces: [
					snapshotWorkspace(1, {
						layout: snapshotLayout(contexts.slice(0, -1), contexts.length),
					}),
				],
			},
			areas.map((tabs, index) => snapshotContext(index + 1, tabs)),
		),
	);
}

/** What the window says of the Agent in terminal `sequence`. */
function notify(
	runtime: WorkbenchProjectWorkspaceRuntime,
	sequence: number,
	locations?: WorkbenchWorkspaceLocationSource,
) {
	const projected = projectWorkbenchAgentNotification({
		candidate: {
			kind: 'request',
			observation: { agent: 'claude', binding: 'binding', sequence: 1n, state: 'blocked' },
			presentationId: fixturePresentationId(sequence),
		},
		intl: FIXTURE_INTL,
		locations,
		navigateAgent: () => undefined,
		runtime,
		session: null,
	});
	if (projected === null) throw new Error('Expected a notification about the held terminal.');
	return projected.notification;
}

// The title of an Agent's conversation names its Tab on screen, yet never reaches a notification,
// whether the Session sends it or the Agent writes it as its terminal's title.
it('says nothing of the Agent’s conversation', () => {
	const sent = windowWith([unnamedTab(1, { conversationTitle: TITLE })]);
	const written = windowWith([unnamedTab(1)]);
	written.applyTerminalMetadataObservation(
		TerminalPresentationIdSchema.parse(fixturePresentationId(1)),
		{
			currentDirectory: { currentCwd: null, kind: 'reported' },
			naturalTask: TITLE,
			naturalTitle: TITLE,
		},
	);
	for (const runtime of [sent, written]) {
		const tabs = activeTerminalContext(runtime).tabModel.getSnapshot().tabs;
		expect(tabs.map(({ title }) => title)).toEqual([TITLE]);
		expect(JSON.stringify(notify(runtime, 1))).not.toContain(TITLE);
	}
});

it('tells two Agents of one kind in one Workspace apart', () => {
	const unnamed = windowWith([unnamedTab(1), unnamedTab(2)]);
	expect(notify(unnamed, 1).body).not.toBe(notify(unnamed, 2).body);

	const named = windowWith([snapshotTab(1, undefined, { label: 'Fix the cart' }), unnamedTab(2)]);
	expect(notify(named, 1).body).toContain('Fix the cart');

	// Side by side in two Areas and a floating window, each the only Tab of its row.
	const apart = windowWithAreas([unnamedTab(1)], [unnamedTab(2)], [unnamedTab(3)]);
	expect(new Set([1, 2, 3].map((sequence) => notify(apart, sequence).body)).size).toBe(3);

	const alike = windowWithAreas(
		[snapshotTab(1, undefined, { label: 'Cart' })],
		[snapshotTab(2, undefined, { label: 'cart' })],
	);
	expect(notify(alike, 1).body).not.toBe(notify(alike, 2).body.replace('cart', 'Cart'));
	for (const sequence of [1, 2]) expect(notify(alike, sequence).body).toMatch(/cart/iu);

	const panels = windowWith(
		[1, 2].map((sequence) =>
			snapshotTab(
				sequence,
				snapshotPanel(sequence, snapshotPresentation(sequence, { customLabel: 'API' })),
				{ automaticLabel: true },
			),
		),
	);
	expect(notify(panels, 1).body).not.toBe(notify(panels, 2).body);

	const children = [2, 3].map((sequence) =>
		snapshotPresentation(sequence, { customLabel: 'Tests' }),
	);
	const panel = windowWith([
		snapshotTab(1, snapshotPanel(1, undefined, children), { automaticLabel: true }),
	]);
	expect(notify(panel, 2).body).not.toBe(notify(panel, 3).body);
});

it('names the branch only while what the window knows of it is current', () => {
	let current = true;
	const locations: WorkbenchWorkspaceLocationSource = {
		getSnapshot: () =>
			new Map([
				[
					fixtureWorkspaceId(1),
					{
						folder: '~/storefront',
						git: { branch: 'fix-cart-total', changes: null, divergence: null },
						heldName: null,
					},
				],
			]),
		isCurrent: () => current,
		subscribe: () => () => undefined,
	};
	const runtime = windowWith([unnamedTab(1)]);
	expect(notify(runtime, 1, locations).body).toContain('fix-cart-total');
	current = false;
	expect(notify(runtime, 1, locations).body).not.toContain('fix-cart-total');
});

// A Session in the background lists its Agents without a branch, a folder or any count.
it('tells two Agents of one kind in another Session apart by where the list has them', () => {
	const agent = (place: Partial<WorkbenchSessionAgent>): WorkbenchSessionAgent => ({
		agent: 'claude',
		child: null,
		completion: 'none',
		generation: '1'.repeat(32),
		hostEpoch: '2'.repeat(32),
		hostTerminalId: '3'.repeat(32),
		label: 'bash',
		panel: 1,
		presentationId: 'presentation',
		sequence: '1',
		state: 'blocked',
		tab: '1',
		workspace: 'storefront',
		...place,
	});
	const bodiesOf = (agents: readonly WorkbenchSessionAgent[]) =>
		agents.map(
			(listed) =>
				projectWorkbenchSessionAgentNotification({
					candidate: {
						agent: listed,
						kind: 'request',
						session: {
							agents,
							interrupted: false,
							label: null,
							machines: null,
							name: 'work',
							state: 'running',
							terminals: 2,
						},
					},
					intl: FIXTURE_INTL,
					session: 'Work',
					switchTo: () => undefined,
				}).notification.body,
		);
	for (const place of [{ tab: '2' }, { panel: 2 }, { child: 1 }]) {
		expect(new Set(bodiesOf([agent({}), agent(place)])).size).toBe(2);
	}

	// A Server that counts the Tabs of each Area from 1 gives two Panels one place, which makes them no
	// two terminals of one Panel.
	const mainTerminal = FIXTURE_INTL.formatMessage(
		workbenchMessages.workspaceAgentLocationPrimaryTerminal,
	);
	expect(bodiesOf([agent({}), agent({})]).join()).not.toContain(mainTerminal);
});
