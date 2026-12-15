import type { ReactNode } from 'react';

import styles from './SegmentedChoice.module.css';

interface SegmentedChoiceProps<Value extends number | string> {
	readonly label: string;
	readonly options: readonly { readonly label: string; readonly value: Value }[];
	readonly value: Value;
	readonly onChange: (value: Value) => void;
}

/** One of a few options, side by side under its label, the chosen one filled. */
export function SegmentedChoice<Value extends number | string>({
	label,
	onChange,
	options,
	value,
}: SegmentedChoiceProps<Value>): ReactNode {
	return (
		<fieldset className={styles['root']}>
			<legend className={styles['label']}>{label}</legend>
			<div className={styles['options']}>
				{options.map((option) => (
					<button
						key={option.value}
						aria-pressed={option.value === value}
						className={styles['option']}
						type='button'
						onClick={() => onChange(option.value)}
					>
						{option.label}
					</button>
				))}
			</div>
		</fieldset>
	);
}
