import {
	canChangeWorktreeRepositories,
	findWorktreeRepository,
	readWorktreeRepositories,
	withWorktreeRepository,
	worktreeRepositoryChange,
	type UserSettingsControl,
} from '../../user-settings';
import type { WorkbenchWorktreeDefaults } from '../types/workbench-worktree-form';

/** Saves what a New Worktree form was asked to keep as its repository's own settings. */
export type WorkbenchWorktreeDefaultsKeeper = (defaults: WorkbenchWorktreeDefaults) => void;

/** The repository's other settings, and the other repositories, stay as the file has them by then. */
export function createWorkbenchWorktreeDefaultsKeeper(
	settings: UserSettingsControl | undefined,
	onNotSaved: () => void,
): WorkbenchWorktreeDefaultsKeeper {
	return ({ repository, ...values }) => {
		const snapshot = settings?.getSnapshot().snapshot ?? null;
		const repositories = readWorktreeRepositories(snapshot);
		if (
			settings === undefined ||
			repositories === null ||
			!canChangeWorktreeRepositories(snapshot)
		) {
			onNotSaved();
			return;
		}
		const root = findWorktreeRepository(snapshot, repository)?.root ?? repository;
		void settings
			.edit([worktreeRepositoryChange(withWorktreeRepository(repositories, root, values))])
			.then((result) => {
				if (result.kind !== 'current' && result.kind !== 'edited') onNotSaved();
			});
	};
}
