import { terminalSettingsMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import {
	worktreePathExample,
	worktreePathPatternRefusal,
	type SettingsSnapshot,
	type WorktreePathPatternRefusal,
} from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import {
	isSettingsFileReadOnly,
	isWorktreePathSet,
	readWorktreePath,
	settingFailure,
	worktreePathChanges,
	type UserSettingsControl,
} from '../../../user-settings';
import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { useSettingDraft } from '../../hooks/useSettingDraft';
import { useUserSettings } from '../../hooks/useUserSettings';
import { settingsFailureMessage } from '../../utils/settings-failure-message';
import { SettingFailure } from '../setting-failure/SettingFailure';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';
import { WorktreeBaseSetting } from './components/worktree-base-setting/WorktreeBaseSetting';
import styles from './WorktreeSettings.module.css';

/** The repository the example places, spelled as the Session's computer spells paths. */
const EXAMPLE_REPOSITORIES = {
	linux: '/home/me/code/my-app',
	macos: '/Users/me/code/my-app',
	windows: 'C:\\code\\my-app',
} as const satisfies Readonly<Record<SettingsSnapshot['platform'], string>>;
const EXAMPLE_BRANCH = 'feature/login';

const REFUSAL_MESSAGES = {
	'invalid-path': terminalSettingsMessages.pageWorktreePathInvalid,
	'missing-branch': terminalSettingsMessages.pageWorktreePathMissingBranch,
	'unknown-variable': terminalSettingsMessages.pageWorktreePathUnknownVariable,
} as const satisfies Readonly<Record<WorktreePathPatternRefusal, MessageDescriptor>>;

/** The variables, given to messages as values so the braces show as written. */
const VARIABLES = { branch: '{branch}', repo: '{repo}' } as const;

interface WorktreeSettingsProps {
	readonly query: string;
	readonly userSettings: UserSettingsControl;
}

/**
 * Where new worktrees go: one rule the Server fills in with each repository and branch, shown with
 * where it puts a branch of an example repository as the person types. Saving it retires the
 * earlier `worktrees.directory`, whose rule the field shows until then. Where their branches start
 * follows it.
 */
export function WorktreeSettings({ query, userSettings }: WorktreeSettingsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const state = useUserSettings(userSettings);
	const { snapshot } = state;
	const pattern = readWorktreePath(snapshot);
	const failure = settingFailure(state, 'worktrees.path');
	const editor = useSettingDraft(pattern ?? '', failure);
	if (snapshot === null || pattern === null) return null;
	const readOnly = isSettingsFileReadOnly(snapshot);
	const entry = TERMINAL_SETTING_ENTRIES.worktreePath;
	const label = intl.formatMessage(entry.label);
	const draft = editor.draft;
	const refusal = draft === '' ? null : worktreePathPatternRefusal(draft);
	const repository = EXAMPLE_REPOSITORIES[snapshot.platform];
	const example =
		refusal === null
			? worktreePathExample(draft === '' ? pattern : draft, repository, EXAMPLE_BRANCH)
			: null;
	let preview: string;
	if (refusal !== null) preview = intl.formatMessage(REFUSAL_MESSAGES[refusal], VARIABLES);
	else if (example === null)
		preview = intl.formatMessage(terminalSettingsMessages.pageWorktreePathUnresolvable);
	else preview = example;
	const commit = (): void => {
		if (readOnly || refusal !== null || draft === pattern) return;
		// A blank field takes the default back.
		if (draft === '' && !isWorktreePathSet(snapshot)) return;
		void userSettings.edit(worktreePathChanges(snapshot, draft === '' ? null : draft));
	};
	return (
		<>
			<SettingsGroup label={intl.formatMessage(terminalSettingsMessages.pageGroupWorktreeLocation)}>
				<SettingsRow
					description={intl.formatMessage(
						terminalSettingsMessages.pageWorktreePathDescription,
						VARIABLES,
					)}
					modified={isWorktreePathSet(snapshot)}
					preview={
						<div className={styles['example']}>
							<span>
								{intl.formatMessage(terminalSettingsMessages.pageWorktreePathExample, {
									branch: EXAMPLE_BRANCH,
									repository,
								})}
							</span>
							<output data-refused={refusal !== null || example === null || undefined}>
								{preview}
							</output>
						</div>
					}
					query={query}
					setting={entry}
					status={
						<SettingFailure
							message={
								failure === null ? null : intl.formatMessage(settingsFailureMessage(failure))
							}
						/>
					}
					onRestore={
						readOnly
							? undefined
							: () => {
									void userSettings.edit(worktreePathChanges(snapshot, null));
								}
					}
				>
					<Input
						aria-invalid={refusal === null ? undefined : true}
						aria-label={label}
						autoComplete='off'
						className={styles['pattern']}
						data-code-like='true'
						readOnly={readOnly}
						size='sm'
						spellCheck={false}
						value={draft}
						onBlur={(event) => {
							// Moving to Restore must not save a draft the user is discarding.
							if (
								event.relatedTarget instanceof HTMLButtonElement &&
								event.currentTarget.closest('[data-settings-row]')?.contains(event.relatedTarget)
							)
								return;
							commit();
						}}
						onChange={(event) => editor.change(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
								event.preventDefault();
								event.currentTarget.blur();
							}
						}}
					/>
				</SettingsRow>
			</SettingsGroup>
			<WorktreeBaseSetting query={query} userSettings={userSettings} />
		</>
	);
}
