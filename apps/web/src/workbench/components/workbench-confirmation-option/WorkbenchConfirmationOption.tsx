import { Checkbox } from '@orchbee/ui/components';
import * as React from 'react';

import styles from './WorkbenchConfirmationOption.module.css';

interface WorkbenchConfirmationOptionProps {
	readonly checked: boolean;
	/** What a ticked box does. */
	readonly description: string;
	readonly label: string;
	readonly onCheckedChange: (checked: boolean) => void;
}

/** The one box a question offers above its answers, with what it does beneath its label. */
export function WorkbenchConfirmationOption({
	checked,
	description,
	label,
	onCheckedChange,
}: WorkbenchConfirmationOptionProps): React.ReactNode {
	const effect = React.useId();
	return (
		<div className={styles['option']}>
			<label className={styles['checkbox']}>
				<Checkbox aria-describedby={effect} checked={checked} onCheckedChange={onCheckedChange} />
				{label}
			</label>
			<p className={styles['effect']} id={effect}>
				{description}
			</p>
		</div>
	);
}
