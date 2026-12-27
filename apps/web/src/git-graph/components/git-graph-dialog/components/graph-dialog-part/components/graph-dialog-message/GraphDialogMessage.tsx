import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Textarea } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './GraphDialogMessage.module.css';

interface GraphDialogMessageProps {
	readonly describedBy: string | undefined;
	/** The part of the dialog it belongs to, where the dialog may wait for it. */
	readonly field: string | undefined;
	readonly id?: string | undefined;
	readonly invalid: boolean;
	/** Its accessible name, where no label beside it says it. */
	readonly label?: string | undefined;
	/** The lines that show before it grows with its text. */
	readonly lines: number;
	readonly onChange: (value: string) => void;
	/** Null while the message to start with is read. */
	readonly value: string | null;
}

/** A message of a commit, a tag or a stash, which may have several lines. */
export function GraphDialogMessage({
	describedBy,
	field,
	id,
	invalid,
	label,
	lines,
	onChange,
	value,
}: GraphDialogMessageProps): ReactNode {
	const intl = useOrchbeeIntl();
	const reading = value === null;
	return (
		<Textarea
			aria-busy={reading}
			aria-describedby={describedBy}
			aria-invalid={invalid}
			aria-label={label}
			className={styles['root']}
			data-dialog-field={field}
			id={id}
			placeholder={
				reading ? intl.formatMessage(gitGraphOperationsMessages.dialogReading) : undefined
			}
			readOnly={reading}
			rows={lines}
			value={value ?? ''}
			onChange={(event) => onChange(event.currentTarget.value)}
		/>
	);
}
