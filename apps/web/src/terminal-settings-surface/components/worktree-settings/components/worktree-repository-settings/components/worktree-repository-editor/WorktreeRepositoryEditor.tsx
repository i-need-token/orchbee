import {
	terminalSettingsMessages,
	useOrchbeeIntl,
	workbenchMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { Button, Input, ProductIcon } from '@orchbee/ui/components';
import {
	sameDirectorySpelling,
	WorkbenchDirectoryPathSchema,
	type WorktreeRepositorySettings,
} from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import {
	isSettingsFileReadOnly,
	readSetting,
	readWorktreePath,
	readWorktreeRepositories,
	worktreeRepositoryChange,
	type UserSettingsControl,
	type UserSettingsResult,
} from '../../../../../../../user-settings';
import { useUserSettings } from '../../../../../../hooks/useUserSettings';
import type { TerminalSettingsFolderPicker } from '../../../../../../types/terminal-settings-surface';
import { answersConfirmation } from '../../../../../../utils/answersConfirmation';
import { settingsRefusalMessage } from '../../../../../../utils/settings-failure-message';
import { SettingFailure } from '../../../../../setting-failure/SettingFailure';
import { SettingsChildPage } from '../../../../../settings-child-page/SettingsChildPage';
import { WORKTREE_PATH_VARIABLES } from '../../../../constants/worktree-path-variables';
import { WorktreePathPreview } from '../../../worktree-path-preview/WorktreePathPreview';
import {
	parseWorktreeRepositoryDraft,
	worktreeRepositoryDraft,
	type WorktreeRepositoryDraft,
	type WorktreeRepositoryField,
} from '../../utils/worktree-repository-draft';
import styles from './WorktreeRepositoryEditor.module.css';

/** The order the fields stand in, which is the order a refused save looks for the first one. */
const FIELDS: readonly WorktreeRepositoryField[] = ['folder', 'base', 'location', 'commands'];

interface WorktreeRepositoryEditorProps {
	/** Leaves the page; nothing is saved by leaving. */
	readonly onLeave: () => void;
	/** The repository to edit as the file holds it now; null adds one. */
	readonly repository: WorktreeRepositorySettings | null;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
	readonly userSettings: UserSettingsControl;
}

/**
 * One repository's Worktree settings on a child page. Done and Back save every field as one edit
 * and return to the list; a draft that cannot be saved stays and says why, and Back a second time
 * drops it, as in the terminal interface's launch-profile editor.
 */
export function WorktreeRepositoryEditor({
	onLeave,
	repository,
	selectFolder,
	userSettings,
}: WorktreeRepositoryEditorProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { pending, snapshot } = useUserSettings(userSettings);
	const id = React.useId();
	const form = React.useRef<HTMLFormElement>(null);
	/** The repository the draft was made from; a file that has moved on from it is said once. */
	const [source, setSource] = React.useState(repository);
	const [original] = React.useState(() => worktreeRepositoryDraft(repository));
	const [draft, setDraft] = React.useState(original);
	const nextKey = React.useRef(original.commands.length);
	/** A save was refused, so the fields say what stops it, as they are typed. */
	const [checked, setChecked] = React.useState(false);
	const [failure, setFailure] = React.useState<MessageDescriptor | null>(null);
	/** What only the Server could refuse about the folder that was sent. */
	const [folderRefusal, setFolderRefusal] = React.useState<{
		readonly folder: string;
		readonly message: MessageDescriptor;
	} | null>(null);
	/** The draft whose last save did not land, which the page has said; leaving then drops it. */
	const [unsaved, setUnsaved] = React.useState<WorktreeRepositoryDraft | null>(null);
	const [confirmingRemoval, setConfirmingRemoval] = React.useState(false);
	if (snapshot === null) return null;

	const repositories = readWorktreeRepositories(snapshot) ?? [];
	const others = repositories.filter(({ directory }) => directory !== repository?.directory);
	const parsed = parseWorktreeRepositoryDraft(draft, others);
	const refusals = parsed.kind === 'refused' ? parsed.refusals : {};
	const refusal = (field: WorktreeRepositoryField): MessageDescriptor | null => {
		if (field === 'folder' && folderRefusal?.folder === draft.folder) return folderRefusal.message;
		return checked ? (refusals[field] ?? null) : null;
	};
	const changed = JSON.stringify(draft) !== JSON.stringify(original);
	const readOnly = isSettingsFileReadOnly(snapshot);
	/** No other edit starts before the one in flight settles; the fields stay open for its answer. */
	const disabled = pending || readOnly;
	const change = (next: Partial<WorktreeRepositoryDraft>): void => {
		setDraft((current) => ({ ...current, ...next }));
		setFailure(null);
	};
	const fieldId = (field: WorktreeRepositoryField): string => `${id}-${field}`;
	const focusField = (field: WorktreeRepositoryField | undefined): void => {
		if (field === undefined) return;
		const element = form.current?.querySelector(`[data-field='${field}'] input`);
		if (element instanceof HTMLElement) element.focus();
	};
	/** Whether the file no longer holds what the draft was made from; asking again replaces it. */
	const conflicts = (): boolean => {
		if (JSON.stringify(source) === JSON.stringify(repository)) return false;
		setSource(repository);
		setUnsaved(draft);
		setFailure(terminalSettingsMessages.pageWorktreeRepositoriesConflict);
		return true;
	};
	const settle = (result: UserSettingsResult): void => {
		if (result.kind === 'edited' || result.kind === 'current') {
			onLeave();
			return;
		}
		setUnsaved(draft);
		switch (result.kind) {
			case 'refused': {
				const { detail, reason } = result.refusal;
				if (
					reason === 'invalid-value' &&
					(detail === 'duplicate-root' || detail === 'invalid-path' || detail === 'relative-path')
				) {
					setFolderRefusal({
						folder: draft.folder,
						message:
							detail === 'duplicate-root'
								? terminalSettingsMessages.pageWorktreeRepositoriesFolderDuplicate
								: terminalSettingsMessages.pageWorktreeRepositoriesFolderInvalid,
					});
					focusField('folder');
					return;
				}
				setFailure(settingsRefusalMessage(result.refusal));
				return;
			}
			case 'outcome-unknown':
				setFailure(terminalSettingsMessages.sharedUnknown);
				return;
			case 'unavailable':
				setFailure(terminalSettingsMessages.sharedUnavailable);
		}
	};
	const save = async (): Promise<void> => {
		if (disabled) return;
		if (parsed.kind === 'refused') {
			setChecked(true);
			setUnsaved(draft);
			focusField(FIELDS.find((field) => parsed.refusals[field] !== undefined));
			return;
		}
		if (!changed) {
			onLeave();
			return;
		}
		if (conflicts()) return;
		const next =
			repository === null
				? [...repositories, parsed.entry]
				: repositories.map((entry) =>
						entry.directory === repository.directory ? parsed.entry : entry,
					);
		settle(await userSettings.edit([worktreeRepositoryChange(next)]));
	};
	const back = (): void => {
		if (!changed || readOnly || unsaved === draft) onLeave();
		else void save();
	};
	const pickFolder = async (picker: TerminalSettingsFolderPicker): Promise<void> => {
		const result = await picker();
		if (result.kind === 'selected') change({ folder: result.path });
		else if (result.kind === 'failed')
			setFailure(terminalSettingsMessages.pageWorktreeRepositoriesFolderPickerFailed);
	};
	const described = (field: WorktreeRepositoryField, message: string): React.ReactNode => {
		const refused = refusal(field);
		return refused === null ? (
			<p className={styles['description']} id={`${fieldId(field)}-description`}>
				{message}
			</p>
		) : (
			<p className={styles['refusal']} id={`${fieldId(field)}-description`} role='alert'>
				{intl.formatMessage(refused)}
			</p>
		);
	};
	const shownFolder = draft.folder.trim();
	const everyLocation = readWorktreePath(snapshot) ?? '';
	const location = draft.location.trim();

	return (
		<SettingsChildPage
			holdsDraft={changed}
			title={
				repository?.root ?? intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesAdd)
			}
			onBack={back}
		>
			<SettingFailure message={failure === null ? null : intl.formatMessage(failure)} />
			<form
				ref={form}
				className={styles['root']}
				data-slot='worktree-repository-editor'
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<div className={styles['field']} data-field='folder'>
					<label className={styles['label']} htmlFor={fieldId('folder')}>
						{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesFolder)}
					</label>
					<div className={styles['line']}>
						<CodeInput
							disabled={readOnly}
							describedBy={`${fieldId('folder')}-description`}
							invalid={refusal('folder') !== null}
							id={fieldId('folder')}
							value={draft.folder}
							onChange={(folder) => change({ folder })}
						/>
						{selectFolder === undefined ? null : (
							<Button
								disabled={disabled}
								size='sm'
								type='button'
								variant='outline'
								onClick={() => void pickFolder(selectFolder)}
							>
								{intl.formatMessage(workbenchMessages.projectSelectFolder)}
							</Button>
						)}
					</div>
					{described(
						'folder',
						intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesFolderDescription),
					)}
				</div>
				<div className={styles['field']} data-field='base'>
					<label className={styles['label']} htmlFor={fieldId('base')}>
						{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesBase)}
					</label>
					<CodeInput
						disabled={readOnly}
						describedBy={`${fieldId('base')}-description`}
						invalid={refusal('base') !== null}
						id={fieldId('base')}
						placeholder={readSetting(snapshot, 'worktrees.base') ?? 'HEAD'}
						value={draft.base}
						onChange={(base) => change({ base })}
					/>
					{described(
						'base',
						intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesBaseDescription),
					)}
				</div>
				<div className={styles['field']} data-field='location'>
					<label className={styles['label']} htmlFor={fieldId('location')}>
						{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesLocation)}
					</label>
					<CodeInput
						disabled={readOnly}
						describedBy={`${fieldId('location')}-description ${fieldId('location')}-example`}
						invalid={location !== '' && refusals.location !== undefined}
						id={fieldId('location')}
						placeholder={everyLocation}
						value={draft.location}
						onChange={(next) => change({ location: next })}
					/>
					<p className={styles['description']} id={`${fieldId('location')}-description`}>
						{intl.formatMessage(
							terminalSettingsMessages.pageWorktreeRepositoriesLocationDescription,
							WORKTREE_PATH_VARIABLES,
						)}
					</p>
					<WorktreePathPreview
						id={`${fieldId('location')}-example`}
						pattern={location === '' ? everyLocation : location}
						platform={snapshot.platform}
						repository={exampleRepository(shownFolder, repository)}
					/>
				</div>
				<div
					aria-describedby={`${fieldId('commands')}-description`}
					aria-labelledby={`${fieldId('commands')}-label`}
					className={styles['field']}
					data-field='commands'
					role='group'
				>
					<div className={styles['header']}>
						<span className={styles['label']} id={`${fieldId('commands')}-label`}>
							{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesCommands)}
						</span>
						<Button
							data-slot='worktree-repository-add-command'
							disabled={disabled}
							size='sm'
							type='button'
							variant='ghost'
							onClick={() =>
								change({ commands: [...draft.commands, { key: nextKey.current++, line: '' }] })
							}
						>
							<ProductIcon name='add' />
							{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesCommandAdd)}
						</Button>
					</div>
					{described(
						'commands',
						intl.formatMessage(
							terminalSettingsMessages.pageWorktreeRepositoriesCommandsDescription,
						),
					)}
					{draft.commands.map(({ key, line }, index) => (
						<div className={styles['line']} key={key}>
							<CodeInput
								disabled={readOnly}
								label={intl.formatMessage(
									terminalSettingsMessages.pageWorktreeRepositoriesCommandItem,
									{ number: index + 1 },
								)}
								value={line}
								onChange={(next) =>
									change({
										commands: draft.commands.map((command) =>
											command.key === key ? { key, line: next } : command,
										),
									})
								}
							/>
							<Button
								aria-label={intl.formatMessage(
									terminalSettingsMessages.pageWorktreeRepositoriesCommandRemove,
									{ number: index + 1 },
								)}
								disabled={disabled}
								size='icon-sm'
								type='button'
								variant='ghost'
								onClick={() =>
									change({ commands: draft.commands.filter((command) => command.key !== key) })
								}
							>
								<ProductIcon name='trash' />
							</Button>
						</div>
					))}
				</div>
				{confirmingRemoval ? (
					<p className={styles['confirmation']}>
						{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesRemoveDescription)}
					</p>
				) : null}
				<div className={styles['actions']}>
					{repository === null ? (
						<Button size='sm' type='button' variant='ghost' onClick={onLeave}>
							{intl.formatMessage(terminalSettingsMessages.profilesCancel)}
						</Button>
					) : (
						<RemovalAction
							confirming={confirmingRemoval}
							disabled={disabled}
							onConfirmingChange={setConfirmingRemoval}
							onRemove={() =>
								void userSettings.edit([worktreeRepositoryChange(others)]).then(settle)
							}
						/>
					)}
					<Button data-slot='worktree-repository-done' disabled={disabled} size='sm' type='submit'>
						{intl.formatMessage(terminalSettingsMessages.pageProfilesDone)}
					</Button>
				</div>
			</form>
		</SettingsChildPage>
	);
}

