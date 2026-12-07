import type {
	SettingChange,
	SettingsPlatform,
	SettingValues,
} from '@orchbee/workbench-client-protocol';

import {
	settingChange,
	type UserSettingsControl,
	type UserSettingsResult,
	type UserSettingsState,
} from '../user-settings';
import {
	demoSettingsSnapshot,
	editDemoSettings,
	type DemoSessionSettings,
} from '../workbench-client';

/** The demo's settings as the Workbench reads them, and as the Session's other windows do. */
interface DemoUserSettings extends UserSettingsControl {
	/** The same settings as the terminal interface reads and edits them, which settle at once. */
	readonly session: DemoSessionSettings;
}

/**
 * The demo's settings, held in this page alone: Settings changes them at once and nothing keeps them
 * past the visit. There is no settings file, so nothing is refused and launch profiles stay built in.
 */
export function createDemoUserSettings(
	initial: Partial<SettingValues>,
	platform: SettingsPlatform,
): DemoUserSettings {
	const listeners = new Set<() => void>();
	let snapshot = demoSettingsSnapshot(initial, platform);
	let state: UserSettingsState = { available: true, failure: null, pending: false, snapshot };
	const publish = (next: UserSettingsState): void => {
		state = next;
		for (const listener of new Set(listeners)) listener();
	};
	const edit = async (changes: readonly SettingChange[]): Promise<UserSettingsResult> => {
		publish({ ...state, failure: null, pending: true });
		// As through a Server, the edit settles after the snapshot that carries it arrives.
		await Promise.resolve();
		snapshot = editDemoSettings(snapshot, changes);
		publish({ ...state, failure: null, pending: false, snapshot });
		return { changed: true, kind: 'edited', snapshot };
	};
	const subscribe = (listener: () => void): (() => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	};
	return {
		edit,
		getSnapshot: () => state,
		refresh: () => Promise.resolve({ kind: 'current', snapshot }),
		restore: (keys) => edit(keys.map((key) => ({ key, restore: true }))),
		session: {
			current: () => snapshot,
			edit: (changes) => {
				snapshot = editDemoSettings(snapshot, changes);
				publish({ ...state, snapshot });
				return snapshot;
			},
			subscribe,
		},
		set: (key, value) => edit([settingChange(key, value)]),
		subscribe,
	};
}
