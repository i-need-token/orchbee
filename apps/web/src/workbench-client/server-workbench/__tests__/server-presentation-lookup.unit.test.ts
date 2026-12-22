import { describe, expect, it } from 'vitest';

import {
	fixtureContextId,
	fixtureId,
	fixturePresentationId,
	snapshotContext,
	snapshotDirectory,
	snapshotTab,
	snapshotWorkspace,
	workbenchSnapshot,
} from '../../../__tests__/server-workbench-snapshot';
import {
	countServerMachineTerminals,
	findServerPresentationPlacement,
} from '../server-presentation-lookup';

const MACHINE = fixtureId(0xc01);

describe('the machine of a terminal', () => {
	it("is its Workspace's in every Area, docked and floating", () => {
		const tabs = (sequence: number) => ({
			kind: 'tabs',
			terminalContextId: fixtureContextId(sequence),
		});
		const split = (sequence: number, first: object, second: object) => ({
			children: [
				{ node: first, slotId: fixtureId(0xd00 + sequence) },
				{ node: second, slotId: fixtureId(0xd10 + sequence) },
			],
			kind: 'split',
			orientation: 'horizontal',
			splitId: fixtureId(0xd20 + sequence),
		});
		const fileBar = { areaId: fixtureId(0xd30), kind: 'file-bar' };
		const snapshot = workbenchSnapshot(
			1,
			{
				directories: [{ ...snapshotDirectory(1), machine: MACHINE }],
				workspaces: [
					snapshotWorkspace(1, {
						layout: {
							floating: [tabs(3)],
							root: split(1, tabs(1), split(2, tabs(2), fileBar)),
						},
					}),
				],
			},
			[1, 2, 3].map((sequence) => snapshotContext(sequence, [snapshotTab(sequence)])),
		);

		for (const sequence of [1, 2, 3]) {
			const presentation = fixturePresentationId(sequence);
			expect(findServerPresentationPlacement(snapshot, presentation)).toBe(MACHINE);
		}
		expect(countServerMachineTerminals(snapshot, MACHINE, undefined).terminals).toBe(3);
	});
});
