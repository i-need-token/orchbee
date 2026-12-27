import type { ReactNode } from 'react';

import { plainText } from '../../../../../../utils/plainText';
import styles from './FeedbackInput.module.css';

interface FeedbackInputProps {
	/** Whether it takes the keys as it opens, as where the person asked for it. */
	readonly autoFocus?: boolean | undefined;
	readonly disabled?: boolean | undefined;
	/** The element that holds the question it answers; undefined where the placeholder names it. */
	readonly labelledBy?: string | undefined;
	/** Whether focus lands in it first, as where words are the only answer. */
	readonly landing?: boolean | undefined;
	/** What to write. */
	readonly placeholder: string;
	readonly value: string;
	readonly onChange: (value: string) => void;
}

/**
 * A line for the person's own words to the Agent at a card's foot, where the input box's text is
 * otherwise; Enter sends it, as the input box sends a message.
 */
export function FeedbackInput({
	autoFocus,
	disabled,
	labelledBy,
	landing,
	onChange,
	placeholder,
	value,
}: FeedbackInputProps): ReactNode {
	return (
		<input
			aria-label={labelledBy === undefined ? placeholder : undefined}
			aria-labelledby={labelledBy}
			autoFocus={autoFocus}
			className={styles['input']}
			data-landing={landing === true ? '' : undefined}
			disabled={disabled}
			placeholder={placeholder}
			type='text'
			value={value}
			onChange={(event) => onChange(plainText(event.currentTarget.value))}
		/>
	);
}
