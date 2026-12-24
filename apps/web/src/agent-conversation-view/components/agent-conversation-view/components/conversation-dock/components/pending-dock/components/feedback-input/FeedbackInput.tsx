import type { ReactNode } from 'react';

import { plainText } from '../../../../../../utils/plainText';
import styles from './FeedbackInput.module.css';

interface FeedbackInputProps {
	/** What to write, which also names the box. */
	readonly placeholder: string;
	readonly value: string;
	readonly onChange: (value: string) => void;
}

/**
 * A line for what the person tells the Agent along with their answer, which takes focus as it
 * opens; Enter sends it with the answer, as the input box sends a message.
 */
export function FeedbackInput({ onChange, placeholder, value }: FeedbackInputProps): ReactNode {
	return (
		<input
			aria-label={placeholder}
			autoFocus
			className={styles['input']}
			placeholder={placeholder}
			type='text'
			value={value}
			onChange={(event) => onChange(plainText(event.currentTarget.value))}
		/>
	);
}
