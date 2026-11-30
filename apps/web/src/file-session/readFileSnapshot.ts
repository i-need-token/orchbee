import type { FilePathRules } from './file-resource';
import type { FileRoot, FileWorkspaceSession } from './file-session-port';

/** How long a caller waits for its session's snapshot, which its root stream sends first. */
const SNAPSHOT_WAIT_MS = 10_000;

/** What a session's root stream starts with: the Workspace's root and its machine's path rules. */
interface FileSnapshot {
	readonly root: FileRoot;
	readonly rules: FilePathRules;
}

/** The session's root and path rules, from its root stream's snapshot; null once the signal or the wait ends. */
export function readFileSnapshot(
	session: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<FileSnapshot | null> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve(null);
			return;
		}
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let unsubscribe: (() => void) | undefined;
		const settle = (snapshot: FileSnapshot | null): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal.removeEventListener('abort', abandon);
			unsubscribe?.();
			resolve(snapshot);
		};
		const abandon = (): void => settle(null);
		timer = setTimeout(abandon, SNAPSHOT_WAIT_MS);
		signal.addEventListener('abort', abandon, { once: true });
		const stop = session.subscribe((event) => {
			if (event.kind === 'snapshot') settle({ root: event.root, rules: event.rules });
		});
		if (settled) stop();
		else unsubscribe = stop;
	});
}
