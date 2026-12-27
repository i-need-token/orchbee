import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import type {
	ConversationQuestion,
	ConversationQuestionOption,
} from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import type { QuestionDraft } from '../../types/request-draft';
import styles from './QuestionChoices.module.css';

interface QuestionChoicesProps {
	/** Names the inputs of one question apart from every other's. */
	readonly name: string;
	/** The element that holds the question, which names its options. */
	readonly labelledBy: string;
	readonly question: ConversationQuestion;
	readonly answer: QuestionDraft;
	/** The option focus lands on first; null for the first. */
	readonly landing: string | null;
	readonly disabled: boolean;
	/** The option pressed of a question that takes one, whose button is `pressed`. */
	readonly onChoose: (id: string, pressed: HTMLElement) => void;
	/** An option of a question that takes several was checked or cleared. */
	readonly onCheck: (id: string, checked: boolean) => void;
}

/** What an option says: its name with the Agent's recommendation, and what it means below. */
function OptionWords({
	option: { description, label, recommended },
}: {
	readonly option: ConversationQuestionOption;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['words']}>
			<span className={styles['label']}>
				{withoutDirectionControls(label)}
				{recommended ? (
					<span className={styles['recommended']}>
						{intl.formatMessage(agentConversationRequestsMessages.recommended)}
					</span>
				) : null}
			</span>
			{description === null ? null : (
				<span className={styles['description']}>{withoutDirectionControls(description)}</span>
			)}
		</span>
	);
}

/** Moves focus to the option before or after the focused one, around the list's ends. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	const options = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-option]')];
	const at = options.findIndex((option) => option === document.activeElement);
	const step = event.key === 'ArrowDown' ? 1 : -1;
	const next = options[(at + step + options.length) % options.length];
	if (at === -1 || next === undefined) return;
	event.preventDefault();
	next.focus();
}

/**
 * The answers the Agent offers to a question, in rows: one press gives the answer where it takes one,
 * and where it takes several each row checks its own, with the number of its key at its end. An
 * option's preview shows while it is pointed at or focused, otherwise the chosen one's.
 */
export function QuestionChoices({
	answer,
	disabled,
	labelledBy,
	landing,
	name,
	onCheck,
	onChoose,
	question: { multiple, options },
}: QuestionChoicesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [pointed, setPointed] = useState<string | null>(null);
	const previewed =
		options.find((option) => option.id === pointed && option.preview !== null) ??
		options.find((option) => answer.chosen.includes(option.id) && option.preview !== null) ??
		null;
	const leave = () => setPointed(null);
	return (
		<>
			<div
				aria-labelledby={labelledBy}
				className={styles['options']}
				role='group'
				onKeyDown={moveFocus}
			>
				{options.map((option, index) => {
					const checked = answer.chosen.includes(option.id);
					const lands = option.id === landing ? '' : undefined;
					const point = () => setPointed(option.id);
					const number = (
						<span aria-hidden className={styles['number']}>
							{index + 1}
						</span>
					);
					if (!multiple) {
						return (
							<button
								key={option.id}
								aria-pressed={checked}
								className={styles['option']}
								data-landing={lands}
								data-option=''
								disabled={disabled}
								type='button'
								onBlur={leave}
								onClick={(event) => onChoose(option.id, event.currentTarget)}
								onFocus={point}
								onMouseEnter={point}
								onMouseLeave={leave}
							>
								<OptionWords option={option} />
								{number}
							</button>
						);
					}
					return (
						<label
							key={option.id}
							className={styles['option']}
							onBlur={leave}
							onFocus={point}
							onMouseEnter={point}
							onMouseLeave={leave}
						>
							<input
								checked={checked}
								className={styles['control']}
								data-landing={lands}
								data-option=''
								disabled={disabled}
								name={name}
								type='checkbox'
								onChange={(event) => onCheck(option.id, event.currentTarget.checked)}
							/>
							<OptionWords option={option} />
							{number}
						</label>
					);
				})}
			</div>
			{previewed === null || previewed.preview === null ? null : (
				<figure className={styles['preview']}>
					<figcaption className={styles['caption']}>
						{intl.formatMessage(agentConversationRequestsMessages.previewOf, {
							option: withoutDirectionControls(previewed.label),
						})}
					</figcaption>
					<pre className={styles['code']}>{previewed.preview}</pre>
				</figure>
			)}
		</>
	);
}
