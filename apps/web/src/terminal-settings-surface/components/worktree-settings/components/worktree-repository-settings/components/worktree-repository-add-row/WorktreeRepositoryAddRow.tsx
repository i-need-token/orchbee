import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button, Input, ProductIcon } from '@orchbee/ui/components';
import { WorkbenchDirectoryPathSchema } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import { useSettingsDraft } from '../../../../../../hooks/useSettingsDraft';
import type { TerminalSettingsFolderPicker } from '../../../../../../types/terminal-settings-surface';
import { SettingFailure } from '../../../../../setting-failure/SettingFailure';
import styles from './WorktreeRepositoryAddRow.module.css';

const UNDER_HOME = /^~(?:$|[/\\])/u;

interface WorktreeRepositoryAddRowProps {
	readonly disabled: boolean;
	readonly onAdd: (root: string) => void;
	readonly selectFolder: TerminalSettingsFolderPicker | undefined;
}

/**
 * The card's last line: Add repository opens the host's folder dialog, or a path box in its own
 * place where there is none or it does not open.
 */
export function WorktreeRepositoryAddRow({
	disabled,
	onAdd,
	selectFolder,
}: WorktreeRepositoryAddRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [asking, setAsking] = React.useState<'dialog' | 'path' | null>(null);
	const [path, setPath] = React.useState('');
	const [refused, setRefused] = React.useState(false);
	useSettingsDraft(path.trim() !== '');
	// The action takes the keys back from the path box it was open in.
	const returning = React.useRef(false);
	const action = (element: HTMLButtonElement | null): void => {
		if (element === null || !returning.current) return;
		returning.current = false;
		element.focus();
	};
	const leavePathBox = (): void => {
		returning.current = true;
		setAsking(null);
		setPath('');
		setRefused(false);
	};
	const ask = async (): Promise<void> => {
		if (asking !== null) return;
		if (selectFolder === undefined) {
			setAsking('path');
			return;
		}
		setAsking('dialog');
		const answer = await selectFolder().catch(() => null);
		if (answer === null || answer.kind === 'failed') {
			setAsking('path');
			return;
		}
		setAsking(null);
		if (answer.kind === 'selected') onAdd(answer.path);
	};
	const add = intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesAdd);
	if (asking !== 'path') {
		return (
			<button
				ref={action}
				className={styles['action']}
				data-settings-row
				disabled={disabled}
				type='button'
				onClick={() => {
					void ask();
				}}
			>
				<ProductIcon name='add' />
				{add}
			</button>
		);
	}
	const label = intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesFolder);
	return (
		<form
			className={styles['pathBox']}
			data-settings-row
			onSubmit={(event) => {
				event.preventDefault();
				const root = path.trim();
				if (!UNDER_HOME.test(root) && !WorkbenchDirectoryPathSchema.safeParse(root).success) {
					setRefused(true);
					return;
				}
				leavePathBox();
				onAdd(root);
			}}
		>
			<Input
				ref={focusOnMount}
				aria-invalid={refused || undefined}
				aria-label={label}
				autoCapitalize='off'
				autoComplete='off'
				autoCorrect='off'
				className={styles['path']}
				data-code-like='true'
				placeholder={label}
				size='sm'
				spellCheck={false}
				value={path}
				onChange={(event) => {
					setPath(event.currentTarget.value);
					setRefused(false);
				}}
				onKeyDown={(event) => {
					if (event.key !== 'Escape') return;
					event.preventDefault();
					leavePathBox();
				}}
			/>
			<Button disabled={disabled || path.trim() === ''} size='sm' type='submit'>
				{add}
			</Button>
			<SettingFailure
				message={
					refused
						? intl.formatMessage(terminalSettingsMessages.pageWorktreeRepositoriesFolderInvalid)
						: null
				}
			/>
		</form>
	);
}

/** The path box opens on request, so the path is the next thing typed. */
function focusOnMount(element: HTMLInputElement | null): void {
	element?.focus();
}
