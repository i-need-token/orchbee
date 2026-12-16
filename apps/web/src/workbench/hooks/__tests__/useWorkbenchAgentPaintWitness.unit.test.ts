// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	createSnapshotRuntime,
	fixturePresentationId,
	oneWorkspaceSnapshot,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import { WorkbenchFloatingAreaModes } from '../../model/WorkbenchFloatingAreaModes';
import { WorkbenchHiddenDockedAreas } from '../../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchAgentSnapshot } from '../../types/workbench-agent-observation';
import { useWorkbenchAgentPaintWitness } from '../useWorkbenchAgentPaintWitness';

const PRESENTATION_ID = fixturePresentationId(1);

function observation(sequence: bigint): WorkbenchAgentSnapshot {
	return {
		complete: true,
		presentations: new Map([
			[PRESENTATION_ID, { agent: 'codex', binding: 'binding', sequence, state: 'idle' }],
		]),
	};
}

/** Holds animation frames until `paint` delivers DOM observers and two frame boundaries. */
function stubFrames(): () => Promise<void> {
	const frames = new Map<number, FrameRequestCallback>();
	let nextFrame = 0;
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		const id = ++nextFrame;
		frames.set(id, callback);
		return id;
	});
	vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
	return async () => {
		await act(async () => {});
		for (let index = 0; index < 2; index += 1) {
			act(() => {
				const pending = [...frames.values()];
				frames.clear();
				for (const callback of pending) callback(index);
			});
		}
	};
}

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe('Workbench Agent paint witness', () => {
	it('witnesses a terminal only once its layer is active and ready', async () => {
		const paint = stubFrames();
		const element = document.createElement('div');
		const layer = document.createElement('div');
		const viewport = document.createElement('div');
		layer.dataset['presentationMode'] = 'incoming';
		viewport.dataset['terminalPresentationId'] = PRESENTATION_ID;
		viewport.dataset['terminalDisplayReady'] = 'true';
		layer.append(viewport);
		element.append(layer);
		document.body.append(element);
		const runtime = createSnapshotRuntime(oneWorkspaceSnapshot(1, [snapshotTab(1)]));
		const modes = new WorkbenchFloatingAreaModes();
		const snapshot = observation(2n);
		const painted = vi.fn<(shown: WorkbenchAgentSnapshot, ids: ReadonlySet<string>) => void>();
		renderHook(() =>
			useWorkbenchAgentPaintWitness(
				snapshot,
				runtime,
				modes,
				new WorkbenchHiddenDockedAreas(),
				{ current: element },
				painted,
			),
		);
		await paint();
		expect(painted).toHaveBeenLastCalledWith(snapshot, new Set());
		layer.dataset['presentationMode'] = 'active';
		await paint();
		expect(painted).toHaveBeenLastCalledWith(snapshot, new Set([PRESENTATION_ID]));
	});
});
