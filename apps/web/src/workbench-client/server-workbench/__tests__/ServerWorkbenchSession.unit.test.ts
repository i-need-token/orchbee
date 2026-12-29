import { parseWorkbenchAction } from '@orchbee/workbench-client-protocol';
import { describe, expect, it, vi } from 'vitest';

import { decodeWorkbenchResponse } from '../../server-connection';
import {
	ServerWorkbenchSession,
	type ServerWorkbenchConnection,
	type ServerWorkbenchSubmission,
} from '../ServerWorkbenchSession';

type ServerSubscriptionHandlers = Parameters<ServerWorkbenchConnection['subscribe']>[2];

const SESSION_ID = '11111111111111111111111111111111';

type EndListener = Parameters<ServerWorkbenchConnection['onEnded']>[0];

interface PendingExchange {
	readonly reject: (error: Error) => void;
	readonly request: Uint8Array;
	readonly resolve: (record: Uint8Array) => void;
}

class FakeConnection implements ServerWorkbenchConnection {
	readonly exchanges: PendingExchange[] = [];
	#ended: EndListener | null = null;
	#handlers: ServerSubscriptionHandlers | null = null;

	exchange(request: Uint8Array): Promise<Uint8Array> {
		return new Promise((resolve, reject) => {
			this.exchanges.push({ reject, request, resolve });
		});
	}

	onEnded(listener: EndListener): () => void {
		this.#ended = listener;
		return () => {
			this.#ended = null;
		};
	}

	subscribe(
		_mode: string,
		_request: Uint8Array,
		handlers: ServerSubscriptionHandlers,
	): { close(): void; resnapshot(): void } {
		this.#handlers = handlers;
		return { close: () => undefined, resnapshot: () => undefined };
	}

	publish(revision: string, page?: Page): void {
		this.#handlers?.onFrame('update', snapshotRecord(revision, page));
	}

	end(): void {
		const error = new Error('The connection ended.');
		for (const exchange of this.exchanges) exchange.reject(error);
		this.#ended?.({ kind: 'carrier-closed' });
	}
}

function frame(kind: number, value: unknown): Uint8Array {
	const payload = new TextEncoder().encode(JSON.stringify(value));
	const record = new Uint8Array(12 + payload.byteLength);
	const view = new DataView(record.buffer);
	record.set([0x4f, 0x42, 0x57, 0x50]);
	view.setUint16(4, 1);
	view.setUint16(6, kind);
	view.setUint32(8, payload.byteLength);
	record.set(payload, 12);
	return record;
}

/** What the Session's one page is called and shows. */
interface Page {
	readonly title: string;
	readonly url: string;
}

const PROJECT_ID = '33333333333333333333333333333333';
const AREA_ID = '44444444444444444444444444444444';

function snapshotRecord(revision: string, page?: Page): Uint8Array {
	return frame(3, {
		kind: 'workbench.snapshot.result',
		outcome: {
			kind: 'available',
			snapshot: {
				kind: 'workbench.snapshot',
				protocolVersion: 1,
				revision,
				sessionId: SESSION_ID,
				...(page === undefined
					? {
							navigation: { directories: [], projects: [], workspaces: [] },
							terminalContexts: [],
						}
					: withPage(page)),
			},
		},
		protocolVersion: 1,
		requestId: '22222222222222222222222222222222',
	});
}

/** A Workspace whose one Tab holds `page`. */
function withPage(page: Page) {
	const content = {
		contentId: '55555555555555555555555555555555',
		kind: 'web',
		machine: 'local',
		profile: { kind: 'default' },
		...page,
	};
	const root = { content, kind: 'panel', panelId: '66666666666666666666666666666666' };
	const tab = {
		groupId: null,
		label: 'Page',
		pinned: false,
		root,
		tabId: '77777777777777777777777777777777',
	};
	const workspace = {
		label: 'Workspace',
		primaryDirectoryId: null,
		projectId: PROJECT_ID,
		terminalContextId: AREA_ID,
		workspaceId: '88888888888888888888888888888888',
	};
	return {
		navigation: {
			directories: [],
			projects: [{ label: 'Project', projectId: PROJECT_ID }],
			workspaces: [workspace],
		},
		terminalContexts: [{ groups: [], tabs: [tab], terminalContextId: AREA_ID }],
	};
}

