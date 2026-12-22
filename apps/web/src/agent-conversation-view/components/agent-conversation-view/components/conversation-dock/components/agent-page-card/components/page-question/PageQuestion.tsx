import { Button } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { useArmed } from '../../../../hooks/useArmed';
import styles from './PageQuestion.module.css';

interface PageQuestionProps {
	/** Another value for each question, which takes no answer in its first half second. */
	readonly id: string;
	readonly question: string;
	/** The answers: the one that changes nothing, and the one that goes on. */
	readonly no: string;
	readonly yes: string;
	/** Whether a yes takes something away. */
	readonly destructive: boolean;
	/** Whether an answer is on its way already, which another one never overtakes. */
	readonly busy: boolean;
	readonly onAnswer: (yes: boolean) => void;
	/** What the person should know before they answer. */
	readonly children?: ReactNode;
}

/**
 * A question in the place of what a page of the Agent's holds, with its two answers, the one that
 * changes nothing first, where focus lands.
 */
export function PageQuestion({
	busy,
	children,
	destructive,
	id,
	no,
	onAnswer,
	question,
	yes,
}: PageQuestionProps): ReactNode {
	const armed = useArmed(id);
	const answer = (goesOn: boolean): void => {
		if (armed() && !busy) onAnswer(goesOn);
	};
	return (
		<div className={styles['root']}>
			<p className={styles['question']} dir='auto'>
				{question}
			</p>
			{children}
			<div className={styles['answers']}>
				<Button data-page-ask='' size='sm' variant='secondary' onClick={() => answer(false)}>
					{no}
				</Button>
				<Button
					size='sm'
					variant={destructive ? 'destructive' : 'default'}
					onClick={() => answer(true)}
				>
					{yes}
				</Button>
			</div>
		</div>
	);
}
