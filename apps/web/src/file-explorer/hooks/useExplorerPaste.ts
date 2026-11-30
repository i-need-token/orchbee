import { useMemoizedFn } from '@orchbee/foundation/react';
import type { ClipboardEvent, RefObject } from 'react';

import type { ExplorerFileImports } from '../model/ExplorerFileImports';
import { incomingItems } from '../model/incoming-files';
import type { ExplorerFileClipboard } from '../types/explorer-file-operations';
import { bringsMark } from '../utils/explorer-clipboard-mark';

interface ExplorerPasteOptions {
	/**
	 * Where the files of the paste being handled are on the machine that holds the tree, in its order;
	 * null when that is another machine.
	 */
	readonly arrivingPaths: () => Promise<readonly string[] | null>;
	readonly clipboard: ExplorerFileClipboard;
	/** Copies in what a paste brings from outside; null where the tree's files cannot change. */
	readonly imports: ExplorerFileImports | null;
	/** Runs the Explorer's Paste. */
	readonly paste: () => void;
	readonly treeReference: RefObject<HTMLElement | null>;
}

/**
 * Takes the browser's `paste` event while the Explorer's tree has the keys, as VS Code's Explorer
 * does: it runs Paste while the clipboard still holds what the Explorer cut or copied last, and
 * copies in files and folders copied outside Orchbee. A paste of anything else does nothing.
 */
export function useExplorerPaste({
	arrivingPaths,
	clipboard,
	imports,
	paste,
	treeReference,
}: ExplorerPasteOptions): (event: ClipboardEvent<HTMLElement>) => void {
	return useMemoizedFn((event: ClipboardEvent<HTMLElement>): void => {
		// A text field inside the tree pastes text.
		if (event.target !== treeReference.current || event.defaultPrevented) return;
		event.preventDefault();
		const { clipboardData } = event;
		const copied = clipboard.get();
		if (copied !== null && bringsMark(clipboardData, copied.mark)) {
			paste();
			return;
		}
		const incoming = incomingItems(clipboardData);
		if (imports !== null && incoming.length > 0) void imports.paste(incoming, arrivingPaths());
	});
}
