import { terminalSettingsMessages as messages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Textarea } from '@orchbee/ui/components';
import { settingDefault, type SettingsSnapshot } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import {
	isSettingsFileReadOnly,
	readSetting,
	readWorktreePath,
	type WorktreeRepositoryEntry,
} from '../../../../../../../user-settings';
import { useSettingDraft } from '../../../../../../hooks/useSettingDraft';
import { answersConfirmation } from '../../../../../../utils/answersConfirmation';
import { leavesForRowAction } from '../../../../../../utils/leavesForRowAction';
import { SettingFailure } from '../../../../../setting-failure/SettingFailure';
import { SettingsChildPage } from '../../../../../settings-child-page/SettingsChildPage';
import { SettingsGroup } from '../../../../../settings-group/SettingsGroup';
import { SettingsRow } from '../../../../../settings-row/SettingsRow';
import { WorktreeBaseRow } from '../../../worktree-base-row/WorktreeBaseRow';
import { WorktreePathRow } from '../../../worktree-path-row/WorktreePathRow';
import styles from './WorktreeRepositoryPage.module.css';

const MAXIMUM_COMMANDS = 64;
/** Bound of the commands as the Server joins them into one line. */
const MAXIMUM_SETUP_BYTES = 4096;

interface WorktreeRepositoryPageProps {
	readonly onBack: () => void;
	readonly onChange: (values: Partial<WorktreeRepositoryEntry>) => void;
	/** Absent for a repository that is not in the list yet. */
	readonly onRemove: (() => void) | undefined;
	/** With the absolute folder its root names. */
	readonly repository: WorktreeRepositoryEntry & { readonly directory: string };
	readonly snapshot: SettingsSnapshot;
	readonly title: string;
}

/**
 * One repository's Worktree settings; a blank field shows what every repository takes. Each change
 * saves as on any page, and typed text stays where the file refuses it, so leaving the field again
 * tries again.
 */
export function WorktreeRepositoryPage({
	onBack,
	onChange,
	onRemove,
	repository,
	snapshot,
	title,
}: WorktreeRepositoryPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { afterCreate, base, directory, path, root } = repository;
	const readOnly = isSettingsFileReadOnly(snapshot);
	return (
		<SettingsChildPage
			title={title}
			onBack={() => {
				// Escape leaves the page from inside a field, which then saves as on any other way out.
				if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
				onBack();
			}}
		>
			<SettingsGroup>
				<SettingsRow
					description={root}
					label={intl.formatMessage(messages.pageWorktreeRepositoriesFolder)}
					query=''
				/>
				<WorktreePathRow
					fallback={readWorktreePath(snapshot) ?? settingDefault('worktrees.path')}
					field={{
						failure: null,
						modified: path !== undefined,
						readOnly,
						save: (value) => onChange({ path: value ?? undefined }),
						value: path ?? '',
					}}
					platform={snapshot.platform}
					query=''
					repository={directory}
					setting={{
						id: 'worktrees.repositories.path',
						label: messages.pageWorktreePathLabel,
					}}
				/>
				<WorktreeBaseRow
					description={intl.formatMessage(messages.pageWorktreeRepositoriesBaseDescription)}
					fallback={readSetting(snapshot, 'worktrees.base') ?? 'HEAD'}
					field={{
						failure: null,
						modified: base !== undefined,
						readOnly,
						save: (value) => onChange({ base: value ?? undefined }),
						value: base ?? '',
					}}
					query=''
					setting={{
						id: 'worktrees.repositories.base',
						label: messages.pageWorktreeBaseLabel,
					}}
				/>
				<SetupCommandsRow commands={afterCreate} readOnly={readOnly} onChange={onChange} />
			</SettingsGroup>
			{onRemove === undefined ? null : (
				<SettingsGroup>
					<RemoveRow
						asks={path !== undefined || base !== undefined || afterCreate.length > 0}
						disabled={readOnly}
						onRemove={onRemove}
					/>
				</SettingsGroup>
			)}
		</SettingsChildPage>
	);
}

/** The commands that set up each new worktree, one on each line of one field. */
function SetupCommandsRow({
	commands,
	onChange,
	readOnly,
}: {
	readonly commands: readonly string[];
	readonly onChange: (values: Partial<WorktreeRepositoryEntry>) => void;
	readonly readOnly: boolean;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	const saved = commands.join('\n');
	const { change, draft } = useSettingDraft(saved, null);
	const [tooLong, setTooLong] = React.useState(false);
	const label = intl.formatMessage(messages.pageWorktreeRepositoriesCommands);
	const commit = (): void => {
		if (readOnly || draft === saved) return;
		const next = draft
			.split('\n')
			.map((line) => line.replace(/\p{Cc}+/gu, ' '))
			.filter((line) => line.trim() !== '');
		const refused =
			next.length > MAXIMUM_COMMANDS ||
			new TextEncoder().encode(next.join(' && ')).length > MAXIMUM_SETUP_BYTES;
		setTooLong(refused);
		if (refused) return;
		const text = next.join('\n');
		change(text);
		if (text !== saved) onChange({ afterCreate: next });
	};
	return (
		<SettingsRow
			description={intl.formatMessage(messages.pageWorktreeRepositoriesCommandsDescription)}
			label={label}
			modified={commands.length > 0}
			preview={
				<Textarea
					aria-invalid={tooLong || undefined}
					aria-label={label}
					autoCapitalize='off'
					autoCorrect='off'
					className={styles['commands']}
					readOnly={readOnly}
					rows={3}
					size='sm'
					spellCheck={false}
					value={draft}
					onBlur={(event) => {
						if (!leavesForRowAction(event)) commit();
					}}
					onChange={(event) => {
						change(event.currentTarget.value);
						setTooLong(false);
					}}
				/>
			}
			query=''
			status={
				<SettingFailure
					message={
						tooLong ? intl.formatMessage(messages.pageWorktreeRepositoriesCommandsTooLong) : null
					}
				/>
			}
			onRestore={
				readOnly
					? undefined
					: () => {
							change(saved);
							setTooLong(false);
							onChange({ afterCreate: [] });
						}
			}
		/>
	);
}

/** Remove takes the repository off the list; where that forgets anything, a second press does it. */
function RemoveRow({
	asks,
	disabled,
	onRemove,
}: {
	readonly asks: boolean;
	readonly disabled: boolean;
	readonly onRemove: () => void;
}): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [confirming, setConfirming] = React.useState(false);
	const description = intl.formatMessage(messages.pageWorktreeRepositoriesRemoveDescription);
	const remove = intl.formatMessage(messages.pageMachinesRemoveAction);
	return (
		<SettingsRow
			confirmation={confirming ? description : undefined}
			description={description}
			label={intl.formatMessage(messages.pageWorktreeRepositoriesRemove)}
			query=''
		>
			{confirming ? (
				<span className={styles['confirm']}>
					<Button
						size='sm'
						type='button'
						variant='ghost'
						onClick={(event) => {
							if (answersConfirmation(event)) setConfirming(false);
						}}
					>
						{intl.formatMessage(messages.pageMachinesRemoveNotNow)}
					</Button>
					<Button
						disabled={disabled}
						size='sm'
						type='button'
						variant='destructive'
						onClick={(event) => {
							if (!answersConfirmation(event)) return;
							setConfirming(false);
							onRemove();
						}}
					>
						{remove}
					</Button>
				</span>
			) : (
				<Button
					disabled={disabled}
					size='sm'
					type='button'
					variant='destructive'
					onClick={() => (asks ? setConfirming(true) : onRemove())}
				>
					{remove}
				</Button>
			)}
		</SettingsRow>
	);
}