function requestOf(request: Uint8Array): {
	readonly expectedRevision?: unknown;
	requestId: string;
} {
	const value: unknown = JSON.parse(new TextDecoder().decode(request.subarray(12)));
	if (typeof value !== 'object' || value === null || !('requestId' in value)) {
		throw new Error('The request has no identity.');
	}
	const { requestId } = value;
	if (typeof requestId !== 'string') throw new Error('The request has no identity.');
	return { ...value, requestId };
}

function answer(exchange: PendingExchange | undefined, outcome: unknown): void {
	if (exchange === undefined) throw new Error('No request reached the connection.');
	exchange.resolve(
		frame(4, {
			kind: 'workbench.command.result',
			outcome,
			protocolVersion: 1,
			requestId: requestOf(exchange.request).requestId,
		}),
	);
}

const RENAME = parseWorkbenchAction({
	kind: 'project.rename',
	label: 'Renamed',
	projectId: PROJECT_ID,
});

async function openSession(connection: FakeConnection): Promise<ServerWorkbenchSession> {
	const opening = ServerWorkbenchSession.open(connection);
	connection.publish('5');
	return opening;
}

function settled(
	submission: Promise<ServerWorkbenchSubmission>,
): Promise<ServerWorkbenchSubmission | 'pending'> {
	return Promise.race([
		submission,
		new Promise<'pending'>((resolve) => {
			setTimeout(() => resolve('pending'), 0);
		}),
	]);
}

async function flush(): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

