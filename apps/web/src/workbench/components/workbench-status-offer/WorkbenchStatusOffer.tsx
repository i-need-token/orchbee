import { Button } from '@orchbee/ui/components';
import type { MouseEvent, ReactNode } from 'react';

import styles from './WorkbenchStatusOffer.module.css';

interface WorkbenchStatusOfferProps<Answer extends string> {
	/** Each answer and its button label, in order. */
	readonly answers: readonly (readonly [answer: Answer, label: string])[];
	/** The web page the offer is about, which a press on the offer does not leave, as its Peek. */
	readonly contentId?: string | undefined;
	readonly message: string;
	readonly onAnswer: (answer: Answer) => void;
}

/** A pointer press on the offer leaves the focus where it is: in the terminal the person types in. */
function keepFocus(event: MouseEvent<HTMLElement>): void {
	event.preventDefault();
}

/**
 * Something the Workbench offers to do, with its answers, where Workbench notices show. It never
 * takes focus and stays until an answer or until what it offers goes away; the TUI shows the same
 * words on its status line.
 */
export function WorkbenchStatusOffer<Answer extends string>({
	answers,
	contentId,
	message,
	onAnswer,
}: WorkbenchStatusOfferProps<Answer>): ReactNode {
	return (
		<div
			className={styles['root']}
			data-content-id={contentId}
			data-slot='workbench-status-offer'
			onMouseDown={keepFocus}
		>
			<span className={styles['message']}>{message}</span>
			{answers.map(([answer, label]) => (
				<Button
					key={answer}
					data-answer={answer}
					onClick={() => onAnswer(answer)}
					size='xs'
					variant='outline'
				>
					{label}
				</Button>
			))}
		</div>
	);
}
