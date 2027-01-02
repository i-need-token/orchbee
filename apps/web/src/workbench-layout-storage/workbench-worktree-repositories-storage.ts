import { z } from 'zod';

import type { WorkbenchLayoutStorage } from './workbench-layout-storage';

/**
 * Which repositories a person made a new branch in together, so that the next one starts with the
 * same. A repository is known by the folder of its Git database and found again by its main checkout.
 * Losing the record only has the form start with the repository the person stands in.
 */
const WORKBENCH_WORKTREE_REPOSITORIES_STORAGE_KEY = 'orchbee:workbench:worktree-repositories:v1';
/** The sets the record keeps, the latest first. */
const MAXIMUM_STORED_SETS = 30;
/** As many as one creation takes. */
const MAXIMUM_SET_REPOSITORIES = 16;
const MAXIMUM_PATH_LENGTH = 4096;

const StoredPathSchema = z.string().min(1).max(MAXIMUM_PATH_LENGTH);
const StoredWorktreeRepositoriesSchema = z.strictObject({
	sets: z
		.array(
			z
				.array(z.strictObject({ commonDirectory: StoredPathSchema, root: StoredPathSchema }))
				.min(1)
				.max(MAXIMUM_SET_REPOSITORIES),
		)
		.max(MAXIMUM_STORED_SETS),
});

/** Repositories that a person made a branch in together. */
export type WorkbenchWorktreeRepositorySet = readonly {
	/** The folder of its Git database. */
	readonly commonDirectory: string;
	/** Its main checkout. */
	readonly root: string;
}[];

/** The sets this device keeps, the latest first. */
export function readWorkbenchWorktreeRepositories(
	storage: WorkbenchLayoutStorage | undefined,
): readonly WorkbenchWorktreeRepositorySet[] {
	try {
		const serializedValue = storage?.getItem(WORKBENCH_WORKTREE_REPOSITORIES_STORAGE_KEY) ?? null;
		if (serializedValue === null) return [];
		const result = StoredWorktreeRepositoriesSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data.sets : [];
	} catch {
		return [];
	}
}

/** Keeps `repositories` as the latest set. */
export function writeWorkbenchWorktreeRepositories(
	storage: WorkbenchLayoutStorage | undefined,
	repositories: WorkbenchWorktreeRepositorySet,
): void {
	if (storage === undefined) return;
	const keys = (set: WorkbenchWorktreeRepositorySet): string =>
		JSON.stringify(set.map(({ commonDirectory }) => commonDirectory).sort());
	const latest = keys(repositories);
	const others = readWorkbenchWorktreeRepositories(storage).filter((set) => keys(set) !== latest);
	const result = StoredWorktreeRepositoriesSchema.safeParse({
		sets: [repositories, ...others].slice(0, MAXIMUM_STORED_SETS),
	});
	if (!result.success) return;
	try {
		storage.setItem(WORKBENCH_WORKTREE_REPOSITORIES_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local layout persistence is best effort and must not block the interface.
	}
}