describe('ServerWorkbenchSession', () => {
	it('settles a commit only after a publication carries its revision', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const submission = session.submit(() => RENAME);
		await flush();
		answer(connection.exchanges[0], { kind: 'renamed', revision: '6' });

		expect(await settled(submission)).toBe('pending');
		expect(session.snapshot.revision).toBe('5');

		connection.publish('6');

		await expect(submission).resolves.toEqual({
			kind: 'settled',
			outcome: { kind: 'renamed', revision: '6' },
		});
		expect(session.snapshot.revision).toBe('6');
	});

	it('decides each queued command from the revision the previous one published', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const decided: string[] = [];
		const decide = (snapshot: { readonly revision: string }): typeof RENAME => {
			decided.push(snapshot.revision);
			return RENAME;
		};
		const first = session.submit(decide);
		const second = session.submit(decide);
		await flush();
		expect(connection.exchanges).toHaveLength(1);

		answer(connection.exchanges[0], { kind: 'renamed', revision: '6' });
		connection.publish('6');
		await first;
		await flush();

		const next = connection.exchanges[1];
		expect(decided).toEqual(['5', '6']);
		expect(next === undefined ? null : requestOf(next.request).expectedRevision).toBe('6');
		answer(next, { kind: 'rejected', reason: 'revision-mismatch', revision: '7' });
		connection.publish('7', { title: 'Opened', url: 'http://localhost:3000/' });
		await expect(second).resolves.toMatchObject({
			kind: 'settled',
			outcome: { reason: 'revision-mismatch' },
		});
	});

	it('runs the commands submitted together at once, after those before and before those after', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const nothingElse = { kind: 'unchanged', revision: '5' };
		void session.submit(() => RENAME);
		void session.submit(() => RENAME, { together: true });
		void session.submit(() => RENAME, { together: true });
		void session.submit(() => RENAME);
		void session.submit(() => RENAME, { together: true });
		await flush();
		expect(connection.exchanges).toHaveLength(1);

		answer(connection.exchanges[0], nothingElse);
		await flush();
		expect(connection.exchanges).toHaveLength(3);

		answer(connection.exchanges[2], nothingElse);
		await flush();
		expect(connection.exchanges).toHaveLength(3);

		answer(connection.exchanges[1], nothingElse);
		await flush();
		expect(connection.exchanges).toHaveLength(4);

		answer(connection.exchanges[3], nothingElse);
		await flush();
		expect(connection.exchanges).toHaveLength(5);
	});

	it('sends a command again that only a page naming itself overtook', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		connection.publish('6', { title: '', url: 'http://localhost:3000/' });
		const submission = session.submit(() => RENAME);
		await flush();
		answer(connection.exchanges[0], {
			kind: 'rejected',
			reason: 'revision-mismatch',
			revision: '7',
		});
		connection.publish('7', { title: 'First', url: 'http://localhost:3000/first' });
		await flush();

		const again = connection.exchanges[1];
		expect(again === undefined ? null : requestOf(again.request).expectedRevision).toBe('7');
		answer(again, { kind: 'renamed', revision: '8' });
		connection.publish('8', { title: 'First', url: 'http://localhost:3000/first' });

		await expect(submission).resolves.toEqual({
			kind: 'settled',
			outcome: { kind: 'renamed', revision: '8' },
		});
	});

	it('asks nothing when a queued command decides there is nothing to ask', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);

		await expect(session.submit(() => null)).resolves.toEqual({ kind: 'not-submitted' });

		expect(connection.exchanges).toHaveLength(0);
	});

	it('reports an unknown outcome and never replays when the connection ends mid-request', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const submission = session.submit(() => RENAME);
		await flush();

		connection.end();

		await expect(submission).resolves.toEqual({ kind: 'outcome-unknown' });
		expect(session.ended).toEqual({ kind: 'connection-ended' });
		await expect(session.submit(() => RENAME)).resolves.toEqual({ kind: 'not-submitted' });
		expect(connection.exchanges).toHaveLength(1);
	});

	it('keeps serving the commands and listeners behind one that throws', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const seen: string[] = [];
		session.subscribe(() => {
			throw new Error('listener defect');
		});
		session.subscribe((snapshot) => seen.push(snapshot.revision));
		const failing = session.submit(() => {
			throw new Error('decision defect');
		});
		const next = session.submit(() => RENAME);

		await expect(failing).resolves.toEqual({ kind: 'not-submitted' });
		await flush();
		answer(connection.exchanges[0], { kind: 'renamed', revision: '6' });
		connection.publish('6');

		await expect(next).resolves.toMatchObject({ kind: 'settled' });
		expect(seen).toEqual(['6']);
	});

	it('stops waiting for a committed publication at its bound and still applies it later', async () => {
		vi.useFakeTimers();
		try {
			const connection = new FakeConnection();
			const session = await openSession(connection);
			const submission = session.submit(() => RENAME);
			await vi.advanceTimersByTimeAsync(0);
			answer(connection.exchanges[0], { kind: 'renamed', revision: '6' });

			await vi.advanceTimersByTimeAsync(10_000);
			await expect(submission).resolves.toEqual({ kind: 'outcome-unknown' });
			connection.publish('6');
			expect(session.snapshot.revision).toBe('6');
		} finally {
			vi.useRealTimers();
		}
	});

	it('skips to the newest publication when they arrive faster than the window shows them', async () => {
		const connection = new FakeConnection();
		const session = await openSession(connection);
		const shown: string[] = [];
		session.subscribe((snapshot) => shown.push(snapshot.revision));

		for (let revision = 6; revision < 26; revision += 1) connection.publish(String(revision));
		await session.published('25');

		expect(shown.at(-1)).toBe('25');
		expect(shown.length).toBeLessThan(5);
	});

	it('refuses a response whose frame kind does not match it', () => {
		expect(() =>
			decodeWorkbenchResponse(
				frame(3, {
					kind: 'workbench.command.result',
					outcome: { kind: 'denied' },
					protocolVersion: 1,
					requestId: '22222222222222222222222222222222',
				}),
			),
		).toThrow('frame kind');
	});
});
