import { Checkbox } from '@orchbee/ui/components';
import * as React from 'react';

import styles from './WorkbenchDialogOption.module.css';

interface WorkbenchDialogOptionProps {
	readonly checked: boolean;
	/** What a ticked box does, where its label alone does not say it. */
	readonly description?: string | undefined;
	/** The rest of the dialog gives the box nothing to do yet. */
	readonly disabled?: boolean | undefined;
	readonly label: string;
	readonly onCheckedChange: (checked: boolean) => void;
}

/** The one box a dialog offers above its answers, with what it does beneath its label. */
export function WorkbenchDialogOption({
	checked,
	description,
	disabled = false,
	label,
	onCheckedChange,
}: WorkbenchDialogOptionProps): React.ReactNode {
	const effect = React.useId();
	return (
		<div className={styles['option']}>
			<label className={styles['checkbox']} data-disabled={disabled || undefined}>
				<Checkbox
					aria-describedby={description === undefined ? undefined : effect}
					checked={checked}
					disabled={disabled}
					onCheckedChange={onCheckedChange}
				/>
				{label}
			</label>
			{description === undefined ? null : (
				<p className={styles['effect']} id={effect}>
					{description}
				</p>
			)}
		</div>
	);
}
