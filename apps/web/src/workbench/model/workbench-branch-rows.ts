import { workbenchMessages, type IntlShape } from '@orchbee/i18n';
import { branchChoices, worktreesShareFolder } from '@orchbee/workbench-client-protocol';

import type { WorkbenchRepositorySurvey } from '../types/workbench-repositories';
import type { WorkbenchBranchOpening } from '../types/workbench-worktrees';
import { nativePath } from '../utils/nativePath';

/** A branch that exists already, as a list names it, with what choosing it does. */
export interface WorkbenchBranchRow {
	/** Tells it from every other row of its survey. */
	readonly id: string;
	/** The branch, or for a checkout on none its path. */
	readonly name: string;
	/** Its files are on disk, in part at least, and no Workspace has them. */
	readonly onDisk: boolean;
	readonly opening: WorkbenchBranchOpening;
	/** The remote that has the branch, where the repository itself does not. */
	readonly remote: string | null;
	/** The repositories it is about; none where only one is in reach. */
	readonly repositories: readonly string[];
}

/**
 * The branches in reach that exist already, in the order every Client lists them: those on disk that
 * no Workspace has first. The same branch of several repositories is one row, which opens them
 * together.
 */
export function workbenchBranchRows(
	survey: WorkbenchRepositorySurvey,
): readonly WorkbenchBranchRow[] {
	const { repositories, source, together } = survey;
	const shared = together && worktreesShareFolder(repositories, source);
	return branchChoices(repositories).flatMap((choice): WorkbenchBranchRow[] => {
		let opening: WorkbenchBranchOpening;
		if (choice.opening.kind === 'create') {
			if (choice.branch === null) return [];
			const { folder } = choice.opening;
			opening = {
				branch: choice.branch,
				kind: 'create',
				onDisk: choice.onDisk,
				...(folder === null ? {} : { path: folder }),
				repositories: choice.opening.repositories.flatMap((index) => {
					const repository = repositories[index];
					return repository === undefined
						? []
						: [{ directory: repository.directory, root: repository.root }];
				}),
				together: shared || (together && folder !== null),
			};
		} else {
			opening = choice.opening;
		}
		const path = choice.opening.kind === 'open' ? choice.opening.path : '';
		return [
			{
				id: JSON.stringify(opening),
				name: choice.branch ?? nativePath(path),
				onDisk: choice.onDisk,
				opening,
				remote: choice.remote,
				repositories:
					repositories.length < 2
						? []
						: choice.repositories.flatMap((index) => repositories[index]?.name ?? []),
			},
		];
	});
}

/**
 * What a list says of the row after its name: where the branch is first, as a narrow list cuts the
 * names of its repositories.
 */
export function branchRowDetails(
	{ opening, remote, repositories }: WorkbenchBranchRow,
	intl: IntlShape,
): readonly string[] {
	return [
		...(opening.kind === 'enter' ? [intl.formatMessage(workbenchMessages.branchOpened)] : []),
		...(remote === null ? [] : [remote]),
		...repositories,
	];
}

/**
 * Whether `text` names the row: any part of its name or its checkout's path, in either case and with
 * either separator.
 */
export function matchesBranchRow({ name, opening }: WorkbenchBranchRow, text: string): boolean {
	const plain = (value: string) => value.toLocaleLowerCase().replaceAll('\\', '/');
	const wanted = plain(text.trim());
	return (
		plain(name).includes(wanted) ||
		(opening.kind === 'open' && plain(opening.path).includes(wanted))
	);
}
