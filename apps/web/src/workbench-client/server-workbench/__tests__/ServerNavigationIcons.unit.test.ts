import { parseWorkbenchResponse, type WorkbenchRequest } from '@orchbee/workbench-client-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
	WorkbenchNavigationIconRefusal,
	WorkbenchNavigationIconTarget,
} from '../../../workbench';
import type { ServerConnection } from '../../server-connection';
import { ServerNavigationIcons } from '../ServerNavigationIcons';
import type { ServerWorkbenchAnswer, ServerWorkbenchSession } from '../ServerWorkbenchSession';

const hex = (value: number): string => value.toString(16).padStart(32, '0');
const SESSION = hex(0x1);
const WORKSPACE = hex(0x11);
const TARGET: WorkbenchNavigationIconTarget = { kind: 'workspace', workspaceId: WORKSPACE };

/** One OBWP record of the icons' answer. */
function record(payload: unknown): Uint8Array {
	const body = new TextEncoder().encode(JSON.stringify(payload));
	const frame = new Uint8Array(12 + body.byteLength);
	const view = new DataView(frame.buffer);
	frame.set([0x4f, 0x42, 0x57, 0x50]);
	view.setUint16(4, 1);
	view.setUint16(6, 98);
	view.setUint32(8, body.byteLength);
	frame.set(body, 12);
	return frame;
}

function requestIdOf(request: Uint8Array): string {
	const payload: unknown = JSON.parse(new TextDecoder().decode(request.subarray(12)));
	if (
		typeof payload !== 'object' ||
		payload === null ||
		!('requestId' in payload) ||
		typeof payload.requestId !== 'string'
	) {
		throw new Error('The request names no identifier.');
	}
	return payload.requestId;
}

type ChooseRequest = Extract<WorkbenchRequest, { readonly kind: 'workbench.navigation-icons' }>;

/** A window's follower of a Server that answers when the test says so. */
function follow() {
	type Handlers = Parameters<ServerConnection['subscribe']>[2];
	const streams: { readonly handlers: Handlers; readonly requestId: string }[] = [];
	const asked: {
		readonly answer: (answer: ServerWorkbenchAnswer) => void;
		readonly request: ChooseRequest;
	}[] = [];
	const connection: Pick<ServerConnection, 'subscribe'> = {
		subscribe: (_mode, request, handlers) => {
			streams.push({ handlers, requestId: requestIdOf(request) });
			return { close: () => undefined, resnapshot: () => undefined };
		},
	};
	const session: Pick<ServerWorkbenchSession, 'ask'> = {
		ask: (request) =>
			new Promise((resolve) => {
				if (request.kind !== 'workbench.navigation-icons') throw new Error('Another request.');
				asked.push({ answer: resolve, request });
			}),
	};
	const icons = new ServerNavigationIcons({ connection, session, sessionId: SESSION });
	const refusals: WorkbenchNavigationIconRefusal['reason'][] = [];
	icons.subscribeToRefusals((refusal) => refusals.push(refusal.reason));
	return {
		asked,
		icons,
		refusals,
		/** The Session's stream publishes `choice` for the Workspace at `revision`. */
		publish(revision: number, choice: unknown): void {
			const [stream] = streams;
			if (stream === undefined) throw new Error('No stream is open.');
			stream.handlers.onFrame(
				'snapshot',
				record({
					kind: 'workbench.navigation-icons.result',
					outcome: {
						icons: {
							projects: [],
							revision: String(revision),
							workspaces: choice === null ? [] : [{ choice, workspaceId: WORKSPACE }],
						},
						kind: 'current',
					},
					protocolVersion: 1,
					requestId: stream.requestId,
					sessionId: SESSION,
				}),
			);
		},
		/** The Server answers the request sent as number `index` with `outcome`. */
		async answer(index: number, outcome: unknown): Promise<void> {
			const sent = asked[index];
			if (sent === undefined) throw new Error('No such request was sent.');
			sent.answer({
				kind: 'answered',
				response: parseWorkbenchResponse({
					kind: 'workbench.navigation-icons.result',
					outcome,
					protocolVersion: 1,
					requestId: sent.request.requestId,
					sessionId: SESSION,
				}),
			});
			await vi.advanceTimersByTimeAsync(0);
		},
		shown: () => icons.getSnapshot().workspaces[WORKSPACE] ?? null,
	};
}

function chosen(request: ChooseRequest): unknown {
	return request.action.kind === 'choose' ? request.action.choice : undefined;
}

describe('ServerNavigationIcons', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows a choice at once and until the stream reaches the revision that holds it', async () => {
		const client = follow();
		client.publish(1, { color: '#111111' });
		client.icons.choose(TARGET, { color: '#222222' });
		expect(client.shown()).toEqual({ color: '#222222' });

		// An earlier revision that arrives meanwhile does not bring the earlier icon back.
		client.publish(2, { color: '#111111' });
		await client.answer(0, { kind: 'chosen', revision: '3' });
		expect(client.shown()).toEqual({ color: '#222222' });

		// From the revision that holds the choice on, the icon shows what the Session keeps.
		client.publish(4, { color: '#333333' });
		expect(client.shown()).toEqual({ color: '#333333' });
		expect(client.refusals).toEqual([]);
	});

	it('sends the newest choice of a dragged color, one request at a time', async () => {
		const client = follow();
		for (const color of ['#000001', '#000002', '#000003', '#000004']) {
			client.icons.choose(TARGET, { color });
		}
		expect(client.asked.map(({ request }) => chosen(request))).toEqual([{ color: '#000001' }]);
		expect(client.shown()).toEqual({ color: '#000004' });

		await client.answer(0, { kind: 'chosen', revision: '2' });
		await vi.advanceTimersByTimeAsync(1_000);
		expect(client.asked.map(({ request }) => chosen(request))).toEqual([
			{ color: '#000001' },
			{ color: '#000004' },
		]);
		// The first answer was for a choice the person has left behind.
		client.publish(2, { color: '#000001' });
		expect(client.shown()).toEqual({ color: '#000004' });
	});

	it('returns a refused choice to what the Session keeps and says why', async () => {
		const client = follow();
		client.publish(1, { color: '#111111' });
		client.icons.choose(TARGET, { color: '#222222' });
		await client.answer(0, { kind: 'failed', reason: 'full' });
		expect(client.shown()).toEqual({ color: '#111111' });
		expect(client.refusals).toEqual(['images-full']);

		// A Workspace that is gone has no row left to speak about.
		client.icons.choose(TARGET, null);
		expect(client.shown()).toBeNull();
		await vi.advanceTimersByTimeAsync(1_000);
		await client.answer(1, { kind: 'failed', reason: 'not-found' });
		expect(client.shown()).toEqual({ color: '#111111' });
		expect(client.refusals).toEqual(['images-full']);
	});

	it('leaves out a symbol this build has no drawing for', () => {
		const client = follow();
		client.publish(1, {
			color: '#111111',
			picture: { kind: 'symbol', symbol: 'a-symbol-of-a-later-release' },
		});
		expect(client.shown()).toEqual({ color: '#111111' });
	});
});
