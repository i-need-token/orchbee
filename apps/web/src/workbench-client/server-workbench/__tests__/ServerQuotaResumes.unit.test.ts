import { parseWorkbenchRequest, type WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';
import { expect, it } from 'vitest';

import {
	fixtureBinding,
	fixturePresentationId,
	oneWorkspaceSnapshot,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { listBoundPresentationIds } from '../listBoundPresentationIds';
import { ServerQuotaResumes } from '../ServerQuotaResumes';

/** The rows of one Presentation's terminal, as the Server's stream brings them. */
function setup(snapshot: WorkbenchSnapshot) {
	let send: (notice: number | null) => void = () => undefined;
	const resumes = new ServerQuotaResumes(
		{
			subscribe: (_mode, request, handlers) => {
				const { requestId } = parseWorkbenchRequest(
					JSON.parse(new TextDecoder().decode(request.subarray(12))),
				);
				send = (notice) =>
					handlers.onFrame('update', answer(snapshot.sessionId, requestId, notice));
				return { close: () => undefined, resnapshot: () => undefined };
			},
		},
		{
			ask: () => Promise.resolve({ kind: 'not-submitted' }),
			onEnded: () => () => undefined,
			snapshot,
			subscribe: () => () => undefined,
		},
	);
	return { receive: (notice: number | null) => send(notice), resumes };
}

function answer(sessionId: string, requestId: string, notice: number | null): Uint8Array {
	const resume = {
		at: 1_800_000_000_000,
		draft: false,
		due: false,
		notice,
		phase: 'waiting',
		prompt: 'continue',
		stop: null,
	};
	const payload = new TextEncoder().encode(
		JSON.stringify({
			kind: 'workbench.panel-agent.result',
			outcome: {
				kind: 'quota-resumes',
				presentations: [
					{
						binding: fixtureBinding(1),
						presentationId: fixturePresentationId(1),
						resume: notice === null ? null : resume,
					},
				],
			},
			protocolVersion: 1,
			requestId,
			sessionId,
		}),
	);
	const record = new Uint8Array(12 + payload.byteLength);
	const view = new DataView(record.buffer);
	record.set([0x4f, 0x42, 0x57, 0x50]);
	view.setUint16(4, 1);
	view.setUint16(6, 36);
	view.setUint32(8, payload.byteLength);
	record.set(payload, 12);
	return record;
}

// A suspended Codex, or one under an open picker, has no row until its notice shows again.
it('keeps a closed line closed for the same notice after a row that said nothing', () => {
	const snapshot = oneWorkspaceSnapshot(1, [snapshotTab(1)]);
	const { receive, resumes } = setup(snapshot);
	const [presentationId] = listBoundPresentationIds(snapshot);
	if (presentationId === undefined) throw new Error('The fixture binds one Presentation.');
	receive(7);
	expect(resumes.getSnapshot(presentationId)).toMatchObject({ hidden: false, notice: 7 });
	resumes.hide(presentationId, 7);
	receive(null);
	expect(resumes.getSnapshot(presentationId)).toBeNull();
	receive(7);
	expect(resumes.getSnapshot(presentationId)).toMatchObject({ hidden: true, notice: 7 });
	receive(8);
	expect(resumes.getSnapshot(presentationId)).toMatchObject({ hidden: false, notice: 8 });
	resumes.dispose();
});
