import { agentConversationComposerMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon, type ProductIconName } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ConversationSuggestion } from '../../../../../../../../../agent-conversation-model';
import styles from './SuggestionMenu.module.css';

interface SuggestionMenuProps {
	readonly id: string;
	readonly trigger: '/' | '@';
	/** As ranked, the best first. */
	readonly suggestions: readonly ConversationSuggestion[];
	/** Whether more may still arrive. */
	readonly more: boolean;
	readonly highlight: string | null;
	/** The element id of a suggestion, which the input box names as the one highlighted. */
	readonly optionId: (suggestionId: string) => string;
	readonly onPoint: (suggestionId: string) => void;
	readonly onTake: (suggestion: ConversationSuggestion) => void;
}

const messages = agentConversationComposerMessages;

const ICONS: Readonly<Record<ConversationSuggestion['kind'], ProductIconName>> = {
	command: 'terminal',
	file: 'file',
	folder: 'folder',
};

/**
 * The files after `@` or the commands after `/` that match what was typed, above the input box, which
 * keeps focus: the arrow keys move the highlight, Enter or Tab takes it, Escape closes the menu.
 * Pressing a suggestion takes it without taking focus from the box.
 */
export function SuggestionMenu({
	highlight,
	id,
	more,
	onPoint,
	onTake,
	optionId,
	suggestions,
	trigger,
}: SuggestionMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const files = trigger === '@';
	let status: string | null = null;
	if (suggestions.length === 0) {
		if (more) status = intl.formatMessage(messages.suggestionLooking);
		else if (files) status = intl.formatMessage(messages.suggestionNoFiles);
		else status = intl.formatMessage(messages.suggestionNoCommands);
	} else if (more) status = intl.formatMessage(messages.suggestionMore);
	return (
		<div className={styles['root']}>
			<div
				aria-label={intl.formatMessage(
					files ? messages.suggestionFiles : messages.suggestionCommands,
				)}
				className={styles['list']}
				id={id}
				role='listbox'
			>
				{suggestions.map((suggestion) => {
					const highlighted = suggestion.id === highlight;
					return (
						<div
							key={suggestion.id}
							ref={(element) => {
								if (highlighted) element?.scrollIntoView({ block: 'nearest' });
							}}
							aria-selected={highlighted}
							className={styles['option']}
							id={optionId(suggestion.id)}
							role='option'
							onClick={() => onTake(suggestion)}
							onMouseDown={(event) => event.preventDefault()}
							onMouseMove={() => onPoint(suggestion.id)}
						>
							<span className={styles['icon']}>
								<ProductIcon name={ICONS[suggestion.kind]} />
							</span>
							<span className={styles['name']} dir='auto'>
								{suggestion.kind === 'command' ? `/${suggestion.name}` : suggestion.name}
							</span>
							{suggestion.description === null ? null : (
								<span className={styles['description']} dir='auto'>
									{suggestion.description}
								</span>
							)}
						</div>
					);
				})}
			</div>
			{status === null ? null : (
				<p className={styles['status']} role='status'>
					{status}
				</p>
			)}
		</div>
	);
}
