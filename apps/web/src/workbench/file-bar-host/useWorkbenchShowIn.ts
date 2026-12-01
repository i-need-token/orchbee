import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchView } from '../hooks/useWorkbench';

interface UseWorkbenchShowInOptions {
	readonly activateWorkspace: WorkbenchView['activateWorkspace'];
	/** The shown Workspace; null while none shows. */
	readonly workspaceId: string | null;
}

/** Shows a Workspace, then runs what it was shown for; what waited for another one is given up. */
export type WorkbenchShowIn = (workspaceId: string, show: () => void) => void;

/**
 * Shows what a card's button names of a Workspace, which the card outlasts showing: that Workspace
 * shows first, and its Actions are registered by then, as the host calls this Hook after theirs.
 */
export function useWorkbenchShowIn({
	activateWorkspace,
	workspaceId,
}: UseWorkbenchShowInOptions): WorkbenchShowIn {
	const waiting = React.useRef<{ readonly show: () => void; readonly workspaceId: string } | null>(
		null,
	);
	React.useEffect(() => {
		const { current } = waiting;
		waiting.current = null;
		if (current?.workspaceId === workspaceId) current.show();
	}, [workspaceId]);
	return useMemoizedFn((id, show) => {
		if (id === workspaceId) {
			show();
			return;
		}
		waiting.current = { show, workspaceId: id };
		activateWorkspace(id, 'other');
	});
}
