import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

import { CONVERSATION_LIMITS, textAtHand } from '../../../../conversation-display-policy';
import type { MessageRow } from '../../../../conversation-rows';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import { CopyButton } from '../copy-button/CopyButton';
import styles from './MessageBubble.module.css';

interface MessageBubbleProps {
	readonly row: MessageRow;
}

/** A web address in a message, up to the space or the closing mark that ends it. */
const ADDRESS = /https?:\/\/[^\s<>"'`）」』】]+[^\s<>"'`）」』】.,;:!?。，；：！？)\]]/gu;

/** A message's text with its web addresses as links the application opens. */
function linkedText(text: string, openLink: (href: string) => void): ReactNode[] {
	const nodes: ReactNode[] = [];
	let end = 0;
	for (const match of text.matchAll(ADDRESS)) {
		const start = match.index;
		const address = match[0];
		if (start > end) nodes.push(text.slice(end, start));
		const follow = (event: KeyboardEvent | MouseEvent): void => {
			event.preventDefault();
			openLink(address);
		};
		nodes.push(
			<a
				key={start}
				className={styles['link']}
				role='link'
				tabIndex={0}
				onClick={follow}
				onKeyDown={(event) => {
					if (event.key === 'Enter') follow(event);
				}}
			>
				{address}
			</a>,
		);
		end = start + address.length;
	}
	if (end < text.length) nodes.push(text.slice(end));
	return nodes;
}

/** What a command the person gave shows as: a slash command's name as a tag, or a shell command. */
function commandOf(
	text: string,
): { readonly kind: 'shell' | 'slash'; readonly name: string; readonly rest: string } | null {
	if (text.startsWith('! ')) return { kind: 'shell', name: text.slice(2), rest: '' };
	const match = /^(\/\S+)\s*([\s\S]*)$/u.exec(text);
	return match === null ? null : { kind: 'slash', name: match[1] ?? '', rest: match[2] ?? '' };
}

/**
 * A message the person sent, as a bubble on the right with its text as they wrote it: a long one
 * folds to its first lines, a command shows as one, and the message read partway through a turn
 * says so. Its time and a copy button show on hover.
 */
export function MessageBubble({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, togglePart } = useConversationView();
	const { message } = row;
	const content = useConversationText(message.text);
	const text = content?.kind === 'read' ? content.text : textAtHand(message.text);
	const lines = lineCount(text);
	const foldable = lines > CONVERSATION_LIMITS.messageLines;
	const folded = foldable && !row.parts.has('all');
	const command = message.via === 'command' ? commandOf(text) : null;
	let body: ReactNode;
	if (command?.kind === 'shell') {
		body = intl.formatMessage(agentConversationMessages.ranCommand, {
			command: (
				<code key='command' className={styles['code']}>
					{command.name}
				</code>
			),
		});
	} else if (command?.kind === 'slash') {
		body = (
			<>
				<span className={styles['tag']}>{command.name}</span>
				{command.rest === '' ? null : ` ${command.rest}`}
			</>
		);
	} else {
		body = linkedText(
			folded ? firstLines(text, CONVERSATION_LIMITS.messageLines) : text,
			ports.openLink,
		);
	}
	return (
		<div className={styles['root']}>
			{row.midTurn ? (
				<span className={styles['label']}>
					{intl.formatMessage(agentConversationMessages.midTurn)}
				</span>
			) : null}
			{message.images.length > 0 ? (
				<div className={styles['images']}>
					{message.images.map((image, index) => (
						// A message's images keep their order and have no identity of their own.
						<span key={index} className={styles['image']}>
							<ProductIcon name='preview' />
							{image.kind === 'file'
								? image.path
								: intl.formatMessage(agentConversationMessages.messageImage)}
						</span>
					))}
				</div>
			) : null}
			<div className={styles['bubble']} dir='auto'>
				<p className={styles['text']}>{body}</p>
				{foldable && command === null ? (
					<button
						className={styles['toggle']}
						type='button'
						onClick={() => togglePart(row, 'all', folded)}
					>
						{intl.formatMessage(
							folded ? agentConversationMessages.showAll : agentConversationMessages.showLess,
							{ count: lines },
						)}
					</button>
				) : null}
			</div>
			<div className={styles['actions']}>
				{message.time === null ? null : (
					<span className={styles['time']}>
						{intl.formatTime(message.time, { hour: 'numeric', minute: '2-digit' })}
					</span>
				)}
				<CopyButton
					label={intl.formatMessage(agentConversationMessages.copyMessage)}
					text={() => text}
				/>
			</div>
		</div>
	);
}
