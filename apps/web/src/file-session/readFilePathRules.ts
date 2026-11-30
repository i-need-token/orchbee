import type { FilePathRules } from './file-resource';
import type { FileWorkspaceSession } from './file-session-port';

/** How long a caller waits for its session's path rules, which its root stream sends first. */
const RULES_WAIT_MS = 10_000;

/** The session's path rules, from its root stream's snapshot; null once the signal or the wait ends. */
export function readFilePathRules(
	session: FileWorkspaceSession,
	signal: AbortSignal,
): Promise<FilePathRules | null> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve(null);
			return;
		}
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let unsubscribe: (() => void) | undefined;
		const settle = (rules: FilePathRules | null): void => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal.removeEventListener('abort', abandon);
			unsubscribe?.();
			resolve(rules);
		};
		const abandon = (): void => settle(null);
		timer = setTimeout(abandon, RULES_WAIT_MS);
		signal.addEventListener('abort', abandon, { once: true });
		const stop = session.subscribe((event) => {
			if (event.kind === 'snapshot') settle(event.rules);
		});
		if (settled) stop();
		else unsubscribe = stop;
	});
}
