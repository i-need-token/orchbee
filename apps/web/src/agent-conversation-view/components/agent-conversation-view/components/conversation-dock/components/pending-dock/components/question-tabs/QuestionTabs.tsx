import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { KeyboardEvent, ReactNode } from 'react';

import type { ConversationQuestion } from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import styles from './QuestionTabs.module.css';

interface QuestionTabsProps {
	readonly questions: readonly ConversationQuestion[];
	/** The question that shows, by its place. */
	readonly current: number;
	/** Whether the person answered the question at a place. */
	readonly answered: (index: number) => boolean;
	readonly onSelect: (index: number) => void;
}

/** The place a key moves the selected tab to, or null for a key that does not move it. */
function movedTo(key: string, current: number, count: number): number | null {
	if (key === 'ArrowRight' || key === 'ArrowDown') return (current + 1) % count;
	if (key === 'ArrowLeft' || key === 'ArrowUp') return (current - 1 + count) % count;
	if (key === 'Home') return 0;
	if (key === 'End') return count - 1;
	return null;
}

/**
 * A tab for each of several questions, which shows it: its short label, or where it stands among
 * them where the Agent gives none, with a check once answered. The row is one stop for the Tab key;
 * the arrow keys move between its tabs.
 */
export function QuestionTabs({
	answered,
	current,
	onSelect,
	questions,
}: QuestionTabsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const move = (event: KeyboardEvent<HTMLDivElement>): void => {
		const next = movedTo(event.key, current, questions.length);
		if (next === null) return;
		event.preventDefault();
		onSelect(next);
		event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
	};
	return (
		<div
			aria-label={intl.formatMessage(agentConversationRequestsMessages.questionTabs)}
			className={styles['tabs']}
			role='tablist'
			onKeyDown={move}
		>
			{questions.map((question, index) => {
				const done = answered(index);
				return (
					<button
						key={question.id}
						aria-selected={index === current}
						className={styles['tab']}
						role='tab'
						tabIndex={index === current ? 0 : -1}
						type='button'
						onClick={() => onSelect(index)}
					>
						<span className={styles['label']}>
							{question.header === null
								? intl.formatMessage(agentConversationRequestsMessages.questionPosition, {
										count: questions.length,
										index: index + 1,
									})
								: withoutDirectionControls(question.header)}
						</span>
						{done ? (
							<span
								aria-label={intl.formatMessage(agentConversationRequestsMessages.answered)}
								className={styles['check']}
								role='img'
							>
								<ProductIcon name='check' />
							</span>
						) : null}
					</button>
				);
			})}
		</div>
	);
}
