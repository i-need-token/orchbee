import {
	worktreePathForDirectory,
	type SettingChange,
	type SettingsSnapshot,
} from '@orchbee/workbench-client-protocol';

import { isSettingSet, readSetting } from './user-settings-control';

/**
 * The `worktrees.path` rule in force as the file states it: its own value, else the rule the
 * earlier `worktrees.directory` stands for, else the default. Null until the Server publishes it.
 */
export function readWorktreePath(snapshot: SettingsSnapshot | null): string | null {
	if (snapshot === null || !Object.hasOwn(snapshot.values, 'worktrees.path')) return null;
	const path = readSetting(snapshot, 'worktrees.path');
	if (isSettingSet(snapshot, 'worktrees.path')) return path;
	const directory = readSetting(snapshot, 'worktrees.directory');
	return (
		(directory === null ? null : worktreePathForDirectory(directory, snapshot.filePath)) ?? path
	);
}

/** Whether the file sets the location, by `worktrees.path` or the earlier `worktrees.directory`. */
export function isWorktreePathSet(snapshot: SettingsSnapshot | null): boolean {
	return isSettingSet(snapshot, 'worktrees.path') || isSettingSet(snapshot, 'worktrees.directory');
}

/**
 * The one edit that makes `pattern` the location, or restores the default for null: the earlier
 * `worktrees.directory` goes with it, so the file never holds two answers.
 */
export function worktreePathChanges(
	snapshot: SettingsSnapshot | null,
	pattern: string | null,
): readonly SettingChange[] {
	return [
		pattern === null
			? { key: 'worktrees.path', restore: true }
			: { key: 'worktrees.path', value: pattern },
		...(isSettingSet(snapshot, 'worktrees.directory')
			? [{ key: 'worktrees.directory', restore: true } as const]
			: []),
	];
}
