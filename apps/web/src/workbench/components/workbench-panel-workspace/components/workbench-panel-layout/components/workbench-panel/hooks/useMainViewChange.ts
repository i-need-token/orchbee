import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchConversationAgent } from '../../../../../../../types/workbench-agent-conversations';
import type { WorkbenchTerminalPresentationReadiness } from '../../../../../../../types/workbench-terminal-surface';

/** How long the view that leaves stays at most, for the one that comes to have something to show. */
const STAYS_MS = 700;

/**
 * What stands in the place of a terminal, a Panel's main one or a child of it: the page a new
 * conversation starts on, the conversation of the Agent there, or the terminal.
 */
export type MainView = 'conversation' | 'start' | 'terminal';

/** The view that leaves: a conversation with its Agent, which may be gone by then, or the terminal. */
export type LeavingMainView =
	| { readonly agent: WorkbenchConversationAgent; readonly view: 'conversation' }
	| { readonly view: 'terminal' };

interface MainViewChange {
	/** The Agent the terminal had last. */
	readonly agent: WorkbenchConversationAgent | undefined;
	readonly leaves: LeavingMainView | null;
	readonly presentationId: string | null;
	/** How far the terminal is that shows, or stands beneath the conversation; null for none. */
	readonly terminal: WorkbenchTerminalPresentationReadiness | null;
	readonly view: MainView | null;
}

interface MainViewNow {
	/** The view that leaves and still lies over the one that comes; null for none. */
	readonly leaves: LeavingMainView | null;
	/** Hears that the view that comes shows something, which it may tell again. */
	readonly reportShown: () => void;
	/** Hears how far the terminal is that comes, or stands beneath the conversation. */
	readonly reportTerminal: (readiness: WorkbenchTerminalPresentationReadiness) => void;
}

/** Whether a terminal that is this far shows what is to be seen in it, with this `agent` there. */
function showsAll(
	readiness: WorkbenchTerminalPresentationReadiness | null,
	agent: WorkbenchConversationAgent | undefined,
): boolean {
	// The shell of an Agent that is gone draws nothing again for another size.
	return readiness === 'redraw-ready' || (agent === undefined && readiness === 'activation-ready');
}

/** What stays of `change` over the view that `comes` now, with this `agentNow` in the terminal. */
function leaving(
	{ agent, leaves, terminal, view }: MainViewChange,
	comes: MainView | null,
	agentNow: WorkbenchConversationAgent | undefined,
): LeavingMainView | null {
	// It never left, as where the person goes back at once.
	if (leaves?.view === comes) return null;
	if (comes === 'terminal' && showsAll(terminal, agentNow)) return null;
	if (view === 'terminal' && comes === 'conversation') return { view };
	if (view === 'conversation' && comes === 'terminal' && agent !== undefined)
		return { agent, view };
	return null;
}

/**
 * Follows what a Panel shows in the place of a terminal, `presentationId`, whose Agent is `agent`: as
 * the Agent's conversation and the terminal take each other's place, the one that leaves stays until
 * the one that comes has something to show, so that the Panel changes in one frame and none of them is
 * empty. With the terminal `readied` beneath the conversation, that is so at once.
 */
export function useMainViewChange(
	presentationId: string | null,
	view: MainView | null,
	agent: WorkbenchConversationAgent | undefined,
	readied: boolean,
): MainViewNow {
	const [last, setLast] = React.useState<MainViewChange>({
		agent,
		leaves: null,
		presentationId,
		terminal: null,
		view,
	});
	let change = last;
	if (presentationId !== last.presentationId) {
		change = { agent, leaves: null, presentationId, terminal: null, view };
	} else if (view !== last.view) {
		const leaves = leaving(last, view, agent);
		change = { ...last, agent: agent ?? last.agent, leaves, view };
	} else if (agent !== undefined && agent !== last.agent) {
		change = { ...last, agent };
	}
	if (view !== 'terminal' && !readied && change.terminal !== null) {
		change = { ...change, terminal: null };
	}
	if (change !== last) setLast(change);
	const { leaves } = change;
	const reportShown = useMemoizedFn(() => {
		setLast((now) => (now.leaves === null ? now : { ...now, leaves: null }));
	});
	const reportTerminal = useMemoizedFn((terminal: WorkbenchTerminalPresentationReadiness) => {
		setLast((now) => ({ ...now, terminal }));
		if (view === 'terminal' && showsAll(terminal, agent)) reportShown();
	});
	React.useEffect(() => {
		if (leaves === null) return undefined;
		const timer = setTimeout(reportShown, STAYS_MS);
		return () => clearTimeout(timer);
	}, [leaves, reportShown]);
	return { leaves, reportShown, reportTerminal };
}
