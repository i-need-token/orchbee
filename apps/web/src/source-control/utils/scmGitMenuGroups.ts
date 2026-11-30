import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { GitRepositorySummary } from '../../file-session';
import type { ScmGitCommandKind } from '../model/scm-git-command';
import type { ScmGitCommands } from '../actions/scmGitActions';
import { SCM_GIT_MENU } from '../model/scm-git-menu';
import { scmCheckoutItem, scmRepositoryNames, scmSyncItem } from '../model/scm-repository-row';
import type { SourceControlState } from '../model/SourceControlModel';
import type {
	SourceControlMenuCommand,
	SourceControlMenuGroup,
} from '../types/source-control-menu';
import type {
	SourceControlPickEntry,
	SourceControlQuickInput,
} from '../types/source-control-ports';
import { scmSyncLabelText } from './scmSyncLabelText';

interface ScmGitMenuOptions {
	readonly gitCommands: ScmGitCommands;
	readonly intl: IntlShape;
	readonly quickInput: SourceControlQuickInput;
	/** The repositories the menu is for. */
	readonly repositories: readonly GitRepositorySummary[];
	readonly state: SourceControlState;
}

/**
 * VS Code's repository picker for a Git command: each repository by name, described by its branch
 * and sync labels; null when dismissed. A single repository needs no question.
 */
async function chooseRepository(
	summaries: readonly GitRepositorySummary[],
	{ intl, quickInput, state }: ScmGitMenuOptions,
): Promise<string | null> {
	const [first, ...others] = summaries;
	if (first === undefined) return null;
	if (others.length === 0) return first.repository;
	const names = scmRepositoryNames(
		summaries.map(({ repository }) => repository),
		state.rules?.separator ?? '/',
		state.root?.state === 'present' ? state.root.path : null,
	);
	const entries = summaries.map((summary): SourceControlPickEntry<string> => {
		const { repository } = summary;
		const sync = scmSyncItem(summary, state.remotes.get(repository) ?? [], 'none');
		const labels = [
			scmCheckoutItem(summary, 'none').label,
			scmSyncLabelText(intl, sync?.label ?? null),
		];
		return {
			description: labels.filter((label) => label !== null && label !== '').join(' ') || undefined,
			id: repository,
			kind: 'item',
			label: names.get(repository)?.name ?? repository,
			value: repository,
		};
	});
	const outcome = await quickInput.pick({
		entries,
		placeholder: intl.formatMessage(sourceControlMessages.repositoryPickerPlaceholder),
	});
	return outcome.kind === 'accepted' ? outcome.value : null;
}

/**
 * Git's menu for these repositories. For one it acts on it, as VS Code's title menu does; for several
 * each command asks which of those it can run in, as VS Code's does from the Command Palette, and
 * greys while it can run in none.
 */
export function scmGitMenuGroups(options: ScmGitMenuOptions): readonly SourceControlMenuGroup[] {
	const { gitCommands, intl, repositories } = options;
	if (repositories.length === 0) return [];
	const menuCommand = (kind: ScmGitCommandKind): SourceControlMenuCommand => {
		const command = { kind };
		const ready = repositories.filter(({ repository }) => gitCommands.enabled(repository, command));
		return {
			checked: false,
			disabled: ready.length === 0,
			id: kind,
			label: intl.formatMessage(gitCommands.title(command)),
			onSelect: () => {
				void chooseRepository(ready, options).then((repository) => {
					if (repository !== null) gitCommands.run(repository, command, 'menu');
				});
			},
		};
	};
	return SCM_GIT_MENU.map((rows) => ({
		kind: 'rows',
		rows: rows.map((row) =>
			typeof row === 'string'
				? menuCommand(row)
				: {
						groups: row.groups.map((kinds) => ({ kind: 'rows', rows: kinds.map(menuCommand) })),
						id: row.id,
						label: intl.formatMessage(row.title),
					},
		),
	}));
}
