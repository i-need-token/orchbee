import * as React from 'react';

import type { ExplorerTree } from '../model/ExplorerTree';
import type { ExplorerRevealRequest } from '../types/explorer-reveal';

/**
 * Takes the latest ask to reveal a file once the Explorer shows, as VS Code's Reveal in Explorer View
 * does: the tree selects the file, over the reveal of the one the overlay's active tab shows, and
 * takes the keys.
 */
export function useExplorerReveal(
	request: ExplorerRevealRequest | null,
	tree: ExplorerTree | null,
	shown: boolean,
	focus: () => void,
): void {
	React.useEffect(() => {
		if (request === null || tree === null || !shown) return;
		const resource = request.take();
		if (resource === null) return;
		tree.selectFile(resource.path);
		focus();
	}, [focus, request, shown, tree]);
}
