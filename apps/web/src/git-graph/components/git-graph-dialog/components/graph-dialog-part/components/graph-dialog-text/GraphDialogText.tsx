import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Field, FieldLabel, Input } from '@orchbee/ui/components';
import { useId, type ReactNode } from 'react';

import type { GraphDialogBlock } from '../../../../../../operations/types/graph-dialog';
import { GraphDialogMessage } from '../graph-dialog-message/GraphDialogMessage';
import styles from './GraphDialogText.module.css';

interface GraphDialogTextProps {
	/** Whether the person went on once, so that a missing text is asked for. */
	readonly attempted: boolean;
	readonly block: Extract<GraphDialogBlock, { kind: 'text' }>;
}

/** A name or a message a dialog asks for, checked while it is typed. */
export function GraphDialogText({ attempted, block }: GraphDialogTextProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	const noteId = useId();
	const {
		hint,
		label,
		missing,
		multiline = false,
		onChange,
		optional = false,
		problem,
		value,
	} = block;
	const error = problem ?? (attempted ? missing : undefined);
	const note = error ?? hint;
	const describedBy = note === undefined ? undefined : noteId;
	return (
		<Field className={styles['root']}>
			<FieldLabel className={styles['label']} htmlFor={id}>
				{optional ? intl.formatMessage(gitGraphOperationsMessages.dialogLabel, { label }) : label}
			</FieldLabel>
			{multiline ? (
				<GraphDialogMessage
					describedBy={describedBy}
					field={block.id}
					id={id}
					invalid={error !== undefined}
					lines={3}
					value={value}
					onChange={onChange}
				/>
			) : (
				<Input
					aria-describedby={describedBy}
					aria-invalid={error !== undefined}
					autoCapitalize='off'
					autoComplete='off'
					autoCorrect='off'
					className={styles['name']}
					data-dialog-field={block.id}
					id={id}
					spellCheck={false}
					type='text'
					value={value ?? ''}
					onChange={(event) => onChange(event.currentTarget.value)}
				/>
			)}
			{note === undefined ? null : (
				<p
					className={styles['note']}
					data-tone={error === undefined ? 'plain' : 'danger'}
					id={noteId}
					role={error === undefined ? undefined : 'alert'}
				>
					{note}
				</p>
			)}
		</Field>
	);
}
