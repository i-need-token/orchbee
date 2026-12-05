import {
	BUILT_IN_USER_LAUNCH_PROFILE_ID,
	SETTING_KEYS,
	SettingsSnapshotSchema,
	settingDefault,
	type SettingChange,
	type SettingEntries,
	type SettingKey,
	type SettingsPlatform,
	type SettingsSnapshot,
	type SettingValues,
} from '@orchbee/workbench-client-protocol';

import {
	settingChange,
	type UserSettingsControl,
	type UserSettingsResult,
	type UserSettingsState,
} from '../user-settings';

function isSettingKey(key: string): key is SettingKey {
	return SETTING_KEYS.some((candidate) => candidate === key);
}

function isEntries(value: unknown): value is SettingEntries {
	return Array.isArray(value);
}

/**
 * The demo's settings, held in this page alone: Settings changes them at once and nothing keeps them
 * past the visit. There is no settings file, so nothing is refused and launch profiles stay built in.
 */
export function createDemoUserSettings(
	initial: Partial<SettingValues>,
	platform: SettingsPlatform,
): UserSettingsControl {
	const listeners = new Set<() => void>();
	const values: Record<string, SettingsSnapshot['values'][string]> = {};
	for (const key of SETTING_KEYS) values[key] = settingDefault(key);
	const set = new Set<string>();
	for (const [key, value] of Object.entries(initial)) {
		if (value === undefined || !isSettingKey(key)) continue;
		values[key] = value;
		set.add(key);
	}
	let snapshot = SettingsSnapshotSchema.parse({
		diagnostics: { items: [], omittedCount: 0 },
		file: { status: 'ok' },
		filePath: null,
		launchProfiles: {
			defaultProfileId: BUILT_IN_USER_LAUNCH_PROFILE_ID,
			profiles: [
				{
					command: { kind: 'system-shell', login: false },
					id: BUILT_IN_USER_LAUNCH_PROFILE_ID,
					name: null,
				},
			],
			version: 1,
		},
		platform,
		revision: '1',
		set: [...set].sort(),
		values,
	});
	let state: UserSettingsState = { available: true, failure: null, pending: false, snapshot };
	const publish = (next: UserSettingsState): void => {
		state = next;
		for (const listener of new Set(listeners)) listener();
	};
	const edit = async (changes: readonly SettingChange[]): Promise<UserSettingsResult> => {
		publish({ ...state, failure: null, pending: true });
		// As through a Server, the edit settles after the snapshot that carries it arrives.
		await Promise.resolve();
		const nextValues = { ...snapshot.values };
		const nextSet = new Set(snapshot.set);
		for (const change of changes) {
			if ('restore' in change) {
				nextSet.delete(change.key);
				if (isSettingKey(change.key)) nextValues[change.key] = settingDefault(change.key);
			} else if (!isEntries(change.value)) {
				nextSet.add(change.key);
				nextValues[change.key] = change.value;
			}
		}
		snapshot = SettingsSnapshotSchema.parse({
			...snapshot,
			revision: (BigInt(snapshot.revision) + 1n).toString(),
			set: [...nextSet].sort(),
			values: nextValues,
		});
		publish({ ...state, failure: null, pending: false, snapshot });
		return { changed: true, kind: 'edited', snapshot };
	};
	return {
		edit,
		getSnapshot: () => state,
		refresh: () => Promise.resolve({ kind: 'current', snapshot }),
		restore: (keys) => edit(keys.map((key) => ({ key, restore: true }))),
		set: (key, value) => edit([settingChange(key, value)]),
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	};
}
