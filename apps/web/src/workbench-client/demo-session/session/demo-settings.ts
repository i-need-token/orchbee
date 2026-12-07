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

function isSettingKey(key: string): key is SettingKey {
	return SETTING_KEYS.some((candidate) => candidate === key);
}

function isEntries(value: unknown): value is SettingEntries {
	return Array.isArray(value);
}

/**
 * Settings as a fresh visit has them: every default, with `initial` set over them. There is no
 * settings file, so launch profiles stay built in.
 */
export function demoSettingsSnapshot(
	initial: Partial<SettingValues>,
	platform: SettingsPlatform,
): SettingsSnapshot {
	const values: Record<string, SettingsSnapshot['values'][string]> = {};
	for (const key of SETTING_KEYS) values[key] = settingDefault(key);
	const set = new Set<string>();
	for (const [key, value] of Object.entries(initial)) {
		if (value === undefined || !isSettingKey(key)) continue;
		values[key] = value;
		set.add(key);
	}
	return SettingsSnapshotSchema.parse({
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
}

/** `snapshot` with `changes` made one revision later, as an edit through the Server makes them. */
export function editDemoSettings(
	snapshot: SettingsSnapshot,
	changes: readonly SettingChange[],
): SettingsSnapshot {
	const values = { ...snapshot.values };
	const set = new Set(snapshot.set);
	for (const change of changes) {
		if ('restore' in change) {
			set.delete(change.key);
			if (isSettingKey(change.key)) values[change.key] = settingDefault(change.key);
		} else if (!isEntries(change.value)) {
			set.add(change.key);
			values[change.key] = change.value;
		}
	}
	return SettingsSnapshotSchema.parse({
		...snapshot,
		revision: (BigInt(snapshot.revision) + 1n).toString(),
		set: [...set].sort(),
		values,
	});
}
