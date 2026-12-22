import { describe, expect, it } from 'vitest';
import { terminalPresentationId } from '@orchbee/workbench-client-protocol';

import { fixturePresentationId } from '../../../__tests__/server-workbench-snapshot';
import {
	readWorkbenchFocusRecovery,
	readWorkbenchSessionView,
	writeWorkbenchFocusRecovery,
	writeWorkbenchSessionView,
	type WorkbenchFocusRecoveryStorage,
	type WorkbenchSessionView,
} from '../workbench-focus-recovery-storage';

const SESSION = 'work';
const presentationId = terminalPresentationId(fixturePresentationId(2));
const otherPresentationId = terminalPresentationId(fixturePresentationId(3));
const VIEW: WorkbenchSessionView = {
	areas: [{ panelId: 'panel', tabId: 'tab', terminalContextId: 'area' }],
	focusedAreas: ['area'],
	workspaceId: 'workspace',
};

describe('Workbench focus recovery storage', () => {
	it('keeps one terminal and one view for each Session, whatever its letter case', () => {
		const { storage } = createMemoryStorage();
		expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
		expect(readWorkbenchSessionView(storage, SESSION)).toBeNull();
		expect(writeWorkbenchFocusRecovery(storage, SESSION, presentationId)).toBe(true);
		expect(writeWorkbenchFocusRecovery(storage, 'default', otherPresentationId)).toBe(true);
		expect(writeWorkbenchSessionView(storage, SESSION, VIEW)).toBe(true);
		expect(writeWorkbenchSessionView(storage, 'default', { ...VIEW, areas: [] })).toBe(true);
		expect(readWorkbenchFocusRecovery(storage, 'WORK')).toBe(presentationId);
		expect(readWorkbenchFocusRecovery(storage, 'default')).toBe(otherPresentationId);
		expect(readWorkbenchSessionView(storage, 'WORK')).toMatchObject(VIEW);

		expect(writeWorkbenchFocusRecovery(storage, 'Work', null)).toBe(true);
		expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
		expect(readWorkbenchFocusRecovery(storage, 'default')).toBe(otherPresentationId);
	});

	it('keeps the most recently written Sessions within the bound its readers accept', () => {
		const { storage } = createMemoryStorage();
		for (let index = 0; index < 100; index += 1) {
			writeWorkbenchFocusRecovery(storage, `session-${index}`, presentationId);
			writeWorkbenchSessionView(storage, `session-${index}`, VIEW);
		}
		expect(readWorkbenchFocusRecovery(storage, 'session-99')).toBe(presentationId);
		expect(readWorkbenchFocusRecovery(storage, 'session-0')).toBeNull();
		expect(readWorkbenchSessionView(storage, 'session-99')).toMatchObject(VIEW);
		expect(readWorkbenchSessionView(storage, 'session-0')).toBeNull();
	});

	it('reads none from malformed or unavailable storage and isolates a refused write', () => {
		const { storage, values } = createMemoryStorage();
		writeWorkbenchFocusRecovery(storage, SESSION, presentationId);
		writeWorkbenchSessionView(storage, SESSION, VIEW);
		for (const value of [
			'{',
			JSON.stringify({
				sessions: [{ ...VIEW, name: SESSION, presentationId, terminalId: 'forbidden' }],
			}),
		]) {
			for (const key of values.keys()) values.set(key, value);
			expect(readWorkbenchFocusRecovery(storage, SESSION)).toBeNull();
			expect(readWorkbenchSessionView(storage, SESSION)).toBeNull();
		}
		const refusing: WorkbenchFocusRecoveryStorage = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('quota');
			},
		};
		expect(readWorkbenchFocusRecovery(refusing, SESSION)).toBeNull();
		expect(readWorkbenchSessionView(refusing, SESSION)).toBeNull();
		expect(writeWorkbenchFocusRecovery(refusing, SESSION, otherPresentationId)).toBe(false);
		expect(writeWorkbenchSessionView(refusing, SESSION, VIEW)).toBe(false);
	});
});

function createMemoryStorage(): {
	readonly storage: WorkbenchFocusRecoveryStorage;
	readonly values: Map<string, string>;
} {
	const values = new Map<string, string>();
	return {
		storage: {
			getItem: (key) => values.get(key) ?? null,
			setItem: (key, value) => values.set(key, value),
		},
		values,
	};
}
