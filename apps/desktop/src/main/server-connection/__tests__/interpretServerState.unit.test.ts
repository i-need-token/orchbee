import { describe, expect, it } from 'vitest';

import { interpretServerState } from '../interpretServerState';

/** The document `status server --format json` prints for `server`. */
function status(server: Record<string, unknown>): string {
	return JSON.stringify({ result: { server }, schema: 'orchbee.status.server', version: 1 });
}

/** A Session whose own Server reports `state`, beside a Worker and a Host that keep serving. */
function answering(state: string): string {
	return status({
		processes: [
			{ processId: 11, role: 'server', state, terminals: 2, version: '1.2.0' },
			{ processId: 12, role: 'worker', state: 'ready', terminals: 2, version: '1.2.0' },
			{ processId: 13, role: 'terminal-host', state: 'ready', terminals: 2, version: '1.2.0' },
		],
		restartKeepsTerminals: null,
		state: 'running',
	});
}

describe('interpretServerState', () => {
	it('does not take a Server that still answers while it ends for one that serves', () => {
		expect(interpretServerState(answering('ready'))).toBe('running');
		expect(interpretServerState(answering('stopping'))).toBe('ending');
		expect(interpretServerState(answering('draining'))).toBe('ending');
	});

	it('keeps a Session that was stopped apart from one an update moved and one whose Server was lost', () => {
		const ended = { reason: 'endpoint-absent', state: 'not-running' };
		expect(interpretServerState(status(ended))).toBe('absent');
		expect(interpretServerState(status({ ...ended, movedTo: '1.3.0' }))).toBe('moved');
		expect(interpretServerState(status({ ...ended, interrupted: true }))).toBe('interrupted');
	});
});
