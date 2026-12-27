import { agentConversationRequestsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardEvent, ReactNode } from 'react';

import type { ApprovalOption } from '../../../../../../../../../agent-conversation-model';
import type { OptionWording } from '../../../../../../utils/option-wording';
import styles from './OptionList.module.css';

interface OptionListProps {
	readonly options: readonly ApprovalOption[];
	/** Each option in Orchbee's words, or null to keep the Agent's alone. */
	readonly wording: (option: ApprovalOption) => OptionWording | null;
	/** The Agent's name, which an option that writes to its settings names. */
	readonly agent: string;
	/** The option focus lands on first, as the cursor in the Agent's terminal. */
	readonly landing: string | null;
	/** Whether an answer is on its way, which no other may then follow. */
	readonly busy: boolean;
	/** The option chosen, as the answer on its way or the one that asks what to say with it. */
	readonly chosen: string | null;
	/** An option was pressed, whose button is `answer`. */
	readonly onChoose: (option: ApprovalOption, answer: HTMLElement) => void;
}

/** Moves focus to the option before or after the focused one, around the list's ends. */
function moveFocus(event: KeyboardEvent<HTMLOListElement>): void {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	const buttons = [...event.currentTarget.querySelectorAll('button')];
	if (buttons.length === 0) return;
	const at = buttons.findIndex((button) => button === document.activeElement);
	const step = event.key === 'ArrowDown' ? 1 : -1;
	const next = buttons[(at + step + buttons.length) % buttons.length];
	if (next === undefined) return;
	event.preventDefault();
	next.focus();
}

/**
 * The answers the Agent offers, as many and in the order its terminal lists them, each a button
 * that answers with it, its number for the keys at its end: in Orchbee's words with the Agent's own
 * small below where Orchbee can tell what it does and the Agent words it, otherwise in the Agent's
 * words alone. The Agents word theirs in English, so that an interface in English leaves out those
 * that would only say the same again. An option that writes to the Agent's settings says so, and one
 * the Agent marks dangerous is red. While the answer is on its way, the chosen option stays lit and
 * the rest gray.
 */
export function OptionList({
	agent,
	busy,
	chosen,
	landing,
	onChoose,
	options,
	wording,
}: OptionListProps): ReactNode {
	const intl = useOrchbeeIntl();
	const english = intl.locale.startsWith('en');
	return (
		<ol className={styles['options']} onKeyDown={moveFocus}>
			{options.map((option, index) => {
				const worded = wording(option);
				const repeats = worded !== null && (option.original === '' || (english && worded.whole));
				return (
					<li key={option.id}>
						<button
							className={styles['option']}
							data-chosen={chosen === option.id ? '' : undefined}
							data-danger={option.danger ? '' : undefined}
							data-landing={option.id === landing ? '' : undefined}
							data-option=''
							disabled={busy}
							type='button'
							onClick={(event) => onChoose(option, event.currentTarget)}
						>
							<span className={styles['words']}>
								<span className={styles['label']}>
									{worded === null
										? option.original
										: intl.formatMessage(worded.message, worded.values)}
								</span>
								{worded === null || repeats ? null : (
									<span className={styles['original']}>{option.original}</span>
								)}
								{option.writesAgentConfig ? (
									<span className={styles['note']}>
										{intl.formatMessage(agentConversationRequestsMessages.writesSettings, {
											agent,
										})}
									</span>
								) : null}
								{option.danger ? (
									<span className={styles['danger']}>
										{intl.formatMessage(agentConversationRequestsMessages.danger, { agent })}
									</span>
								) : null}
							</span>
							<span aria-hidden className={styles['number']}>
								{index + 1}
							</span>
						</button>
					</li>
				);
			})}
		</ol>
	);
}
