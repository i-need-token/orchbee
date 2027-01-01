import { terminalSettingsMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import {
	worktreePathExample,
	worktreePathPatternRefusal,
	type SettingsPlatform,
	type WorktreePathPatternRefusal,
} from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import type { TerminalSettingName } from '../../../../constants/terminal-setting-entries';
import { useSettingDraft } from '../../../../hooks/useSettingDraft';
import { leavesForRowAction } from '../../../../utils/leavesForRowAction';
import { settingsFailureMessage } from '../../../../utils/settings-failure-message';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import type { WorktreeField } from '../../types/worktree-field';
import styles from './WorktreePathRow.module.css';

/** The repository the example places, spelled as the Session's computer spells paths. */
const EXAMPLE_REPOSITORIES = {
	linux: '/home/me/code/my-app',
	macos: '/Users/me/code/my-app',
	windows: 'C:\\code\\my-app',
} as const satisfies Readonly<Record<SettingsPlatform, string>>;
const EXAMPLE_BRANCH = 'feature/login';

const REFUSAL_MESSAGES = {
	'invalid-path': terminalSettingsMessages.pageWorktreePathInvalid,
	'missing-branch': terminalSettingsMessages.pageWorktreePathMissingBranch,
	'unknown-variable': terminalSettingsMessages.pageWorktreePathUnknownVariable,
} as const satisfies Readonly<Record<WorktreePathPatternRefusal, MessageDescriptor>>;

/** The variables, given to messages as values so the braces show as written. */
const VARIABLES = { branch: '{branch}', repo: '{repo}' } as const;

interface WorktreePathRowProps {
	/** The location a blank field stands for. */
	readonly fallback: string;
	readonly field: WorktreeField;
	readonly platform: SettingsPlatform;
	readonly query: string;
	/** The main checkout the example places, where the row is one repository's. */
	readonly repository?: string | undefined;
	readonly setting: TerminalSettingName;
}

/**
 * Where new worktrees go: a rule the Server fills in with the repository and the branch, shown with
 * where it puts a branch of an example repository as the person types.
 */
export function WorktreePathRow({
	fallback,
	field: { failure, modified, readOnly, save, value },
	platform,
	query,
	repository = EXAMPLE_REPOSITORIES[platform],
	setting,
}: WorktreePathRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { change, draft } = useSettingDraft(value, failure);
	const refusal = draft === '' ? null : worktreePathPatternRefusal(draft);
	const example =
		refusal === null
			? worktreePathExample(draft === '' ? fallback : draft, repository, EXAMPLE_BRANCH)
			: null;
	let preview: string;
	if (refusal !== null) preview = intl.formatMessage(REFUSAL_MESSAGES[refusal], VARIABLES);
	else if (example === null)
		preview = intl.formatMessage(terminalSettingsMessages.pageWorktreePathUnresolvable);
	else preview = example;
	const commit = (): void => {
		if (readOnly || refusal !== null || draft === value) return;
		// A blank field takes the default back.
		if (draft !== '') save(draft);
		else if (modified) save(null);
	};
	return (
		<SettingsRow
			description={intl.formatMessage(
				terminalSettingsMessages.pageWorktreePathDescription,
				VARIABLES,
			)}
			modified={modified}
			preview={
				<div className={styles['example']}>
					<span>
						{intl.formatMessage(terminalSettingsMessages.pageWorktreePathExample, {
							branch: EXAMPLE_BRANCH,
							repository,
						})}
					</span>
					<output data-refused={example === null || undefined}>{preview}</output>
				</div>
			}
			query={query}
			setting={setting}
			status={
				<SettingFailure
					message={failure === null ? null : intl.formatMessage(settingsFailureMessage(failure))}
				/>
			}
			onRestore={readOnly ? undefined : () => save(null)}
		>
			<Input
				aria-invalid={refusal === null ? undefined : true}
				aria-label={intl.formatMessage(setting.label)}
				autoComplete='off'
				className={styles['pattern']}
				data-code-like='true'
				placeholder={fallback}
				readOnly={readOnly}
				size='sm'
				spellCheck={false}
				value={draft}
				onBlur={(event) => {
					if (!leavesForRowAction(event)) commit();
				}}
				onChange={(event) => change(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
						event.preventDefault();
						event.currentTarget.blur();
					}
				}}
			/>
		</SettingsRow>
	);
}
