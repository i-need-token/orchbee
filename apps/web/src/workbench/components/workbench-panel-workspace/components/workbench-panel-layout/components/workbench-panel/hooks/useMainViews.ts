import * as React from 'react';

import type { WorkbenchConversationAgent } from '../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';
import type { WorkbenchTerminalPresentationReadiness } from '../../../../../../../types/workbench-terminal-surface';
import { subscribeToNothing } from '../../../../../../../utils/subscribeToNothing';
import { terminalPresentationEnded } from '../../../../../../../utils/workbench-unreported-agent';
import type { TerminalPresentation } from '../../../../../model/panel-workspace-state';
import { useMainViewChange, type LeavingMainView, type MainView } from './useMainViewChange';

/** What stands in the place of a terminal, a Panel's main one or a child of it. */
export interface MainViews {
	/** The Agent whose conversation can stand there; undefined for none. */
	readonly agent: WorkbenchConversationAgent | undefined;
	/** The view that leaves and still lies over the one that comes; null for none. */
	readonly leaves: LeavingMainView | null;
	/** Hears that the view that comes shows something, which it may tell again. */
	readonly reportShown: () => void;
	/** Hears how far the terminal is that comes, or stands beneath the conversation. */
	readonly reportTerminal: (readiness: WorkbenchTerminalPresentationReadiness) => void;
	/** The view in sight, whose color what frames it takes; undefined without a terminal. */
	readonly surface: 'conversation' | 'terminal' | undefined;
	/** Whether the terminal of an Agent that the person has exit stands ready beneath the conversation. */
	readonly terminalReadied: boolean;
	/** The view that stands there; null without a terminal. */
	readonly view: MainView | null;
}

/** The version of what the terminals running Agents show, where nothing can show a conversation. */
const noViews = (): number => 0;

/** Whether a terminal stands ready beneath a conversation, where nothing can show one. */
const noneReadied = (): boolean => false;

/**
 * Which view stands in a terminal's place, and the Agent there. An Agent that starts from its
 * conversation's page is that conversation's from the start, before the Session reports it, until its
 * terminal ends; that page shows until the Agent runs, unless the person switched to the terminal.
 */
function readMainView(
	conversations: WorkbenchPanelAgentConversations | undefined,
	terminal: TerminalPresentation | null,
): Pick<MainViews, 'agent' | 'view'> {
	if (terminal === null) return { agent: undefined, view: null };
	if (conversations === undefined) return { agent: undefined, view: 'terminal' };
	const { agentDraft, lifecycle, presentationId } = terminal;
	const { views } = conversations;
	const starts = conversations.starts?.starts;
	const unreported = terminalPresentationEnded(lifecycle)
		? undefined
		: (starts?.agentOf(presentationId) ?? views.leftOf(presentationId));
	const agent = conversations.agents.get(presentationId) ?? unreported;
	const startShown =
		starts !== undefined &&
		(agentDraft !== undefined ||
			(starts.shows(presentationId) && views.of(presentationId) === 'conversation'));
	if (startShown) return { agent, view: 'start' };
	return { agent, view: agent === undefined ? 'terminal' : views.of(presentationId) };
}

/**
 * Follows what stands in the place of `terminal`, a Panel's main one or a child of it: the page of a
 * new conversation before its Agent runs, the conversation of the Agent there, or the terminal, which
 * shows again once the Agent leaves, unless that exited by itself and the conversation that showed
 * outlives it. `PanelMainViews` draws them.
 */
export function useMainViews(
	conversations: WorkbenchPanelAgentConversations | undefined,
	terminal: TerminalPresentation | null,
): MainViews {
	const views = conversations?.views;
	const readViews = views?.getSnapshot ?? noViews;
	React.useSyncExternalStore(views?.subscribe ?? subscribeToNothing, readViews, readViews);
	const starts = conversations?.starts?.starts;
	const readStarts = starts?.getSnapshot ?? noViews;
	React.useSyncExternalStore(starts?.subscribe ?? subscribeToNothing, readStarts, readStarts);
	const presentationId = terminal?.presentationId ?? null;
	const readied = conversations?.sessions.readied;
	const isReadied =
		readied === undefined || presentationId === null
			? noneReadied
			: () => readied.stands(presentationId);
	const standsReady = React.useSyncExternalStore(
		readied?.subscribe ?? subscribeToNothing,
		isReadied,
		isReadied,
	);
	const { agent, view } = readMainView(conversations, terminal);
	const terminalReadied = standsReady && view === 'conversation';
	const { leaves, reportShown, reportTerminal } = useMainViewChange(
		presentationId,
		view,
		agent,
		terminalReadied,
	);
	const inSight = leaves?.view ?? view;
	let surface: MainViews['surface'];
	if (inSight !== null) surface = inSight === 'terminal' ? 'terminal' : 'conversation';
	return { agent, leaves, reportShown, reportTerminal, surface, terminalReadied, view };
}
