import {
	sameDirectorySpelling,
	type SettingChange,
	type SettingsSnapshot,
	type WorktreeRepositorySettings,
} from '@orchbee/workbench-client-protocol';

import { isSettingSet } from './user-settings-control';

/** The structured key that holds each repository's Worktree settings. */
export const WORKTREE_REPOSITORIES_KEY = 'worktrees.repositories';

/** A repository as the file's list holds it; the Server resolves the folder its root names. */
export type WorktreeRepositoryEntry = Omit<WorktreeRepositorySettings, 'base' | 'directory'> & {
	readonly base?: string | undefined;
};

/**
 * The repositories with Worktree settings of their own, in the file's order. Null while the Server
 * does not name them, as one without `worktree-repositories` never does.
 */
export function readWorktreeRepositories(
	snapshot: SettingsSnapshot | null,
): readonly WorktreeRepositorySettings[] | null {
	return snapshot?.worktreeRepositories ?? null;
}

/**
 * Whether the reader refuses the file's list for a mistake in it, which then comes back empty. Saving
 * one would drop what the file says. A list the file leaves empty has no mistake.
 */
export function areWorktreeRepositoriesRefused(snapshot: SettingsSnapshot | null): boolean {
	if (snapshot === null || readWorktreeRepositories(snapshot)?.length !== 0) return false;
	const { items, omittedCount } = snapshot.diagnostics;
	return (
		isSettingSet(snapshot, WORKTREE_REPOSITORIES_KEY) &&
		(omittedCount > 0 || items.some(({ field }) => field === WORKTREE_REPOSITORIES_KEY))
	);
}

/** The settings of the repository whose main checkout is `repositoryRoot`, as the Server finds them. */
export function findWorktreeRepository(
	snapshot: SettingsSnapshot | null,
	repositoryRoot: string | null,
): WorktreeRepositorySettings | undefined {
	if (repositoryRoot === null) return undefined;
	return readWorktreeRepositories(snapshot)?.find((repository) =>
		sameDirectorySpelling(repository.directory, repositoryRoot),
	);
}

/**
 * The edit that makes `repositories` the file's list. An entry holds only what the person set,
 * because an Orchbee that does not know `path` ignores the whole list while one has it.
 */
export function worktreeRepositoryChange(
	repositories: readonly WorktreeRepositoryEntry[],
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
