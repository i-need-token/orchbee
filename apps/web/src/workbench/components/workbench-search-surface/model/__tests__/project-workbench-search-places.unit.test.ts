import { ActionRuntime, defineAction } from '@orchbee/actions';
import { createOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { TerminalPresentationIdSchema } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import type { ProjectWorkspaceState } from '../../../../../project-workspace';
import {
	WORKBENCH_ACTION_IDS,
	workbenchAgentNavigateInput,
	workbenchWorkspaceActivationInput,
} from '../../../../actions/workbench-action-ids';
import type {
	WorkbenchWorkspaceAgentOverviewView,
	WorkbenchWorkspaceAgentRowView,
} from '../../../../types/workbench-agent-overview';
import type { WorkbenchOtherMachinesSnapshot } from '../../../../types/workbench-other-machines';
import type { WorkbenchWorkspaceLocation } from '../../../../types/workbench-workspace-location';
import type { WorkbenchAgentStatusView } from '../../../../utils/formatWorkbenchAgentStatus';
import { projectWorkbenchSearchPlaces } from '../project-workbench-search-places';
import type { WorkbenchSearchPlaceActions } from '../workbench-search-result';

const STATUS = {
	blocked: { shape: 'hex', status: 'Needs attention', tone: 'attention' },
	done: { shape: 'hex', status: 'Done', tone: 'success' },
	failed: { shape: 'hex', status: 'Failed', tone: 'danger' },
	working: { shape: 'hex', status: 'Working', tone: 'working' },
} satisfies Readonly<Record<string, WorkbenchAgentStatusView>>;

function placeActions(): {
	readonly actions: WorkbenchSearchPlaceActions;
	readonly runtime: ActionRuntime;
} {
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('workbench');
	const execution = {
		concurrency: 'parallel' as const,
		concurrencyKey: () => 'test',
		mode: 'foreground' as const,
	};
	const category = { id: 'navigation', title: workbenchMessages.actionCategoryNavigation };
	runtime.register(
		scope,
		defineAction({
			category,
			execution,
			getAvailability: () => ({ kind: 'enabled' }),
			getDiscoveryAvailability: () => ({ kind: 'enabled' }),
			handler: { execute: () => ({ kind: 'completed' }) },
			id: WORKBENCH_ACTION_IDS.navigateAgent,
			input: workbenchAgentNavigateInput,
			title: workbenchMessages.workspaceAgentNavigate,
		}),
	);
	runtime.register(
		scope,
		defineAction({
			category,
			execution,
			getAvailability: () => ({ kind: 'enabled' }),
			getDiscoveryAvailability: () => ({ kind: 'enabled' }),
			handler: { execute: () => ({ kind: 'completed' }) },
			id: WORKBENCH_ACTION_IDS.activateWorkspace,
			input: workbenchWorkspaceActivationInput,
			title: workbenchMessages.workspaceActivate,
		}),
	);
	const discovered = runtime.discover({ scope, source: 'command-surface' });
	const unbound = (actionId: string) => {
		const found = discovered.find((result) => result.descriptor.id === actionId);
		return found?.kind === 'requires-input' ? found.invocation : null;
	};
	return {
		actions: {
			activateWorkspace: unbound(WORKBENCH_ACTION_IDS.activateWorkspace),
			navigateAgent: unbound(WORKBENCH_ACTION_IDS.navigateAgent),
		},
		runtime,
	};
}

function agent(
	id: string,
	status: WorkbenchAgentStatusView,
	overrides: Partial<WorkbenchWorkspaceAgentRowView> = {},
): WorkbenchWorkspaceAgentRowView {
	return {
		accessibleLabel: id,
		agentLabel: 'Claude Code',
		current: false,
		finished: status.tone === 'success',
		kind: 'agent',
		panelId: `panel-${id}`,
		presentationId: TerminalPresentationIdSchema.parse(id),
		primary: true,
		providerId: 'claude',
		status,
		tabId: `tab-${id}`,
		terminalContextId: `context-${id}`,
		titleLabel: '',
		...overrides,
	};
}

/** A Workspace's Agents, each the main terminal of a Panel of its own. */
function overview(
	workspaceId: string,
	rows: readonly WorkbenchWorkspaceAgentRowView[],
): WorkbenchWorkspaceAgentOverviewView {
	return {
		agentLabel: workspaceId,
		collapseLabel: 'Collapse',
		countLabel: String(rows.length),
		currentRowShown: false,
		expandLabel: 'Expand',
		expanded: true,
		foldedStatusLabel: '',
		mainRows: rows.map((row) => ({
			accessibleLabel: row.accessibleLabel,
			current: row.current,
			expanded: true,
			foldLabel: 'Fold',
			main: row,
			mainGlyph: {
				accessibleLabel: row.accessibleLabel,
				current: row.current,
				identity: row.agentLabel,
				kind: 'agent',
				presentationId: row.presentationId,
				shape: row.status.shape,
				status: row.status.status,
				tone: row.status.tone,
			},
			panelId: row.panelId,
			subGlyphs: [],
			subRows: [],
			unfoldLabel: 'Unfold',
		})),
		projectId: null,
		simple: false,
		status: STATUS.working,
		workspaceId,
	};
}

function location(folder: string, branch: string | null): WorkbenchWorkspaceLocation {
	return { folder, git: { branch, divergence: null }, heldName: null };
}

function state(): ProjectWorkspaceState {
	const workspace = (id: string, projectId: string | null) => ({
		directory: null,
		id,
		name: id,
		projectId,
		terminalContextId: `context-${id}`,
	});
	return {
		activeLocation: { kind: 'workspace', workspaceId: 'api' },
		expandedProjectIds: [],
		projects: [{ folders: [], id: 'orchbee', name: 'orchbee' }],
		recentsExpanded: true,
		// Recents' Workspace comes first here, yet lists after the Project's, as the sidebar lists them.
		workspaces: [
			workspace('scratch', null),
			workspace('api', 'orchbee'),
			workspace('web', 'orchbee'),
		],
	};
}

function project(
	snapshot: Partial<Parameters<typeof projectWorkbenchSearchPlaces>[0]['snapshot']> = {},
) {
	const { actions, runtime } = placeActions();
	return projectWorkbenchSearchPlaces({
		actions,
		intl: createOrchbeeIntl('en-US'),
		runtime,
		snapshot: {
			agentOverviews: [],
			locations: new Map(),
			machines: null,
			state: state(),
			unreadPresentationIds: new Set(),
			...snapshot,
		},
	});
}

describe('Workbench search places', () => {
	it('lists Agents and Workspaces in the sidebar’s order, named as the sidebar names them', () => {
		const results = project({
			agentOverviews: [
				overview('scratch', [agent('notes', STATUS.working)]),
				overview('web', [agent('refactor', STATUS.working, { titleLabel: 'Refactor sidebar' })]),
			],
			locations: new Map([
				['api', location('~/code/api', 'main')],
				// A branch named as its Workspace gives way to the folder.
				['web', location('~/code/orchbee-web', 'web')],
			]),
		});

		expect(
			results.map(({ aliases, description, end, id, label }) => ({
				aliases,
				description,
				end: end?.text,
				id,
				label,
			})),
		).toEqual([
			{
				aliases: ['Claude Code'],
				description: 'Claude Code · web',
				end: 'Working',
				id: 'agent:refactor',
				label: 'Refactor sidebar',
			},
			{
				aliases: [],
				description: 'scratch',
				end: 'Working',
				id: 'agent:notes',
				label: 'Claude Code',
			},
			{ aliases: [], description: 'main', end: 'Current', id: 'workspace:api', label: 'api' },
			{
				aliases: [],
				description: 'orchbee-web',
				end: undefined,
				id: 'workspace:web',
				label: 'web',
			},
			{
				aliases: [],
				description: undefined,
				end: undefined,
				id: 'workspace:scratch',
				label: 'scratch',
			},
		]);
		expect(results.every((result) => result.invocation.kind === 'ready')).toBe(true);
	});

	it('says which Agents wait for the person: on a prompt, then failed or done unseen', () => {
		const results = project({
			agentOverviews: [
				overview('api', [
					agent('prompt', STATUS.blocked),
					agent('failed-seen', STATUS.failed),
					agent('failed-unseen', STATUS.failed),
					agent('done-unseen', STATUS.done),
					agent('working', STATUS.working),
				]),
			],
			unreadPresentationIds: new Set(['failed-unseen', 'done-unseen', 'working']),
		});

		expect(
			results.filter((result) => result.kind === 'agents').map(({ id, waiting }) => [id, waiting]),
		).toEqual([
			['agent:prompt', 0],
			['agent:failed-seen', undefined],
			['agent:failed-unseen', 1],
			['agent:done-unseen', 2],
			['agent:working', undefined],
		]);
	});

	it('greys what runs on a machine that is not connected, says so, and still goes there', () => {
		const machines: WorkbenchOtherMachinesSnapshot = {
			marks: {
				agents: {},
				shown: {},
				tabs: {},
				terminals: {},
				workspaces: {
					api: { color: null, name: 'desk' },
					scratch: { color: null, name: 'build-box' },
					web: { color: null, name: 'desk' },
				},
			},
			placement: {
				labels: {
					cpu: 'CPU',
					disk: 'Disk',
					find: 'Find',
					manage: 'Manage',
					memory: 'Memory',
					newTerminals: 'New terminals',
					noMatch: 'No match',
					runsOn: 'Runs on',
					terminals: 'Terminals',
					title: 'Change machine',
					worktree: 'Worktree',
				},
				levels: {
					counts: {},
					tabs: {},
					terminals: {},
					workspaces: { api: 'local', scratch: 'build-box', web: 'local' },
				},
				rows: [
					{
						address: null,
						end: { figures: [], kind: 'figures', long: '' },
						machine: 'local',
						name: 'desk',
					},
					{
						address: 'build-box.lan',
						end: { kind: 'state', word: 'Offline' },
						machine: 'build-box',
						name: 'build-box',
					},
				],
			},
			workspacesOnDeletedMachines: [],
		};
		const results = project({
			agentOverviews: [overview('scratch', [agent('remote', STATUS.blocked)])],
			machines,
		});

		expect(
			results.map(({ description, dimmed, end, id, invocation, waiting }) => ({
				description,
				dimmed,
				end: end?.text,
				id,
				ready: invocation.kind === 'ready',
				waiting,
			})),
		).toEqual([
			{
				description: 'scratch @build-box',
				dimmed: true,
				end: 'Not connected',
				id: 'agent:remote',
				ready: true,
				waiting: undefined,
			},
			{
				description: '@desk',
				dimmed: false,
				end: 'Current',
				id: 'workspace:api',
				ready: true,
				waiting: undefined,
			},
			{
				description: '@desk',
				dimmed: false,
				end: undefined,
				id: 'workspace:web',
				ready: true,
				waiting: undefined,
			},
			{
				description: '@build-box',
				dimmed: true,
				end: 'Not connected',
				id: 'workspace:scratch',
				ready: true,
				waiting: undefined,
			},
		]);
	});
});
