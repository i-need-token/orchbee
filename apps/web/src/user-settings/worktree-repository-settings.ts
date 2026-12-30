import {
	sameDirectorySpelling,
	type SettingChange,
	type SettingsSnapshot,
	type WorktreeRepositorySettings,
} from '@orchbee/workbench-client-protocol';

import { isSettingSet } from './user-settings-control';

/** The structured key that holds each repository's Worktree settings. */
export const WORKTREE_REPOSITORIES_KEY = 'worktrees.repositories';

/**
 * The repositories with Worktree settings of their own, in the file's order. Null where the Session
 * does not say, as one whose handshake answer lacks `worktree-repositories` does not.
 */
export function readWorktreeRepositories(
	snapshot: SettingsSnapshot | null,
): readonly WorktreeRepositorySettings[] | null {
	return snapshot?.worktreeRepositories ?? null;
}

/**
 * Whether the reader refuses the file's list, so the snapshot names none of what it holds. Saving a
 * list then would drop the entries the file still has. The refusal can be among the diagnostics a
 * snapshot has no room for, so a list that is set and came back empty then counts as refused too.
 */
export function areWorktreeRepositoriesRefused(snapshot: SettingsSnapshot | null): boolean {
	if (snapshot === null) return false;
	const { items, omittedCount } = snapshot.diagnostics;
	return (
		items.some(
			({ disposition, field }) =>
				field === WORKTREE_REPOSITORIES_KEY && disposition === 'defaulted',
		) ||
		(omittedCount > 0 &&
			isSettingSet(snapshot, WORKTREE_REPOSITORIES_KEY) &&
			readWorktreeRepositories(snapshot)?.length === 0)
	);
}

/** The settings of the repository whose main checkout is `repositoryRoot`, as the Server finds them. */
export function findWorktreeRepository(
	snapshot: SettingsSnapshot | null,
	repositoryRoot: string,
): WorktreeRepositorySettings | undefined {
	return readWorktreeRepositories(snapshot)?.find((repository) =>
		sameDirectorySpelling(repository.directory, repositoryRoot),
	);
}

/**
 * The edit that makes `repositories` the file's list. Each entry holds only what the person set: an
 * Orchbee that does not know `path` refuses the whole list while an entry has one.
 */
export function worktreeRepositoryChange(
	repositories: readonly Omit<WorktreeRepositorySettings, 'directory'>[],
): SettingChange {
	if (repositories.length === 0) return { key: WORKTREE_REPOSITORIES_KEY, restore: true };
	return {
		key: WORKTREE_REPOSITORIES_KEY,
		value: repositories.map(({ afterCreate, base, path, root }) => ({
			root,
			...(base === undefined ? {} : { base }),
			...(path === undefined ? {} : { path }),
			...(afterCreate.length === 0 ? {} : { after_create: [...afterCreate] }),
		})),
	};
}
