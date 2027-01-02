import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, Input, ProductIcon } from '@orchbee/ui/components';
import { useId, useState, type ReactNode } from 'react';

import type { WorkbenchProjectFolderAcquisition } from '../../../../types/workbench-project-folder-acquisition';
import type {
	WorkbenchRepository,
	WorkbenchRepositorySurvey,
} from '../../../../types/workbench-repositories';
import styles from './AnotherRepository.module.css';

interface AnotherRepositoryProps {
	/** Absent where the host offers no folder picker, so the folder's path is typed. */
	readonly folderPicker: WorkbenchProjectFolderAcquisition | undefined;
	readonly onFound: (repositories: readonly WorkbenchRepository[]) => void;
	readonly repositoriesIn: (directory: string) => Promise<WorkbenchRepositorySurvey | null>;
}

/**
 * Adds the repositories of another folder to the form: one that the person selects, or whose path
 * they type in a field that takes the button's place.
 */
export function AnotherRepository({
	folderPicker,
	onFound,
	repositoriesIn,
}: AnotherRepositoryProps): ReactNode {
	const intl = useOrchbeeIntl();
	const errorId = useId();
	const [path, setPath] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	/** The folder in which no repository was found. */
	const [empty, setEmpty] = useState<string | null>(null);
	const look = async (directory: string): Promise<void> => {
		setBusy(true);
		const survey = await repositoriesIn(directory);
		setBusy(false);
		if (survey === null || survey.repositories.length === 0) {
			setEmpty(directory);
			return;
		}
		setPath(null);
		onFound(survey.repositories);
	};
	const select = async (): Promise<void> => {
		setEmpty(null);
		if (folderPicker === undefined) {
			setPath('');
			return;
		}
		setBusy(true);
		const selected = await folderPicker.selectExistingFolder();
		setBusy(false);
		// Where the picker fails, the folder can still be typed.
		if (selected.kind === 'failed') setPath('');
		if (selected.kind === 'selected') await look(selected.path);
	};
	const typed = path?.trim() ?? '';
	const submit = (): void => {
		if (typed !== '' && !busy) void look(typed);
	};
	const fieldLabel = intl.formatMessage(workbenchMessages.worktreeFormRepositoryFolder);
	return (
		<div className={styles['root']}>
			{path === null ? (
				<Button
					className={styles['button']}
					disabled={busy}
					size='xs'
					type='button'
					variant='ghost'
					onClick={() => void select()}
				>
					<ProductIcon name='add' />
					{intl.formatMessage(workbenchMessages.worktreeFormAnotherRepository)}
				</Button>
			) : (
				<div className={styles['field']}>
					<Input
						aria-describedby={empty === null ? undefined : errorId}
						aria-invalid={empty !== null || undefined}
						aria-label={fieldLabel}
						autoCapitalize='off'
						autoComplete='off'
						autoCorrect='off'
						// The press that asked for the field is where the person goes on.
						autoFocus
						data-code-like='true'
						placeholder={fieldLabel}
						size='xs'
						spellCheck={false}
						value={path}
						onChange={(event) => {
							setEmpty(null);
							setPath(event.currentTarget.value);
						}}
						onKeyDown={(event) => {
							if (event.key !== 'Enter' && event.key !== 'Escape') return;
							// Both are about this folder, not the form around it.
							event.preventDefault();
							if (event.key === 'Enter') submit();
							else setPath(null);
						}}
					/>
					<Button
						disabled={busy || typed === ''}
						size='xs'
						type='button'
						variant='outline'
						onClick={submit}
					>
						{intl.formatMessage(workbenchMessages.worktreeFormAdd)}
					</Button>
				</div>
			)}
			{empty === null ? null : (
				<p className={styles['error']} id={errorId} role='alert'>
					{intl.formatMessage(workbenchMessages.worktreeFormNoRepository, { path: empty })}
				</p>
			)}
		</div>
	);
}
