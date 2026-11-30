import { sourceControlMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import type { GitRepositorySummary } from '../../file-session';
import type { ScmGitCommands } from '../actions/scmGitActions';
import type { ScmRowCommands } from '../actions/scmRowActions';
import type { ScmGitCommandKind } from '../model/scm-git-command';
import { SCM_GIT_MENU, type ScmGitMenuGroupCommand } from '../model/scm-git-menu';
import { scmCheckoutItem, scmRepositoryNames, scmSyncItem } from '../model/scm-repository-row';
import type { SourceControlState } from '../model/SourceControlModel';
import type {
	SourceControlMenuCommand,
	SourceControlMenuGroup,
	SourceControlMenuRow,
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
	readonly rowCommands: ScmRowCommands;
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
 * greys while it can run in none. A command that hides everywhere has no row.
 */
export function scmGitMenuGroups(options: ScmGitMenuOptions): readonly SourceControlMenuGroup[] {
	const { gitCommands, intl, repositories, rowCommands } = options;
	const menuRow = (
		id: string,
		label: MessageDescriptor,
		ready: readonly GitRepositorySummary[],
		run: (repository: string) => void,
	): SourceControlMenuCommand => ({
		checked: false,
		disabled: ready.length === 0,
		id,
		label: intl.formatMessage(label),
		onSelect: () => {
			void chooseRepository(ready, options).then((repository) => {
				if (repository !== null) run(repository);
			});
		},
	});
	const gitRow = (kind: ScmGitCommandKind): readonly SourceControlMenuCommand[] => {
		const command = { kind };
		const offered = repositories.map((summary) => ({
			availability: gitCommands.availability(summary.repository, command),
			summary,
		}));
		if (offered.every(({ availability }) => availability === 'hidden')) return [];
		const ready = offered.flatMap(({ availability, summary }) =>
			availability === 'enabled' ? [summary] : [],
		);
		return [
			menuRow(kind, gitCommands.title(command), ready, (repository) => {
				gitCommands.run(repository, command, 'menu');
			}),
		];
	};
	const groupRow = ({
		command,
		group,
	}: ScmGitMenuGroupCommand): readonly SourceControlMenuCommand[] => {
		const title = rowCommands.title(command);
		if (title === null) return [];
		const target = (repository: string) => ({ group, kind: 'group', repository }) as const;
		const ready = repositories.filter(
			({ repository }) =>
				rowCommands.resolve(command, target(repository), 'menu')?.disabled === false,
		);
		return [
			menuRow(command, title, ready, (repository) => {
				rowCommands.run(command, target(repository), 'menu');
			}),
		];
	};
	const commandRow = (row: ScmGitCommandKind | ScmGitMenuGroupCommand) =>
		typeof row === 'string' ? gitRow(row) : groupRow(row);
	/** The groups that have rows, which a separator divides. */
	const shown = (
		groups: readonly (readonly SourceControlMenuRow[])[],
	): readonly SourceControlMenuGroup[] =>
		groups.flatMap((rows) => (rows.length === 0 ? [] : [{ kind: 'rows', rows }]));
	return shown(
		SCM_GIT_MENU.map((rows) =>
			rows.flatMap((row): readonly SourceControlMenuRow[] => {
				if (typeof row === 'string' || 'command' in row) return commandRow(row);
				const groups = shown(row.groups.map((commands) => commands.flatMap(commandRow)));
				if (groups.length === 0) return [];
				return [{ groups, id: row.id, label: intl.formatMessage(row.title) }];
			}),
		),
	);
}
