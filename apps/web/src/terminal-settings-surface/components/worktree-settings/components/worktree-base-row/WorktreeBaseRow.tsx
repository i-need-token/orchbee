import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import { WorktreeReferenceSchema } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type { TerminalSettingName } from '../../../../constants/terminal-setting-entries';
import { useSettingDraft } from '../../../../hooks/useSettingDraft';
import { leavesForRowAction } from '../../../../utils/leavesForRowAction';
import { settingsFailureMessage } from '../../../../utils/settings-failure-message';
import { SettingFailure } from '../../../setting-failure/SettingFailure';
import { SettingsRow } from '../../../settings-row/SettingsRow';
import type { WorktreeField } from '../../types/worktree-field';
import styles from './WorktreeBaseRow.module.css';

interface WorktreeBaseRowProps {
	readonly description: string;
	/** The base a blank field stands for. */
	readonly fallback: string;
	readonly field: WorktreeField;
	readonly query: string;
	readonly setting: TerminalSettingName;
}

/** Where a new worktree's branch starts when its create names no base. */
export function WorktreeBaseRow({
	description,
	fallback,
	field: { failure, modified, readOnly, save, value },
	query,
	setting,
}: WorktreeBaseRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { change, draft } = useSettingDraft(value, failure);
	const [checked, setChecked] = React.useState(false);
	const base = draft.trim();
	const refused = base !== '' && !WorktreeReferenceSchema.safeParse(base).success;
	const invalid = checked && refused;
	let message = failure === null ? null : intl.formatMessage(settingsFailureMessage(failure));
	if (invalid) message = intl.formatMessage(terminalSettingsMessages.pageWorktreeBaseInvalid);
	const commit = (): void => {
		if (readOnly) return;
		setChecked(true);
		if (refused) return;
		change(base);
		if (base === '') {
			if (modified) save(null);
		} else if (base !== value) save(base);
	};
	return (
		<SettingsRow
			description={description}
			modified={modified}
			query={query}
			setting={setting}
			status={<SettingFailure message={message} />}
			onRestore={
				readOnly
					? undefined
					: () => {
							change(value);
							setChecked(false);
							save(null);
						}
			}
		>
			<Input
				aria-invalid={invalid || undefined}
				aria-label={intl.formatMessage(setting.label)}
				autoCapitalize='off'
				autoComplete='off'
				autoCorrect='off'
				className={styles['base']}
				data-code-like='true'
				placeholder={fallback}
				readOnly={readOnly}
				size='sm'
				spellCheck={false}
				value={draft}
				onBlur={(event) => {
					if (!leavesForRowAction(event)) commit();
				}}
				onChange={(event) => {
					change(event.currentTarget.value);
					setChecked(false);
				}}
				onKeyDown={(event) => {
					if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
					event.preventDefault();
					commit();
				}}
			/>
		</SettingsRow>
	);
}
