import { ActionRuntime, createTypedActionRuntime, type ActionResult } from '@orchbee/actions';
import { describe, expect, it } from 'vitest';

import { inertWorkbenchAuthority } from '../../../__tests__/inertWorkbenchAuthority';
import {
	createSnapshotRuntime,
	fixtureId,
	fixturePanelId,
	fixturePresentationId,
	fixtureWorkspaceId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
	type FixtureRecord,
} from '../../../__tests__/server-workbench-snapshot';
import { nameWorkbenchTerminals } from '../../model/nameWorkbenchTerminals';
import type { WorkbenchBusyTerminals } from '../../types/workbench-authority';
import type {
	WorkbenchMachineMoveLeft,
	WorkbenchMachineMoveQuestion,
} from '../../types/workbench-machine-move';
import type { WorkbenchMachinePlacementRow } from '../../types/workbench-other-machines';
import { registerWorkbenchMachineActions } from '../registerWorkbenchMachineActions';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../workbench-action-ids';

const HERE = 'local';
const BOX = fixtureId(0xb0);
const THIRD = fixtureId(0xb1);
const PAGE = fixtureId(0xc0);
const WORKSPACE = fixtureWorkspaceId(1);

/** A Tab whose one terminal the person finds as `Tab {sequence}`. */
const terminalTab = (sequence: number, overrides: FixtureRecord = {}) =>
	snapshotTab(sequence, snapshotPanel(sequence, snapshotPresentation(sequence, overrides)));

const pageTab = (sequence: number) =>
	snapshotTab(sequence, {
		content: {
			contentId: PAGE,
			kind: 'web',
			machine: HERE,
			profile: { kind: 'default' },
			title: 'Docs',
			url: 'http://localhost:3000/',
		},
		kind: 'panel',
		panelId: fixturePanelId(sequence),
	});

const machineRow = (machine: string): WorkbenchMachinePlacementRow => ({
	address: null,
	end: { figures: [], kind: 'figures', long: '' },
	machine,
	name: machine === HERE ? 'This computer' : 'Box',
});

/** What the Session answers to a terminal's own change; it goes along by default. */
type Refusals = Readonly<Record<number, ActionResult<void>>>;

function createHarness({
	along = true,
	busy,
	elsewhere = [],
	refusals = {},
	tabs,
}: {
	/** The person's answer; null cancels. */
	readonly along?: boolean | null;
	/** What the Session tells; null for no answer. */
	readonly busy: WorkbenchBusyTerminals | null;
	/** The terminals the person had put on a third machine. */
	readonly elsewhere?: readonly number[];
	readonly refusals?: Refusals;
	readonly tabs: readonly FixtureRecord[];
}) {
	const projectWorkspaceRuntime = createSnapshotRuntime(oneWorkspaceSnapshot(1, tabs));
	const asked: { readonly question: WorkbenchMachineMoveQuestion; readonly sent: number }[] = [];
	const left: WorkbenchMachineMoveLeft[] = [];
	/** What reached the Session, in order: the Workspace, terminals by their Presentation, and pages. */
	const sent: string[] = [];
	const terminals: Record<string, string> = {};
	const named = () => nameWorkbenchTerminals(projectWorkspaceRuntime, new Map());
	for (const { destination } of named()) terminals[destination.presentationId] = HERE;
	for (const sequence of elsewhere) terminals[fixturePresentationId(sequence)] = THIRD;
	const placement = {
		labels: {
			cpu: '',
			disk: '',
			find: '',
			manage: '',
			memory: '',
			newTerminals: '',
			noMatch: '',
			runsOn: '',
			terminals: '',
			title: '',
			worktree: '',
		},
		levels: { counts: {}, pages: {}, tabs: {}, terminals, workspaces: { [WORKSPACE]: HERE } },
		rows: [HERE, BOX, THIRD].map(machineRow),
	};
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	registerWorkbenchMachineActions({
		authority: inertWorkbenchAuthority({
			busyTerminals: () => Promise.resolve(busy),
			change: (_context, change) => {
				if (change.type !== 'machine-set' || change.level.kind !== 'workspace') {
					throw new Error('Only the Workspace changes where a refusal says so itself.');
				}
				sent.push(change.level.workspaceId);
				return Promise.resolve({ kind: 'completed' });
			},
			webContents: {
				createProfile: () => Promise.reject(new Error('unexpected')),
				deleteProfile: () => Promise.reject(new Error('unexpected')),
				open: () => Promise.reject(new Error('unexpected')),
				opensFiles: false,
				profiles: { getSnapshot: () => [], subscribe: () => () => undefined },
				setMachine: (_context, { contentId }) => {
					sent.push(contentId);
					return Promise.resolve({ kind: 'completed' });
				},
				setProfile: () => Promise.reject(new Error('unexpected')),
				watchPagesConfirmingLeave: () => () => undefined,
			},
		}),
		machineMove: {
			ask: (question) => {
				asked.push({ question, sent: sent.length });
				return Promise.resolve(along);
			},
			change: async (_context, change) => {
				if (
					change.type !== 'machine-set' ||
					change.level.kind !== 'terminal' ||
					change.level.presentationId === undefined ||
					!change.whenIdle
				) {
					throw new Error('A terminal goes along only by itself, and only while it is idle.');
				}
				const { presentationId } = change.level;
				sent.push(presentationId);
				const refusal = Object.entries(refusals).find(
					([sequence]) => fixturePresentationId(Number(sequence)) === presentationId,
				)?.[1];
				if (refusal !== undefined) return refusal;
				// A terminal that started again is another one, in its place.
				delete terminals[presentationId];
				return { kind: 'completed' };
			},
			nameTerminals: named,
			track: async (_input, move) => {
				left.push(await move());
			},
		},
		otherMachines: {
			getSnapshot: () => ({ marks: null, placement, workspacesOnDeletedMachines: [] }),
		},
		projectWorkspaceRuntime,
		scope,
		typedRuntime: createTypedActionRuntime<WorkbenchActionCatalog>(runtime),
	});
	return {
		asked,
		change: () =>
			runtime.execute(
				WORKBENCH_ACTION_IDS.setWorkspaceMachine,
				{ machine: BOX, workspaceId: WORKSPACE },
				{ scope, source: 'context-menu' },
			).completion,
		left,
		sent,
	};
}

