import type { FileError, FileResult } from '../../../file-session';
import {
	type ServerConnection,
	ServerConnectionEndedError,
	ServerExchangeTimeoutError,
	ServerStreamRefusedError,
} from '../../server-connection';

/** What the File Bar adapters use of their Server connection. */
export type ServerFileConnection = Pick<
	ServerConnection,
	'closeLane' | 'exchange' | 'onEnded' | 'openLane' | 'subscribe'
>;

/** Runs a request under the caller's signal and the session's, as the session runs every request. */
export type ServerFileRun = <Value>(
	signal: AbortSignal,
	request: (combined: AbortSignal) => Promise<FileResult<Value>>,
) => Promise<FileResult<Value>>;

export const CANCELLED: FileResult<never> = { error: { code: 'cancelled' }, kind: 'error' };

export function fileFailure(code: FileError['code']): FileResult<never> {
	return { error: { code }, kind: 'error' };
}

/** What a request that got no Result settles with. */
export function unansweredError(error: unknown): FileError {
	if (error instanceof ServerConnectionEndedError) return { code: 'remote-disconnected' };
	if (error instanceof ServerExchangeTimeoutError) return { code: 'timeout' };
	if (!(error instanceof ServerStreamRefusedError)) return { code: 'failed' };
	switch (error.reason) {
		case 'cancelled':
			return { code: 'cancelled' };
		case 'invalid-request':
			return { code: 'invalid-request' };
		// The machine lacks the operation, has no room for it now, or is stopping.
		case 'capacity':
		case 'stopping':
		case 'unsupported':
			return { code: 'unavailable' };
		case 'complete':
		case 'outcome-unknown':
			return { code: 'failed' };
	}
}

/** Settles `cancelled` once `signal` aborts, and otherwise as `answer` does. */
export function untilAborted<Value>(
	answer: Promise<FileResult<Value>>,
	signal: AbortSignal,
): Promise<FileResult<Value>> {
	if (signal.aborted) return Promise.resolve(CANCELLED);
	return new Promise((resolve) => {
		const abort = (): void => resolve(CANCELLED);
		signal.addEventListener('abort', abort, { once: true });
		void answer.then((result) => {
			signal.removeEventListener('abort', abort);
			resolve(result);
		});
	});
}
