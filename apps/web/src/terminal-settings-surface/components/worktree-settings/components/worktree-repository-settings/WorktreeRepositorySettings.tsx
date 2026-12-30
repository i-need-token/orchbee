import { terminalSettingsMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button, ProductIcon } from '@orchbee/ui/components';
import type { WorktreeRepositorySettings as Repository } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import { matchSearchItem, searchNames, searchTerms } from '../../../../../search-match';
import {
	areWorktreeRepositoriesRefused,
	isSettingsFileReadOnly,
	readWorktreeRepositories,
	type UserSettingsControl,
} from '../../../../../user-settings';
import { SETTINGS_LIST_FILTER_THRESHOLD } from '../../../../constants/settings-list-filter';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useUserSettings } from '../../../../hooks/useUserSettings';
import type { TerminalSettingsFolderPicker } from '../../../../types/terminal-settings-surface';
import { matchesSettingsQuery } from '../../../../utils/matchesSettingsQuery';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsListFilter } from '../../../settings-list-filter/SettingsListFilter';
import { SettingsListFilterEmpty } from '../../../settings-list-filter-empty/SettingsListFilterEmpty';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import { WorktreeRepositoryEditor } from './components/worktree-repository-editor/WorktreeRepositoryEditor';
import styles from './WorktreeRepositorySettings.module.css';

/** Most repositories the settings file's list takes. */
const MAXIMUM_REPOSITORIES = 64;

interface WorktreeRepositorySettingsProps {
	readonly query: string;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
	readonly userSettings: UserSettingsControl;
}

/**
 * The repositories that use values of their own, as one list card: each on its own line with what
 * it sets and an Edit action that opens its editor on a child page, then Add repository. A Session
 * that names no repository shows no list, and a list the reader refuses is not edited here, since
 * saving would drop what the file still holds.
 */
export function WorktreeRepositorySettings({
	query,
	selectFolder,
	userSettings,
}: WorktreeRepositorySettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { snapshot } = useUserSettings(userSettings);
	/** The folder of the repository on the child page, or that a new one is being added there. */
	const [editing, setEditing] = React.useState<{ readonly directory: string | null } | null>(null);
	const [filter, setFilter] = React.useState('');
	const repositories = readWorktreeRepositories(snapshot);
	const entry = TERMINAL_SETTING_ENTRIES.worktreeRepositories;
	if (snapshot === null || repositories === null) return null;
	// A search finds the list as the one setting it is, and never by what a person entered.
	if (matchSearchItem(searchNames(intl, entry.label, entry.aliases), searchTerms(query)) === null)
		return null;
	const refused = areWorktreeRepositoriesRefused(snapshot);
	const readOnly = refused || isSettingsFileReadOnly(snapshot);
	const full = repositories.length >= MAXIMUM_REPOSITORIES;
	const filterVisible = repositories.length > SETTINGS_LIST_FILTER_THRESHOLD;
	const shown = filterVisible
		? repositories.filter(({ directory, root }) => matchesSettingsQuery(filter, [root, directory]))
		: repositories;
	const edited =
		editing === null || editing.directory === null
			? null
			: (repositories.find(({ directory }) => directory === editing.directory) ?? null);
	// A repository removed elsewhere closes its page.
	const open = editing !== null && !refused && (editing.directory === null || edited !== null);
	return (
		<SettingsGroup
			description={intl.formatMessage(
				refused
					? terminalSettingsMessages.pageWorktreeRepositoriesRefused
					: terminalSettingsMessages.pageWorktreeRepositoriesDescription,
			)}
			label={intl.formatMessage(entry.label)}
			note={full ? intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesFull) : null}
			settingId={entry.id}
		>
			{filterVisible ? (
				<SettingsListFilter
					placeholder={intl.formatMessage(terminalSettingsMessages.pageFilterWorktreeRepositories)}
					shown={shown.length}
					total={repositories.length}
					value={filter}
					onChange={setFilter}
				/>
			) : null}
			{filterVisible && shown.length === 0 ? <SettingsListFilterEmpty /> : null}
			{shown.map((repository) => (
				<SettingsRow
					key={repository.directory}
					description={describe(intl, repository)}
					label={repository.root}
					query=''
				>
					<Button
						aria-label={`${intl.formatMessage(terminalSettingsMessages.pageProfilesEdit)}: ${repository.root}`}
						data-slot='worktree-repository-edit'
						disabled={readOnly}
						size='sm'
						type='button'
						variant='outline'
						onClick={() => setEditing({ directory: repository.directory })}
					>
						{intl.formatMessage(terminalSettingsMessages.pageProfilesEdit)}
					</Button>
				</SettingsRow>
			))}
			<button
				className={styles['add']}
				data-settings-row
				data-slot='worktree-repository-add'
				disabled={readOnly || full}
				type='button'
				onClick={() => setEditing({ directory: null })}
			>
				<ProductIcon name='add' />
				{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesAdd)}
			</button>
			{open ? (
				<WorktreeRepositoryEditor
					key={editing.directory}
					repository={edited}
					selectFolder={selectFolder}
					userSettings={userSettings}
					onLeave={() => setEditing(null)}
				/>
			) : null}
		</SettingsGroup>
	);
}

/** What a repository sets for itself, in one line. */
function describe(intl: IntlShape, repository: Repository): string {
	const { afterCreate, base, path } = repository;
	const parts = [
		...(base === undefined
			? []
			: [
					intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesSummaryBase, {
						base,
					}),
				]),
		...(path === undefined
			? []
			: [
					intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesSummaryLocation, {
						location: path,
					}),
				]),
		...(afterCreate.length === 0
			? []
			: [
					intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesSummaryCommands, {
						count: afterCreate.length,
					}),
				]),
	];
	return parts.length === 0
		? intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesSummaryNone)
		: parts.join(' · ');
}
