import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';
import { describe, expect, it } from 'vitest';

import {
	fixtureBinding,
	fixturePresentationId,
	oneWorkspaceSnapshot,
	snapshotPanel,
	snapshotPresentation,
	snapshotTab,
} from '../../../__tests__/server-workbench-snapshot';
import type {
	ServerTerminalBinding,
	ServerTerminalLastLineListener,
} from '../../server-connection';
import { ServerTerminalLastLines } from '../ServerTerminalLastLines';

/** Terminals 1 to 5, one in each Tab; `moved` shows terminal 9 in Presentation 1 instead. */
function fiveTerminals(revision: number, moved = false): WorkbenchSnapshot {
	return oneWorkspaceSnapshot(
		revision,
		[1, 2, 3, 4, 5].map((sequence) =>
			snapshotTab(
				sequence,
				snapshotPanel(
					sequence,
					snapshotPresentation(sequence, {
						binding: fixtureBinding(moved && sequence === 1 ? 9 : sequence),
					}),
				),
			),
		),
	);
}

class PublishingSession {
	snapshot: WorkbenchSnapshot;
	readonly #listeners = new Set<(snapshot: WorkbenchSnapshot) => void>();

	constructor(snapshot: WorkbenchSnapshot) {
		this.snapshot = snapshot;
	}

	publish(snapshot: WorkbenchSnapshot): void {
		this.snapshot = snapshot;
		for (const listener of this.#listeners) listener(snapshot);
	}

	subscribe(listener: (snapshot: WorkbenchSnapshot) => void): () => void {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}
}

interface Viewer {
	readonly listener: ServerTerminalLastLineListener;
	stopped: boolean;
	readonly terminal: number;
}

function setup() {
	const session = new PublishingSession(fiveTerminals(1));
	const viewers: Viewer[] = [];
	const lastLines = new ServerTerminalLastLines(
		session,
		(binding: ServerTerminalBinding, listener) => {
			const terminal = Number.parseInt(binding.terminalId, 16) - 0x900;
			const viewer: Viewer = { listener, stopped: false, terminal };
			viewers.push(viewer);
			return () => {
				viewer.stopped = true;
			};
		},
	);
	const following = (): number[] =>
		viewers.filter(({ stopped }) => !stopped).map(({ terminal }) => terminal);
	return { following, lastLines, session, viewers };
}

describe('server terminal last lines', () => {
	it('reads at most four terminals at a time, the earliest watched first', () => {
		const { following, lastLines, viewers } = setup();
		let heard = 0;
		const stops = [1, 2, 3, 4, 5].map((sequence) =>
			lastLines.watch(fixturePresentationId(sequence), () => {
				heard += 1;
			}),
		);
		expect(following()).toEqual([1, 2, 3, 4]);
		expect(lastLines.read(fixturePresentationId(5))).toBeNull();

		stops[1]?.();
		expect(following()).toEqual([1, 3, 4, 5]);
		viewers.find(({ terminal }) => terminal === 5)?.listener.line({ end: 1, text: '$ make' });
		expect(lastLines.read(fixturePresentationId(5))?.text).toBe('$ make');
		expect(heard).toBe(1);

		for (const stop of stops) stop();
		expect(following()).toEqual([]);
	});

	it('keeps a refused viewer while watched, and reads a terminal shown instead again', () => {
		const { following, lastLines, session, viewers } = setup();
		lastLines.watch(fixturePresentationId(1), () => undefined);
		viewers[0]?.listener.line({ end: 1, text: 'last' });
		viewers[0]?.listener.ended();

		session.publish(fiveTerminals(2));
		expect(viewers.map(({ terminal }) => terminal)).toEqual([1]);
		expect(lastLines.read(fixturePresentationId(1))?.text).toBe('last');

		session.publish(fiveTerminals(3, true));
		expect(following()).toEqual([9]);
		expect(lastLines.read(fixturePresentationId(1))).toBeNull();
	});
});