interface CodeInputProps {
	readonly describedBy?: string | undefined;
	readonly disabled: boolean;
	readonly id?: string | undefined;
	readonly invalid?: boolean | undefined;
	/** The name of a field without a visible label of its own. */
	readonly label?: string | undefined;
	readonly onChange: (text: string) => void;
	readonly placeholder?: string | undefined;
	readonly value: string;
}

/** A path, a branch or a command, which no system help may rewrite. */
function CodeInput({
	describedBy,
	disabled,
	id,
	invalid = false,
	label,
	onChange,
	placeholder,
	value,
}: CodeInputProps): React.ReactNode {
	return (
		<Input
			aria-describedby={describedBy}
			aria-invalid={invalid || undefined}
			aria-label={label}
			autoCapitalize='none'
			autoComplete='off'
			autoCorrect='off'
			className={styles['code']}
			disabled={disabled}
			id={id}
			placeholder={placeholder}
			size='sm'
			spellCheck={false}
			value={value}
			onChange={(event) => onChange(event.currentTarget.value)}
		/>
	);
}

interface RemovalActionProps {
	readonly confirming: boolean;
	readonly disabled: boolean;
	readonly onConfirmingChange: (confirming: boolean) => void;
	readonly onRemove: () => void;
}

/** Remove, whose confirmation takes its place; the page says above it what stays. */
function RemovalAction({
	confirming,
	disabled,
	onConfirmingChange,
	onRemove,
}: RemovalActionProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	if (!confirming) {
		return (
			<Button
				className={styles['remove']}
				disabled={disabled}
				size='sm'
				type='button'
				variant='ghost'
				onClick={() => onConfirmingChange(true)}
			>
				<ProductIcon name='trash' />
				{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesRemove)}
			</Button>
		);
	}
	return (
		<div className={styles['removal']}>
			<Button
				data-slot='worktree-repository-remove'
				disabled={disabled}
				size='sm'
				type='button'
				variant='destructive'
				onClick={(event) => {
					if (!answersConfirmation(event)) return;
					onConfirmingChange(false);
					onRemove();
				}}
			>
				{intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesRemoveConfirm)}
			</Button>
			<Button
				disabled={disabled}
				size='sm'
				type='button'
				variant='ghost'
				onClick={(event) => {
					if (answersConfirmation(event)) onConfirmingChange(false);
				}}
			>
				{intl.formatMessage(terminalSettingsMessages.profilesCancel)}
			</Button>
		</div>
	);
}

/**
 * The main checkout the location's example places: the folder in the field where it is absolute, the
 * one the Server resolved while the field still spells that entry, else none, which shows an
 * example repository.
 */
function exampleRepository(
	folder: string,
	repository: WorktreeRepositorySettings | null,
): string | undefined {
	if (repository !== null && sameDirectorySpelling(folder, repository.root))
		return repository.directory;
	return WorkbenchDirectoryPathSchema.safeParse(folder).success ? folder : undefined;
}