const DISCONNECTED: ActionResult<void> = {
	failure: { code: 'machine-disconnected' },
	kind: 'failed',
};
const RUNS_SOMETHING: ActionResult<void> = { code: 'confirmation-required', kind: 'blocked' };
const NONE_BUSY: WorkbenchBusyTerminals = new Map();

describe("a Workspace's change of machine", () => {
	it('changes nothing when the person cancels the question', async () => {
		const { asked, change, sent } = createHarness({
			along: null,
			busy: NONE_BUSY,
			tabs: [terminalTab(1), pageTab(2)],
		});

		await expect(change()).resolves.toEqual({ kind: 'cancelled' });

		expect(asked).toHaveLength(1);
		expect(sent).toEqual([]);
	});

	it('leaves what is open where it is when the person wants only the Workspace to change', async () => {
		const { change, sent } = createHarness({
			along: false,
			busy: NONE_BUSY,
			tabs: [terminalTab(1), pageTab(2)],
		});

		await expect(change()).resolves.toEqual({ kind: 'completed' });

		expect(sent).toEqual([WORKSPACE]);
	});

	it('asks nothing while nothing on the machine it leaves can go along', async () => {
		const { asked, change, sent } = createHarness({
			busy: new Map([[fixturePresentationId(1), 'running']]),
			elsewhere: [2],
			tabs: [terminalTab(1), terminalTab(2)],
		});

		await expect(change()).resolves.toEqual({ kind: 'completed' });

		expect(asked).toEqual([]);
		expect(sent).toEqual([WORKSPACE]);
	});

	it('takes along only the idle terminals and the pages of the machine it leaves', async () => {
		const { asked, change, left, sent } = createHarness({
			busy: new Map([
				[fixturePresentationId(2), 'running'],
				[fixturePresentationId(3), 'unknown'],
			]),
			elsewhere: [4],
			tabs: [
				terminalTab(1),
				terminalTab(2),
				terminalTab(3),
				terminalTab(4),
				// An Agent's conversation waits in it for its folder, which another machine would drop.
				terminalTab(5, {
					binding: null,
					launchFailure: {
						agentResume: true,
						directory: 'C:\\work\\gone',
						executable: null,
						reason: 'directory-unavailable',
					},
				}),
				pageTab(6),
			],
		});

		await expect(change()).resolves.toEqual({ kind: 'completed' });

		expect(asked).toEqual([
			{
				question: {
					machineName: 'Box',
					pages: ['Docs'],
					terminals: { idle: ['Tab 1'], running: ['Tab 2'], unknown: ['Tab 3'] },
					workspace: 'Workspace 1',
				},
				sent: 0,
			},
		]);
		expect(sent[0]).toBe(WORKSPACE);
		expect(new Set(sent.slice(1))).toEqual(new Set([fixturePresentationId(1), PAGE]));
		expect(left).toEqual([{ failed: [], reason: 'other', running: [] }]);
	});

	it('names what stayed although it was to go along, and stops trying a machine that is away', async () => {
		const { change, left, sent } = createHarness({
			busy: NONE_BUSY,
			refusals: { 1: RUNS_SOMETHING, 2: DISCONNECTED, 3: DISCONNECTED },
			tabs: [1, 2, 3, 4].map((sequence) => terminalTab(sequence)),
		});

		await expect(change()).resolves.toEqual({ kind: 'completed' });

		expect(sent).not.toContain(fixturePresentationId(4));
		expect(left).toEqual([
			{ failed: ['Tab 2', 'Tab 3', 'Tab 4'], reason: 'disconnected', running: ['Tab 1'] },
		]);
	});

	it('asks each terminal in its turn where nobody told which are idle, and names none that stays', async () => {
		const { asked, change, left, sent } = createHarness({
			busy: null,
			refusals: { 1: RUNS_SOMETHING },
			tabs: [terminalTab(1), terminalTab(2)],
		});

		await expect(change()).resolves.toEqual({ kind: 'completed' });

		expect(asked[0]?.question.terminals).toEqual({ idle: null, running: [], unknown: [] });
		expect(sent).toEqual([WORKSPACE, fixturePresentationId(1), fixturePresentationId(2)]);
		expect(left).toEqual([{ failed: [], reason: 'other', running: [] }]);
	});
});
