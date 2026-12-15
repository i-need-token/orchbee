import * as React from 'react';

import type { WorkbenchTerminalLastLines } from '../../../../../types/workbench-terminal-last-lines';

interface LastLineStore {
	readonly getSnapshot: () => string | null;
	readonly subscribe: (listener: () => void) => () => void;
}

const NO_LAST_LINE: LastLineStore = {
	getSnapshot: () => null,
	subscribe: () => () => undefined,
};

/**
 * The last line of the terminal a card shows, read only while the card stands: restoring or closing
 * its window, or showing another Workspace, takes the card away and ends the read.
 */
export function useFloatingAreaPipLastLine(
	lastLines: WorkbenchTerminalLastLines | undefined,
	presentationId: string | null,
): string | null {
	const store = React.useMemo(
		(): LastLineStore =>
			lastLines === undefined || presentationId === null
				? NO_LAST_LINE
				: {
						getSnapshot: () => lastLines.read(presentationId),
						subscribe: (listener) => lastLines.watch(presentationId, listener),
					},
		[lastLines, presentationId],
	);
	return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
