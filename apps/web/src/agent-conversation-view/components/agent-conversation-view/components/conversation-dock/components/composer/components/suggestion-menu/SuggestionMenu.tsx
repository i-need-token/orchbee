import {
	agentConversationComposerMessages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import { Fragment, type ReactNode } from 'react';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
	ConversationSuggestion,
} from '../../../../../../../../../agent-conversation-model';
import { agentName } from '../../../../../../utils/agentName';
import styles from './SuggestionMenu.module.css';

interface SuggestionMenuProps {
	readonly id: string;
	readonly source: AgentConversationSource;
	readonly trigger: '/' | '@';
	/** What was typed after the `@` or `/`. */
	readonly query: string;
	/** As ranked, the best first. */
	readonly suggestions: readonly ConversationSuggestion[];
	/** The names of the commands used lately, which head the menu while nothing is typed. */
	readonly recent: readonly string[];
	/** Whether more may still arrive. */
	readonly more: boolean;
	readonly highlight: string | null;
	/** The element id of a suggestion, which the input box names as the one highlighted. */
	readonly optionId: (suggestionId: string) => string;
	readonly onPoint: (suggestionId: string) => void;
	readonly onTake: (suggestion: ConversationSuggestion) => void;
}

const messages = agentConversationComposerMessages;

const GROUPS: Readonly<Record<ConversationCommandGroup, MessageDescriptor>> = {
	agent: messages.commandGroupAgent,
	conversation: messages.commandGroupConversation,
	model: messages.commandGroupModel,
	skill: messages.commandGroupSkill,
	view: messages.commandGroupView,
	yours: messages.commandGroupYours,
};

/** The section a command heads under while nothing is typed after the `/`. */
type Section = ConversationCommandGroup | 'recent';

/**
 * The files after `@` or the commands after `/` that match what was typed, above the input box, which
 * keeps focus: the arrow keys move the highlight, Enter or Tab takes it, Escape closes the menu.
 * Pressing a suggestion takes it without taking focus from the box. With nothing typed after the `/`,
 * the commands stand under what they are for, those used lately first; once a name is typed, they are
 * one list by how well the name matches, each with its group faint at its end. A command shows what it
 * takes after its name and what choosing it does.
 */
export function SuggestionMenu({
	highlight,
	id,
	more,
	onPoint,
	onTake,
	optionId,
	query,
	recent,
	source,
	suggestions,
	trigger,
}: SuggestionMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const files = trigger === '@';
	const agent = agentName(intl, source);
	const sections = !files && query === '';
	const groupName = (group: Section): string =>
		group === 'recent'
			? intl.formatMessage(messages.commandGroupRecent)
			: intl.formatMessage(GROUPS[group], { agent });
	let status: string | null = null;
	if (suggestions.length === 0) {
		if (more) status = intl.formatMessage(messages.suggestionLooking);
		else if (files) status = intl.formatMessage(messages.suggestionNoFiles);
		else status = intl.formatMessage(messages.suggestionNoCommands);
	} else if (more) status = intl.formatMessage(messages.suggestionMore);
	let previous: Section | null = null;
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
					const group = suggestion.group;
					let section: Section | null = group;
					if (sections && recent.includes(suggestion.name)) section = 'recent';
					const heads = sections && section !== null && section !== previous;
					previous = section;
					return (
						<Fragment key={suggestion.id}>
							{heads && section !== null ? (
								<div aria-hidden className={styles['heading']}>
									{groupName(section)}
								</div>
							) : null}
							<div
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
								{suggestion.kind === 'command' ? null : (
									<span className={styles['icon']}>
										<ProductIcon name={suggestion.kind === 'folder' ? 'folder' : 'file'} />
									</span>
								)}
								<span className={styles['name']} dir='auto'>
									{suggestion.kind === 'command' ? `/${suggestion.name}` : suggestion.name}
								</span>
								{suggestion.hint === null ? null : (
									<span className={styles['hint']} dir='auto'>
										{suggestion.hint}
									</span>
								)}
								{suggestion.description === null ? null : (
									<span className={styles['description']} dir='auto'>
										{suggestion.description}
									</span>
								)}
								{sections || group === null ? null : (
									<span className={styles['group']}>{groupName(group)}</span>
								)}
							</div>
						</Fragment>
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
