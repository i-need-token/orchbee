import { terminalSettingsMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { sameDirectorySpelling } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import { matchSearchItem, searchNames, searchTerms } from '../../../../../search-match';
import {
	areWorktreeRepositoriesRefused,
	isSettingsFileReadOnly,
	readWorktreeRepositories,
	WORKTREE_REPOSITORIES_KEY,
	worktreeRepositoryChange,
	type UserSettingsControl,
	type WorktreeRepositoryEntry,
} from '../../../../../user-settings';
import { SETTINGS_LIST_FILTER_THRESHOLD } from '../../../../constants/settings-list-filter';
import { TERMINAL_SETTING_ENTRIES } from '../../../../constants/terminal-setting-entries';
import { useUserSettings } from '../../../../hooks/useUserSettings';
import type { TerminalSettingsFolderPicker } from '../../../../types/terminal-settings-surface';
import { matchesSettingsQuery } from '../../../../utils/matchesSettingsQuery';
import { settingsFailureMessage } from '../../../../utils/settings-failure-message';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsGroup } from '../../../settings-group/SettingsGroup';
import { SettingsListFilter } from '../../../settings-list-filter/SettingsListFilter';
import { SettingsListFilterEmpty } from '../../../settings-list-filter-empty/SettingsListFilterEmpty';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import { WorktreeRepositoryAddRow } from './components/worktree-repository-add-row/WorktreeRepositoryAddRow';
import { WorktreeRepositoryPage } from './components/worktree-repository-page/WorktreeRepositoryPage';

interface WorktreeRepositorySettingsProps {
	readonly query: string;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
	readonly userSettings: UserSettingsControl;
}

/**
 * The repositories with values of their own, each on a line with what it sets and Edit, which opens
 * its page. A list the reader refuses is not edited, since saving would drop what the file says.
 */
export function WorktreeRepositorySettings({
	query,
	selectFolder,
	userSettings,
}: WorktreeRepositorySettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { failure, snapshot } = useUserSettings(userSettings);
	/** The root of the repository whose page is open. */
	const [editing, setEditing] = React.useState<string | null>(null);
	const [filter, setFilter] = React.useState('');
	/** The list last asked for, until it is answered. */
	const sent = React.useRef<readonly WorktreeRepositoryEntry[] | null>(null);
	const repositories = readWorktreeRepositories(snapshot);
	const entry = TERMINAL_SETTING_ENTRIES.worktreeRepositories;
	if (snapshot === null || repositories === null) return null;
	// A search finds the list as the one setting it is, never by a folder.
	if (matchSearchItem(searchNames(intl, entry.label, entry.aliases), searchTerms(query)) === null)
		return null;
	const refused = areWorktreeRepositoriesRefused(snapshot);
	const readOnly = isSettingsFileReadOnly(snapshot);
	const filterVisible = repositories.length > SETTINGS_LIST_FILTER_THRESHOLD;
	const shown = filterVisible
		? repositories.filter(({ directory, root }) => matchesSettingsQuery(filter, [root, directory]))
		: repositories;
	// A repository removed elsewhere closes its page, as a search does.
	const edited =
		query.trim() === '' ? repositories.find(({ root }) => root === editing) : undefined;
	const current = () => readWorktreeRepositories(userSettings.getSnapshot().snapshot) ?? [];
	// The file takes the list whole, so a change made before the last one is answered builds on it.
	const save = async (
		change: (list: readonly WorktreeRepositoryEntry[]) => readonly WorktreeRepositoryEntry[],
	): Promise<boolean> => {
		const list = change(sent.current ?? current());
		sent.current = list;
		const result = await userSettings.edit([worktreeRepositoryChange(list)]);
		if (sent.current === list) sent.current = null;
		return result.kind === 'edited';
	};
	const add = async (root: string): Promise<void> => {
		const listed = current().find(
			(repository) => repository.root === root || sameDirectorySpelling(repository.directory, root),
		);
		if (listed !== undefined) setEditing(listed.root);
		else if (await save((list) => [...list, { afterCreate: [], root }])) setEditing(root);
	};
	return (
		<SettingsGroup
			description={intl.formatMessage(
				refused
					? terminalSettingsMessages.pageWorktreeRepositoriesRefused
					: terminalSettingsMessages.pageWorktreeRepositoriesDescription,
			)}
			label={intl.formatMessage(entry.label)}
			settingId={entry.id}
		>
			<SettingFailure
				message={
					failure?.keys.includes(WORKTREE_REPOSITORIES_KEY) === true
						? intl.formatMessage(settingsFailureMessage(failure))
						: null
				}
			/>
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
					key={repository.root}
					description={summary(intl, repository)}
					detail={repository.root}
					label={folderName(repository.root)}
					query=''
				>
					<Button
						aria-label={`${intl.formatMessage(terminalSettingsMessages.pageProfilesEdit)}: ${repository.root}`}
						size='sm'
						type='button'
						variant='outline'
						onClick={() => setEditing(repository.root)}
					>
						{intl.formatMessage(terminalSettingsMessages.pageProfilesEdit)}
					</Button>
				</SettingsRow>
			))}
			<WorktreeRepositoryAddRow
				disabled={refused || readOnly}
				selectFolder={selectFolder}
				onAdd={(root) => {
					void add(root);
				}}
			/>
			{edited === undefined ? null : (
				<WorktreeRepositoryPage
					key={edited.root}
					repository={edited}
					snapshot={snapshot}
					title={folderName(edited.root)}
					onBack={() => setEditing(null)}
					onChange={(values) => {
						void save((list) =>
							list.map((item) => (item.root === edited.root ? { ...item, ...values } : item)),
						);
					}}
					onRemove={() => {
						void save((list) => list.filter((item) => item.root !== edited.root));
					}}
				/>
			)}
		</SettingsGroup>
	);
}

/** The repository's name, which is its folder's. */
function folderName(root: string): string {
	return root.split(/[\\/]/u).filter(Boolean).at(-1) ?? root;
}

/** What a repository sets for itself, in one line. */
function summary(
	intl: IntlShape,
	{ afterCreate, base, path: location }: WorktreeRepositoryEntry,
): string {
	const messages = terminalSettingsMessages;
	const parts: string[] = [];
	if (location !== undefined)
		parts.push(intl.formatMessage(messages.pageWorktreeRepositoriesSummaryLocation, { location }));
	if (base !== undefined)
		parts.push(intl.formatMessage(messages.pageWorktreeRepositoriesSummaryBase, { base }));
	if (afterCreate.length > 0) {
		parts.push(
			intl.formatMessage(messages.pageWorktreeRepositoriesSummaryCommands, {
				count: afterCreate.length,
			}),
		);
	}
	return parts.length === 0
		? intl.formatMessage(messages.pageWorktreeRepositoriesSummaryNone)
		: parts.join(' · ');
}
