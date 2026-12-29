import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchConversationAgent } from '../../../../../../../types/workbench-agent-conversations';

/** How long the view that leaves stays at most, for the one that comes to have something to show. */
const STAYS_MS = 700;

/**
 * What stands in the place of a Panel's main terminal: the page a new conversation starts on, the
 * conversation of the Agent there, or the terminal.
 */
type MainView = 'conversation' | 'start' | 'terminal';

/** The view that leaves: a conversation with its Agent, which may be gone by then, or the terminal. */
type LeavingMainView =
	| { readonly agent: WorkbenchConversationAgent; readonly view: 'conversation' }
	| { readonly view: 'terminal' };

interface MainViewChange {
	/** The Agent the main terminal had last. */
	readonly agent: WorkbenchConversationAgent | undefined;
	readonly leaves: LeavingMainView | null;
	readonly presentationId: string | null;
	readonly view: MainView | null;
}

interface MainViewNow {
	/** The view that leaves and still lies over the one that comes; null for none. */
	readonly leaves: LeavingMainView | null;
	/** Hears that the view that comes shows something, which it may tell again. */
	readonly reportShown: () => void;
}

/** What stays of `change` over the view that `comes` now. */
function leaving(
	{ agent, leaves, view }: MainViewChange,
	comes: MainView | null,
): LeavingMainView | null {
	// It never left, as where the person goes back at once.
	if (leaves?.view === comes) return null;
	if (view === 'terminal' && comes === 'conversation') return { view };
	if (view === 'conversation' && comes === 'terminal' && agent !== undefined)
		return { agent, view };
	return null;
}

/**
 * Follows what a Panel shows in the place of its main terminal, `presentationId`, whose Agent is
 * `agent`: as the Agent's conversation and the terminal take each other's place, the one that leaves
 * stays until the one that comes has something to show, so that the Panel changes in one frame and
 * none of them is empty.
 */
export function useMainViewChange(
	presentationId: string | null,
	view: MainView | null,
	agent: WorkbenchConversationAgent | undefined,
): MainViewNow {
	const [last, setLast] = React.useState<MainViewChange>({
		agent,
		leaves: null,
		presentationId,
		view,
	});
	let change = last;
	if (presentationId !== last.presentationId) {
		change = { agent, leaves: null, presentationId, view };
	} else if (view !== last.view) {
		change = { agent: agent ?? last.agent, leaves: leaving(last, view), presentationId, view };
	} else if (agent !== undefined && agent !== last.agent) {
		change = { ...last, agent };
	}
	if (change !== last) setLast(change);
	const { leaves } = change;
	const reportShown = useMemoizedFn(() => {
		setLast((now) => (now.leaves === null ? now : { ...now, leaves: null }));
	});
	React.useEffect(() => {
		if (leaves === null) return undefined;
		const timer = setTimeout(reportShown, STAYS_MS);
		return () => clearTimeout(timer);
	}, [leaves, reportShown]);
	return { leaves, reportShown };
}
