import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useState, type ReactNode } from 'react';

import type { ConversationQuestion } from '../../../../../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../../../../../agent-conversation-policy';
import { plainText } from '../../../../../../utils/plainText';
import type { QuestionDraft } from '../../types/request-draft';
import styles from './QuestionChoices.module.css';

interface QuestionChoicesProps {
	/** The Agent's name, as the note for it names it. */
	readonly agent: string;
	/** Names the inputs of one question apart from every other's. */
	readonly name: string;
	/** The element that holds the question, which names its options. */
	readonly labelledBy: string;
	readonly question: ConversationQuestion;
	readonly answer: QuestionDraft;
	/** The option focus lands on first; null for the first input. */
	readonly landing: string | null;
	readonly disabled: boolean;
	readonly onAnswer: (change: (answer: QuestionDraft) => QuestionDraft) => void;
	/** Submits the answer, as a double click on an option already chosen does. */
	readonly onSubmit: () => void;
}

/**
 * The answers to a question: its options as radio buttons, or checkboxes where several may be
 * chosen, each with its number, its description and the Agent's recommendation; a line of the
 * person's own last, where typing chooses it; and a note, where the Agent takes one. An option's
 * preview shows while it is pointed at or focused, otherwise the chosen one's. A question without
 * options takes words alone.
 */
export function QuestionChoices({
	agent,
	answer,
	disabled,
	labelledBy,
	landing,
	name,
	onAnswer,
	onSubmit,
	question,
}: QuestionChoicesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [pointed, setPointed] = useState<string | null>(null);
	const messages = agentConversationRequestsMessages;
	const { multiple, options } = question;
	const choose = (id: string, checked: boolean): void => {
		onAnswer((current) => {
			if (!multiple) return { ...current, chosen: [id], otherChosen: false };
			const rest = current.chosen.filter((chosen) => chosen !== id);
			return { ...current, chosen: checked ? [...rest, id] : rest };
		});
	};
	const chooseOwn = (checked: boolean): void => {
		onAnswer((current) => ({
			...current,
			chosen: multiple || !checked ? current.chosen : [],
			otherChosen: checked,
		}));
	};
	const typeOwn = (text: string): void => {
		const other = plainText(text);
		onAnswer((current) => {
			const typed = other.trim() !== '';
			const chosen = !multiple && typed ? [] : current.chosen;
			return { ...current, chosen, other, otherChosen: typed || current.otherChosen };
		});
	};
	let note: ReactNode = null;
	if (question.allowsNote && answer.note === null) {
		note = (
			<button
				className={styles['addNote']}
				disabled={disabled}
				type='button'
				onClick={() => onAnswer((current) => ({ ...current, note: '' }))}
			>
				{intl.formatMessage(messages.addNote)}
			</button>
		);
	} else if (question.allowsNote && answer.note !== null) {
		note = (
			<input
				aria-label={intl.formatMessage(messages.notePlaceholder, { agent })}
				autoFocus
				className={styles['text']}
				disabled={disabled}
				placeholder={intl.formatMessage(messages.notePlaceholder, { agent })}
				type='text'
				value={answer.note}
				onChange={(event) => {
					const text = plainText(event.currentTarget.value);
					onAnswer((current) => ({ ...current, note: text }));
				}}
			/>
		);
	}
	if (options.length === 0) {
		return (
			<div className={styles['root']}>
				<input
					aria-labelledby={labelledBy}
					className={styles['text']}
					data-landing=''
					disabled={disabled}
					placeholder={intl.formatMessage(messages.answerPlaceholder)}
					type='text'
					value={answer.other}
					onChange={(event) => typeOwn(event.currentTarget.value)}
				/>
				{note}
			</div>
		);
	}
	const type = multiple ? 'checkbox' : 'radio';
	const previewed =
		options.find((option) => option.id === pointed && option.preview !== null) ??
		options.find((option) => answer.chosen.includes(option.id) && option.preview !== null) ??
		null;
	return (
		<div className={styles['root']}>
			<div
				aria-labelledby={labelledBy}
				className={styles['options']}
				role={multiple ? 'group' : 'radiogroup'}
			>
				{options.map((option, index) => {
					const checked = answer.chosen.includes(option.id);
					return (
						<label
							key={option.id}
							className={styles['option']}
							data-checked={checked ? '' : undefined}
							onBlur={() => setPointed(null)}
							onDoubleClick={() => {
								if (answer.chosen.includes(option.id)) onSubmit();
							}}
							onFocus={() => setPointed(option.id)}
							onMouseEnter={() => setPointed(option.id)}
							onMouseLeave={() => setPointed(null)}
						>
							<input
								checked={checked}
								className={styles['control']}
								data-landing={option.id === landing ? '' : undefined}
								data-option=''
								disabled={disabled}
								name={name}
								type={type}
								onChange={(event) => choose(option.id, event.currentTarget.checked)}
							/>
							<span aria-hidden className={styles['number']}>
								{index + 1}
							</span>
							<span className={styles['words']}>
								<span className={styles['label']}>
									{withoutDirectionControls(option.label)}
									{option.recommended ? (
										<span className={styles['recommended']}>
											{intl.formatMessage(messages.recommended)}
										</span>
									) : null}
								</span>
								{option.description === null ? null : (
									<span className={styles['description']}>
										{withoutDirectionControls(option.description)}
									</span>
								)}
							</span>
						</label>
					);
				})}
				{question.allowsOther ? (
					<div
						className={styles['option']}
						data-checked={answer.otherChosen ? '' : undefined}
						data-own=''
					>
						<input
							aria-label={intl.formatMessage(messages.otherPlaceholder)}
							checked={answer.otherChosen}
							className={styles['control']}
							data-option=''
							disabled={disabled}
							name={name}
							type={type}
							onChange={(event) => chooseOwn(event.currentTarget.checked)}
						/>
						<span aria-hidden className={styles['number']}>
							{options.length + 1}
						</span>
						<input
							aria-label={intl.formatMessage(messages.otherPlaceholder)}
							className={styles['own']}
							disabled={disabled}
							placeholder={intl.formatMessage(messages.otherPlaceholder)}
							type='text'
							value={answer.other}
							onChange={(event) => typeOwn(event.currentTarget.value)}
						/>
					</div>
				) : null}
			</div>
			{previewed === null || previewed.preview === null ? null : (
				<figure className={styles['preview']}>
					<figcaption className={styles['caption']}>
						{intl.formatMessage(messages.previewOf, {
							option: withoutDirectionControls(previewed.label),
						})}
					</figcaption>
					<pre className={styles['code']}>{previewed.preview}</pre>
				</figure>
			)}
			{note}
		</div>
	);
}
