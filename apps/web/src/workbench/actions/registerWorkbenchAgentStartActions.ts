import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionInvocation,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { agentStartMessages, workbenchMessages } from '@orchbee/i18n';
import {
	workbenchAgentTakesConversation,
	workbenchAgentTakesMessage,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import { findWorkbenchWorkspace } from '../../project-workspace';
import { findWorkbenchTabArea } from '../model/findWorkbenchTabArea';
import type {
	WorkbenchProjectWorkspaceRuntime,
	WorkbenchTerminalContext,
} from '../model/WorkbenchProjectWorkspaceRuntime';
import {
	WORKBENCH_AGENT_START_PLACES,
	type WorkbenchAgentCatalogSource,
	type WorkbenchAgentStartConversation,
	type WorkbenchAgentStartMachine,
	type WorkbenchAgentStartPlace,
} from '../types/workbench-agent-start';
import type {
	WorkbenchAuthority,
	WorkbenchAuthorityTabCreation,
} from '../types/workbench-authority';
import type { WorkbenchTerminalHandover } from '../types/workbench-focus-routing';
import type { WorkbenchNavigationPort } from '../types/workbench-host-actions';
import { agentCatalogOn } from '../utils/agent-catalogs';
import { besideTab, createSharedTab } from './workbench-shared-tab-creation';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	workbenchAgentStartInput,
} from './workbench-action-ids';

