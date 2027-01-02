import {
	canChangeWorktreeRepositories,
	findWorktreeRepository,
	readWorktreeRepositories,
	withWorktreeRepository,
	worktreeRepositoryChange,
	type UserSettingsControl,
} from '../../user-settings';
import type { WorkbenchWorktreeDefaults } from '../types/workbench-worktree-form';

/** Saves what a New Branch form was asked to keep as its repositories' own settings. */
export type WorkbenchWorktreeDefaultsKeeper = (
	defaults: readonly WorkbenchWorktreeDefaults[],
) => void;

/** The repositories' other settings, and the other repositories, stay as the file has them by then. */
export function createWorkbenchWorktreeDefaultsKeeper(
	settings: UserSettingsControl | undefined,
	onNotSaved: () => void,
): WorkbenchWorktreeDefaultsKeeper {
	return (defaults) => {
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
		const kept = defaults.reduce<Parameters<typeof withWorktreeRepository>[0]>(
			(list, { repository, ...values }) =>
				withWorktreeRepository(
					list,
					findWorktreeRepository(snapshot, repository)?.root ?? repository,
					values,
				),
			repositories,
		);
		void settings.edit([worktreeRepositoryChange(kept)]).then((result) => {
			if (result.kind !== 'current' && result.kind !== 'edited') onNotSaved();
		});
	};
}
