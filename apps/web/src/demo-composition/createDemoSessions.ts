import type { WorkbenchSessions, WorkbenchSessionsSnapshot } from '../workbench';

/** The Session the demo simulates, which the switcher shows as this computer's default Session. */
const DEMO_SESSIONS: WorkbenchSessionsSnapshot = {
	current: 'default',
	sessions: [
		{
			agents: null,
			interrupted: false,
			label: null,
			machines: null,
			name: 'default',
			state: 'running',
			terminals: null,
		},
	],
};

/**
 * The Sessions the Desktop window's Session switcher lists: the simulated Session alone, as the
 * default Session Desktop names. The tour changes no Session, so a change leaves them as they are.
 */
export function createDemoSessions(): WorkbenchSessions {
	return {
		change: () => Promise.resolve({ outcome: 'refused', reason: 'unsupported' }),
		getSnapshot: () => DEMO_SESSIONS,
		refresh: () => undefined,
		subscribe: () => () => undefined,
		switchTo: () => undefined,
	};
}
