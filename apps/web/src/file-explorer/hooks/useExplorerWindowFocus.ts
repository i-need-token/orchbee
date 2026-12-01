import * as React from 'react';

import type { ExplorerEdit } from '../model/ExplorerEdit';
import type { ExplorerTree } from '../model/ExplorerTree';

/**
 * Lists the shown tree's folders again whenever the window gets the focus, as VS Code's Explorer does,
 * for what no watch reported: once the name being typed is done, while one is.
 */
export function useExplorerWindowFocus(
	tree: ExplorerTree | null,
	edit: ExplorerEdit,
	shown: boolean,
): void {
	React.useEffect(() => {
		if (tree === null || !shown) return;
		let waiting = false;
		const refresh = (): void => {
			waiting = edit.key !== null;
			if (!waiting) tree.refresh();
		};
		const unsubscribe = edit.subscribe(() => {
			if (waiting) refresh();
		});
		window.addEventListener('focus', refresh);
		return () => {
			window.removeEventListener('focus', refresh);
			unsubscribe();
		};
	}, [edit, shown, tree]);
}
