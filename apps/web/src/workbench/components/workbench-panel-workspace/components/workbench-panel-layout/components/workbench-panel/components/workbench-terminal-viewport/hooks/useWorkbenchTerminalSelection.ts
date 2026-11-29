import * as React from 'react';

import type { WorkbenchTerminalSelections } from '../../../../../../../../../file-bar-host/WorkbenchTerminalSelections';

/**
 * Lets Find in Files read the selected text of the terminal a viewport shows, while `selections` is
 * given and focus is in the viewport.
 */
export function useWorkbenchTerminalSelection(
	selections: WorkbenchTerminalSelections | undefined,
	viewportRef: React.RefObject<HTMLElement | null>,
	selectionText: () => string | null,
): void {
	React.useEffect(() => {
		const viewport = viewportRef.current;
		if (selections === undefined || viewport === null) return undefined;
		return selections.register(viewport, selectionText);
	}, [selectionText, selections, viewportRef]);
}
