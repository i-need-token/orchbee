import * as React from 'react';

import type { ExplorerFileCommands } from '../model/ExplorerFileCommands';
import type { ExplorerTree, ExplorerTreeState } from '../model/ExplorerTree';
import type { ExplorerRequest } from '../types/explorer-request';

/** How long VS Code gives an Explorer that was hidden to resolve before a new item's row. */
const RESOLVE_DELAY_MILLISECONDS = 500;

interface ExplorerRequestOptions {
	/** The tree's file operations; null until there are some. */
	readonly commands: ExplorerFileCommands | null;
	/** Gives the Explorer the keys. */
	readonly focus: () => void;
	readonly shown: boolean;
	readonly state: ExplorerTreeState;
	readonly tree: ExplorerTree | null;
}

/**
 * Answers the latest ask once the Explorer shows. A reveal selects the file, over the reveal of the
 * one the overlay's active tab shows, and takes the keys. A new item's row waits for the tree, and
 * where the Explorer was hidden for what it selects as it shows, whose folder the item goes into.
 */
export function useExplorerRequest(
	request: ExplorerRequest | null,
	{ commands, focus, shown, state, tree }: ExplorerRequestOptions,
): void {
	const loaded = state.kind !== 'loading' && state.kind !== 'opening' && commands !== null;
	const resolved = shown && loaded;
	const resolvedAt = React.useRef(0);
	React.useEffect(() => {
		if (resolved) resolvedAt.current = performance.now();
	}, [resolved]);
	React.useEffect(() => {
		const ask = request?.pending() ?? null;
		if (request === null || ask === null || tree === null || !shown) return undefined;
		if (ask.kind === 'reveal') {
			request.take();
			tree.selectFile(ask.resource.path);
			focus();
			return undefined;
		}
		focus();
		if (!loaded) return undefined;
		const timer = setTimeout(
			() => {
				request.take();
				if (state.kind === 'tree') void commands.create(ask.directory);
				else if (state.kind === 'none') ask.withoutFolder();
			},
			Math.max(0, resolvedAt.current + RESOLVE_DELAY_MILLISECONDS - performance.now()),
		);
		return () => clearTimeout(timer);
	}, [commands, focus, loaded, request, shown, state, tree]);
}
