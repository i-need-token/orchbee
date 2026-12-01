/** What the Network Information API tells of the window's connection, in browsers that have it. */
interface NetworkInformation extends EventTarget {
	readonly effectiveType?: string | undefined;
	readonly metered?: boolean | undefined;
	readonly saveData?: boolean | undefined;
}

function currentConnection(): NetworkInformation | undefined {
	const { connection }: Navigator & { readonly connection?: NetworkInformation } = navigator;
	return connection;
}

/**
 * Whether the window's connection costs by what it carries, as VS Code's
 * `getIsBrowserConnectionMetered` tells: it says so, data saving is on, or it is as slow as 2G.
 */
export function isConnectionMetered(): boolean {
	const known = currentConnection();
	if (known === undefined) return false;
	if (known.saveData === true || known.metered === true) return true;
	return known.effectiveType === '2g' || known.effectiveType === 'slow-2g';
}

/** Calls `listener` whenever the connection changes, until the returned call. */
export function followConnection(listener: () => void): () => void {
	const known = currentConnection();
	known?.addEventListener('change', listener);
	return () => known?.removeEventListener('change', listener);
}
