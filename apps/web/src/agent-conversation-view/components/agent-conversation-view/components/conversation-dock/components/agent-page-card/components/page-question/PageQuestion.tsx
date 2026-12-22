import { Button } from '@orchbee/ui/components';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { useArmed } from '../../../../hooks/useArmed';
import styles from './PageQuestion.module.css';

interface PageQuestionProps {
	/** Another value for each question, which takes no answer in its first half second. */
	readonly id: string;
	readonly question: string;
	/** The answers: the one that changes nothing, and the one that goes on. */
	readonly no: string;
	readonly yes: string;
	/** Another way to go on, between the two, which takes less away. */
	readonly less?: { readonly label: string; readonly onPick: () => void } | undefined;
	/** Whether a yes takes something away. */
	readonly destructive: boolean;
	/** Whether anything the person did on the page is still under way, an answer among it. */
	readonly busy: boolean;
	readonly onAnswer: (yes: boolean) => void;
	/** What the person should know before they answer. */
	readonly children?: ReactNode;
}

/**
 * A question in the place of what a page of the Agent's holds, with its answers, the one that changes
 * nothing first, where focus lands. An answer waits its turn behind the press that led to the
 * question, and another one never overtakes it.
 */
export function PageQuestion({
	busy,
	children,
	destructive,
	id,
	less,
	no,
	onAnswer,
	question,
	yes,
}: PageQuestionProps): ReactNode {
	const armed = useArmed(id);
	/** The question answered last, until nothing is under way any more; null for none. */
	const answered = useRef<string | null>(null);
	useLayoutEffect(() => {
		if (!busy) answered.current = null;
	}, [busy]);
	const pick = (then: () => void): void => {
		if (!armed() || answered.current === id) return;
		answered.current = id;
		then();
	};
	return (
		<div className={styles['root']}>
			<p className={styles['question']} dir='auto'>
				{question}
			</p>
			{children}
			<div className={styles['answers']}>
				<Button
					data-page-ask=''
					size='sm'
					variant='secondary'
					onClick={() => pick(() => onAnswer(false))}
				>
					{no}
				</Button>
				{less === undefined ? null : (
					<Button size='sm' variant='secondary' onClick={() => pick(less.onPick)}>
						{less.label}
					</Button>
				)}
				<Button
					size='sm'
					variant={destructive ? 'destructive' : 'default'}
					onClick={() => pick(() => onAnswer(true))}
				>
					{yes}
				</Button>
			</div>
		</div>
	);
}
