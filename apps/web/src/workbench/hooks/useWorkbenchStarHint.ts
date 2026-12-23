import * as React from 'react';

import type { WorkbenchNotificationQueue } from '../components/workbench-notification-cards/model/WorkbenchNotificationQueue';
import type { WorkbenchStarHintModel } from '../model/WorkbenchStarHintModel';
import type { WorkbenchWorkspaceAgentOverviewView } from '../types/workbench-agent-overview';
import type { WorkbenchSessions } from '../types/workbench-sessions';

interface UseWorkbenchStarHintOptions {
	readonly agentOverviews: readonly WorkbenchWorkspaceAgentOverviewView[];
	/** The window's notification cards; absent until the File Bar that raises them has loaded. */
	readonly cards: WorkbenchNotificationQueue | undefined;
	/** Absent where the window shares no record of the days it is used. */
	readonly hint: WorkbenchStarHintModel | undefined;
	/** Whether the sidebar, which holds the hint, shows, and the window tells of nothing else. */
	readonly quiet: boolean;
	/** The Workbench's root, which holds no dialog, menu or Settings. */
	readonly rootReference: React.RefObject<HTMLElement | null>;
	/** This computer's Sessions, whose Agents may wait for an answer too. */
	readonly sessions: WorkbenchSessions | undefined;
}

const NO_SUBSCRIPTION = (): (() => void) => () => undefined;
const NOT_SHOWN = (): boolean => false;

/**
 * Whether the one-time hint that asks for a star shows now. It gives way to every notice and to an
 * Agent that waits for an answer, and returns once they are gone.
 */
export function useWorkbenchStarHint({
	agentOverviews,
	cards,
	hint,
	quiet,
	rootReference,
	sessions,
}: UseWorkbenchStarHintOptions): boolean {
	const shown = React.useSyncExternalStore(
		hint?.subscribe ?? NO_SUBSCRIPTION,
		hint?.getSnapshot ?? NOT_SHOWN,
	);
	const readCards = (): boolean => cards !== undefined && cards.getSnapshot().length > 0;
	const cardShows = React.useSyncExternalStore(cards?.subscribe ?? NO_SUBSCRIPTION, readCards);
	const readSessions = (): boolean =>
		sessions
			?.getSnapshot()
			?.sessions.some(({ agents }) => agents?.some(({ state }) => state === 'blocked') === true) ===
		true;
	const sessionWaits = React.useSyncExternalStore(
		sessions?.subscribe ?? NO_SUBSCRIPTION,
		readSessions,
	);
	const free =
		quiet &&
		!cardShows &&
		!sessionWaits &&
		!agentOverviews.some(({ status }) => status.tone === 'attention');
	React.useEffect(() => {
		if (hint === undefined) return undefined;
		const onKeyDown = ({ target }: KeyboardEvent): void => {
			hint.recordUse();
			// A key typed into the Workbench itself: no dialog or menu is open over it, and no press is
			// under way whose target the hint could cover.
			if (free && target instanceof Node && rootReference.current?.contains(target) === true) {
				hint.offer();
			}
		};
		window.addEventListener('pointerdown', hint.recordUse, true);
		window.addEventListener('keydown', onKeyDown, true);
		return () => {
			window.removeEventListener('pointerdown', hint.recordUse, true);
			window.removeEventListener('keydown', onKeyDown, true);
		};
	}, [free, hint, rootReference]);
	return shown && free;
}
