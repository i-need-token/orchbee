import { parseWorkbenchRequest } from '@orchbee/workbench-client-protocol';
import { afterEach, expect, it, vi } from 'vitest';

import {
	createSnapshotRuntime,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { ServerExchangeTimeoutError, type ServerConnection } from '../../server-connection';
import { bindServerClientView } from '../bindServerClientView';

type Connection = Parameters<typeof bindServerClientView>[0]['connection'];
type Handlers = Parameters<ServerConnection['subscribe']>[2];

/** The Server's name for the record of the view on a lane. */
const recordOn = (laneId: bigint): string => `${laneId}`.padStart(32, '0');

/** A Server that names a record per lane, and answers nothing in time while it `stalls`. */
class FakeServer implements Connection {
	readonly closed: bigint[] = [];
	readonly opened: bigint[] = [];
	stalls = false;
	readonly #streams = new Map<bigint, Handlers>();

	openLane = (): bigint => {
		const laneId = BigInt(this.opened.length + 1);
		this.opened.push(laneId);
		return laneId;
	};

	closeLane = (laneId: bigint): void => {
		this.closed.push(laneId);
	};

	subscribe: Connection['subscribe'] = (_mode, _request, handlers, laneId = 0n) => {
		this.#streams.set(laneId, handlers);
		queueMicrotask(() => this.commit(laneId));
		return { close: () => undefined, resnapshot: () => undefined };
	};

	exchange: Connection['exchange'] = async (request, { laneId = 0n } = {}) => {
		if (this.stalls) throw new ServerExchangeTimeoutError();
		const { action, kind, ...parsed } = {
			action: undefined,
			...parseWorkbenchRequest(JSON.parse(new TextDecoder().decode(request.subarray(12)))),
		};
		if (kind !== 'workbench.client-view' || action?.kind !== 'synchronize') {
			throw new Error('Expected a Synchronize.');
		}
		const { heartbeat, view, viewRevision } = action;
		const clientId = recordOn(laneId);
		const payload = new TextEncoder().encode(
			JSON.stringify({
				kind: 'workbench.client-view.result',
				outcome: {
					client: { availability: 'current', clientId, heartbeat, view, viewRevision },
					control: null,
					kind: 'synchronized',
				},
				protocolVersion: 1,
				requestId: parsed.requestId,
				sessionId: 'sessionId' in parsed ? parsed.sessionId : null,
			}),
		);
		const record = new Uint8Array(12 + payload.byteLength);
		const header = new DataView(record.buffer);
		record.set([0x4f, 0x42, 0x57, 0x50]);
		header.setUint16(4, 1);
		header.setUint16(6, 26);
		header.setUint32(8, payload.byteLength);
		record.set(payload, 12);
		return record;
	};

	/** Announces a commit on a lane, which makes its view synchronize. */
	commit(laneId: bigint): void {
		this.#streams.get(laneId)?.onFrame('update', new Uint8Array(8));
	}
}

function openWindow(server: FakeServer) {
	const snapshot = oneWorkspaceSnapshot(1, [snapshotTab(1, snapshotPanel(1))]);
	const view = bindServerClientView({
		connection: server,
		runtime: createSnapshotRuntime(snapshot),
		session: {
			published: () => Promise.resolve(),
			snapshot,
			submit: () => Promise.reject(new Error('Nothing is submitted.')),
			subscribe: () => () => undefined,
		},
	});
	if (view === null) throw new Error('The window found no lane.');
	return view;
}

/** The Server's name for the record that holds what the window shows; null where it has none. */
async function recordOf(view: ReturnType<typeof openWindow>): Promise<string | null> {
	const sample = view.sample();
	const binding = sample === null ? null : await view.bind(sample);
	return binding?.kind === 'bound' ? binding.clientId : null;
}

afterEach(() => {
	vi.useRealTimers();
});

// Without a record no command finds the window, for as long as it lives.
it('registers a window again after an answer that did not come in time', async () => {
	vi.useFakeTimers();
	const server = new FakeServer();
	const view = openWindow(server);
	await expect(recordOf(view)).resolves.toBe(recordOn(1n));

	server.stalls = true;
	server.commit(1n);
	await vi.advanceTimersByTimeAsync(0);
	expect(server.closed).toEqual([1n]);
	// A command run while the Server still stands still finds no record, and the next try waits longer.
	await expect(recordOf(view)).resolves.toBeNull();

	server.stalls = false;
	await vi.advanceTimersByTimeAsync(60_000);
	const lane = server.opened.at(-1) ?? 0n;
	expect(server.closed).not.toContain(lane);
	await expect(recordOf(view)).resolves.toBe(recordOn(lane));

	// What asks for the record right after a loss has the window registered at once.
	server.stalls = true;
	server.commit(lane);
	await vi.advanceTimersByTimeAsync(0);
	server.stalls = false;
	await expect(recordOf(view)).resolves.toBe(recordOn(lane + 1n));

	view.dispose();
	await vi.advanceTimersByTimeAsync(60_000);
	expect(server.opened.at(-1)).toBe(lane + 1n);
});