interface RegisterWorkbenchAgentStartActionsOptions {
	/** This computer's, which says whether the Session starts Agents at all. */
	readonly agentCatalog: WorkbenchAgentCatalogSource;
	readonly authority: WorkbenchAuthority;
	/** Whether a new Panel on this device shows an Agent's conversation rather than its terminal. */
	readonly showsConversations: () => boolean;
	readonly beginTerminalHandover: () => WorkbenchTerminalHandover;
	readonly machineOf: WorkbenchAgentStartMachine;
	readonly navigation?: WorkbenchNavigationPort | undefined;
	/** Opens the dialog offering the places a start can use now. */
	readonly openAgentStart: (places: readonly WorkbenchAgentStartPlace[]) => void;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const HIDDEN = { kind: 'hidden' } as const;
/** The Session tells only this computer's Agents, which another machine may not have. */
const OTHER_MACHINE = {
	kind: 'disabled',
	reason: agentStartMessages.unavailableOtherMachine,
} as const satisfies ActionAvailability;

/** The existing Action each place delegates to, which owns its availability and focus. */
const SPLIT_ACTIONS = {
	'split-down': WORKBENCH_ACTION_IDS.splitActivePanelBelow,
	'split-right': WORKBENCH_ACTION_IDS.splitActivePanelRight,
} as const;

function withoutValue<Value>(result: ActionResult<Value>): ActionResult<void> {
	return result.kind === 'completed' || result.kind === 'unchanged'
		? { kind: result.kind }
		: result;
}

/**
 * Start Agent and its start, the TUI's `orchbee.native.agent.start`. The dialog opens only while the
 * Server says this Session can start an Agent. A start names an Agent and a place: New Tab and the
 * splits create a terminal whose first command the Server delivers, and New Worktree… runs New
 * Worktree from the focused Panel: its form opens with a branch proposed for the Agent, and once it is
 * submitted the Server starts the Agent in the Workspace the Worktree opens; cancelling it starts
 * nothing. Each place keeps the availability and focus handover of the command it delegates to. Where
 * the Session tells only this computer's Agents, one that opens on another machine is unavailable, so
 * the dialog leaves it out, and while every place that could serve opens there, Start Agent is
 * unavailable and says why. On a
 * device that shows conversations, a New Tab start of an Agent that takes a first message opens its
 * conversation's page first where the Session holds drafts, and the Agent starts with that message.
 * A start that names an earlier conversation opens a Tab whose draft names it too, on any device and
 * only where the Session holds drafts: its Panel starts the Agent in that conversation as it shows.
 */
export function registerWorkbenchAgentStartActions({
	agentCatalog,
	authority,
	showsConversations,
	beginTerminalHandover,
	machineOf,
	navigation,
	openAgentStart,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchAgentStartActionsOptions): readonly ActionDisposable[] {
	const category = { id: 'terminal', title: workbenchMessages.actionCategoryTerminal };
	const startable = (): boolean => agentCatalog.getSnapshot()?.startable === true;
	const servingAvailability = (
		place: WorkbenchAgentStartPlace,
		invocation: ActionInvocation,
	): ActionAvailability => {
		switch (place) {
			case 'new-tab':
				return projectWorkspaceRuntime.getActiveTerminalContext() === null
					? { kind: 'disabled' }
					: { kind: 'enabled' };
			case 'split-down':
			case 'split-right':
				return (
					typedRuntime.resolveAction(SPLIT_ACTIONS[place], undefined, invocation)?.availability ??
					HIDDEN
				);
			case 'new-worktree':
				return authority.worktrees === undefined
					? HIDDEN
					: (typedRuntime.resolveAction(
							WORKBENCH_ACTION_IDS.createFocusedPanelWorktree,
							undefined,
							invocation,
						)?.availability ?? HIDDEN);
		}
	};
	const placeAvailability = (
		place: WorkbenchAgentStartPlace,
		invocation: ActionInvocation,
	): ActionAvailability => {
		const availability = servingAvailability(place, invocation);
		return availability.kind === 'enabled' &&
			agentCatalogOn(authority, machineOf(place)) === undefined
			? OTHER_MACHINE
			: availability;
	};

	const newTab = (
		providerId: WorkbenchAgentStartProvider,
	): Omit<WorkbenchAuthorityTabCreation, 'terminalContextId'> => ({
		...(authority.agentDrafts !== undefined &&
		showsConversations() &&
		workbenchAgentTakesMessage(providerId)
			? { agentDraft: true }
			: {}),
		agentStart: providerId,
		placement: null,
	});
	const conversationTab = (
		providerId: WorkbenchAgentStartProvider,
		{ besideTabId, folder, id }: WorkbenchAgentStartConversation,
		area: WorkbenchTerminalContext | null,
	): Omit<WorkbenchAuthorityTabCreation, 'terminalContextId'> => ({
		agentChoices: { conversationId: id, mode: null, model: null },
		agentDraft: true,
		agentStart: providerId,
		...(folder === null ? {} : { cwd: folder }),
		placement: area === null ? null : besideTab(area, besideTabId),
	});

	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'agent-start-open',
					mode: 'foreground',
				},
				getAvailability: (context) => {
					if (!startable()) return HIDDEN;
					const places = WORKBENCH_AGENT_START_PLACES.map((place) =>
						placeAvailability(place, context),
					);
					return places.every((place) => place.kind !== 'enabled') && places.includes(OTHER_MACHINE)
						? OTHER_MACHINE
						: { kind: 'enabled' };
				},
				handler: {
					execute: (context) => {
						context.markCommitted();
						const invocation = { scope, source: context.source };
						openAgentStart(
							WORKBENCH_AGENT_START_PLACES.filter(
								(place) => placeAvailability(place, invocation).kind === 'enabled',
							),
						);
						return { kind: 'completed' };
					},
				},
				id: WORKBENCH_ACTION_IDS.openAgentStart,
				input: noActionInput,
				title: agentStartMessages.title,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: ({ conversation, place, providerId, workspaceId }) =>
						`${workspaceId ?? place}:${providerId}:${conversation?.id ?? ''}`,
					mode: 'foreground',
				},
				getAvailability: (context, input) => {
					if (!startable()) return HIDDEN;
					if (
						input.conversation !== undefined &&
						(authority.agentDrafts === undefined ||
							!workbenchAgentTakesConversation(input.providerId))
					) {
						return HIDDEN;
					}
					if (input.workspaceId === undefined) return placeAvailability(input.place, context);
					const workspace = findWorkbenchWorkspace(
						projectWorkspaceRuntime.getSnapshot(),
						input.workspaceId,
					);
					if (workspace === undefined) return { kind: 'disabled' };
					const catalog = agentCatalogOn(authority, machineOf('new-tab', input.workspaceId));
					if (catalog === undefined) return OTHER_MACHINE;
					const found = catalog
						.getSnapshot()
						?.agents.some(
							(agent) => agent.providerId === input.providerId && agent.state === 'found',
						);
					return found === true ? { kind: 'enabled' } : { kind: 'disabled' };
				},
				handler: {
					execute: async (
						context,
						{ conversation, place, providerId, terminalContextId, workspaceId },
					) => {
						const invocation = { scope, source: context.source };
						switch (place) {
							case 'new-tab': {
								const area =
									conversation === undefined
										? null
										: findWorkbenchTabArea(projectWorkspaceRuntime, conversation.besideTabId);
								return await createSharedTab(
									context,
									conversation === undefined
										? newTab(providerId)
										: conversationTab(providerId, conversation, area),
									{
										authority,
										beginTerminalHandover,
										navigation,
										runtime: projectWorkspaceRuntime,
										terminalContextId: area?.terminalContextId ?? terminalContextId,
										workspaceId,
									},
								);
							}
							case 'split-down':
							case 'split-right':
								return await typedRuntime.execute(
									SPLIT_ACTIONS[place],
									{ agentStart: providerId },
									invocation,
								).completion;
							case 'new-worktree':
								return withoutValue(
									await typedRuntime.execute(
										WORKBENCH_ACTION_IDS.createFocusedPanelWorktree,
										{ agentStart: providerId },
										invocation,
									).completion,
								);
						}
					},
				},
				id: WORKBENCH_ACTION_IDS.startAgent,
				input: workbenchAgentStartInput,
				title: agentStartMessages.title,
			}),
		),
	];
}
