import * as React from 'react';

import type { WorkbenchTerminalLastLines } from '../../../types/workbench-terminal-last-lines';

interface LastLineStore {
	readonly getSnapshot: () => number | null;
	readonly subscribe: (listener: () => void) => () => void;
}

const NO_LAST_LINE: LastLineStore = {
	getSnapshot: () => null,
	subscribe: () => () => undefined,
};

/**
 * How far down its rows the text of the terminal picture-in-picture shows ends, read only while
 * `lastLines` is given, so showing the window large or another Workspace ends the read.
 */
export function useFloatingWindowLastLine(
	lastLines: WorkbenchTerminalLastLines | undefined,
	presentationId: string | null,
): number | null {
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
