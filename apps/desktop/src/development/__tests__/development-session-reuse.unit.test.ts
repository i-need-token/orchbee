import { describe, expect, it } from 'vitest';

import { keepDevelopmentSession, keepsDevelopmentSession } from '../development-session-reuse';

const digest = (digit: string): string => digit.repeat(64);

/** A staged cohort's `cohort.json` and `file-bar.json`, as the staging script writes them. */
function cohort(overrides: Record<string, string> = {}) {
	const { 'orchbee-files': files = digest('6'), rg = digest('7'), ...manifest } = overrides;
	return {
		fileBar: { artifacts: { 'orchbee-files': files, rg }, schemaVersion: 1 },
		manifest: {
			artifacts: {
				orchbee: digest('1'),
				'orchbee-server': digest('2'),
				'orchbee-worker': digest('3'),
				'orchbee-terminal-host': digest('4'),
				'agent-observation-adapters': digest('5'),
				...manifest,
			},
			schemaVersion: 1,
		},
	};
}

describe('keepsDevelopmentSession', () => {
	it('keeps the Session when only the Client, the Capsule or rg changed', () => {
		expect(keepsDevelopmentSession(cohort(), cohort())).toBe(true);
		expect(
			keepsDevelopmentSession(
				cohort(),
				cohort({
					orchbee: digest('a'),
					'agent-observation-adapters': digest('b'),
					rg: digest('c'),
				}),
			),
		).toBe(true);
	});

	it('stops the Session when its Server, Worker, Terminal Host or File Bar process changed', () => {
		for (const role of [
			'orchbee-server',
			'orchbee-worker',
			'orchbee-terminal-host',
			'orchbee-files',
		]) {
			expect(keepsDevelopmentSession(cohort(), cohort({ [role]: digest('f') }))).toBe(false);
		}
	});

	it('stops the Session when either cohort cannot be read', () => {
		const unreadable: unknown[] = [
			undefined,
			null,
			{ ...cohort(), manifest: { ...cohort().manifest, schemaVersion: 2 } },
			{ manifest: cohort().manifest },
			{
				...cohort(),
				manifest: {
					artifacts: { 'orchbee-server': digest('2'), 'orchbee-worker': digest('3') },
					schemaVersion: 1,
				},
			},
			cohort({ 'orchbee-server': 'not a digest' }),
			cohort({ 'orchbee-files': 'not a digest' }),
		];
		for (const other of unreadable) {
			expect(keepsDevelopmentSession(other, cohort())).toBe(false);
			expect(keepsDevelopmentSession(cohort(), other)).toBe(false);
		}
	});
});

describe('keepDevelopmentSession', () => {
	const started = 'cohort-0000000000000001';
	const lastClient = 'cohort-0000000000000002';
	const current = 'cohort-0000000000000003';
	const marker = { client: lastClient, cohort: started, pid: 41 };

	it('keeps naming the starting cohort while its Server still runs', () => {
		expect(keepDevelopmentSession(marker, current, { kind: 'running', pid: 41 })).toEqual({
			client: current,
			cohort: started,
			pid: 41,
		});
	});

	it('names the last Client’s cohort for a Server started since', () => {
		expect(keepDevelopmentSession(marker, current, { kind: 'running', pid: 97 })).toEqual({
			client: current,
			cohort: lastClient,
			pid: 97,
		});
		expect(
			keepDevelopmentSession({ client: lastClient, cohort: started }, current, {
				kind: 'running',
				pid: 41,
			}).cohort,
		).toBe(lastClient);
	});

	it('names the cohort holding the running Server’s executable, whatever the marker records', () => {
		const running = 'cohort-0000000000000004';
		for (const pid of [41, 97]) {
			expect(
				keepDevelopmentSession(marker, current, { cohort: running, kind: 'running', pid }),
			).toEqual({ client: current, cohort: running, pid });
		}
	});

	it('names the current cohort for a stopped Session, which its Client will start', () => {
		expect(keepDevelopmentSession(marker, current, { kind: 'stopped' })).toEqual({
			client: current,
			cohort: current,
		});
	});

	it('keeps the starting cohort when nothing says whether the Session runs', () => {
		expect(keepDevelopmentSession(marker, current, { kind: 'unknown' })).toEqual({
			client: current,
			cohort: started,
			pid: 41,
		});
	});
});
