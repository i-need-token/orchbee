import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { MouseEvent, ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	type MessageRow,
	textAtHand,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import { CopyButton } from '../copy-button/CopyButton';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { FoldedText } from '../folded-text/FoldedText';
import { ImageThumbnails } from '../image-thumbnails/ImageThumbnails';
import { OutputLines } from '../output-lines/OutputLines';
import { SendingNote } from '../sending-note/SendingNote';
import styles from './MessageBubble.module.css';

interface MessageBubbleProps {
	readonly row: MessageRow;
}

/** A web address in a message, up to the space or the closing mark that ends it. */
const ADDRESS = /https?:\/\/[^\s<>"'`）」』】]+[^\s<>"'`）」』】.,;:!?。，；：！？)\]]/gu;

/**
 * A message's text with its web addresses as links the application opens, which carry their address
 * so that the pointer and the system's menu for links show where each leads.
 */
function linkedText(text: string, openLink: (href: string) => void): ReactNode[] {
	const nodes: ReactNode[] = [];
	let end = 0;
	for (const match of text.matchAll(ADDRESS)) {
		const start = match.index;
		const address = match[0];
		if (start > end) nodes.push(text.slice(end, start));
		const follow = (event: MouseEvent): void => {
			event.preventDefault();
			openLink(address);
		};
		nodes.push(
			<a
				key={start}
				className={styles['link']}
				draggable={false}
				href={address}
				onAuxClick={(event) => {
					if (event.button === 1) follow(event);
				}}
				onClick={follow}
				// Chromium starts scrolling on a middle press before the click that follows the link.
				onMouseDown={(event) => {
					if (event.button === 1) event.preventDefault();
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

/** A slash command the person gave, its name as a tag and what follows it. */
function slashCommand(text: string): { readonly name: string; readonly rest: string } | null {
	const match = /^(\/\S+)\s*([\s\S]*)$/u.exec(text);
	return match === null ? null : { name: match[1] ?? '', rest: match[2] ?? '' };
}

/** A path's last part, which a file's tag shows. */
function fileName(path: string): string {
	const parts = path.split(/[\\/]/u).filter((part) => part !== '');
	return parts.at(-1) ?? path;
}

/** In a subagent's conversation, the task the main Agent gave it: Markdown on the left, not a bubble. */
function TaskMessage({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div className={styles['task']}>
			<p className={styles['taskTitle']}>
				{intl.formatMessage(agentConversationMessages.taskFromAgent)}
			</p>
			<FoldedMarkdown
				lines={CONVERSATION_LIMITS.messageLines}
				part='all'
				row={row}
				text={row.message.text}
			/>
		</div>
	);
}

/** A message with blocks the person pasted: what they typed as written, each pasted block folded to a line. */
function MessageParts({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, togglePart } = useConversationView();
	return row.message.parts.map((part, index) => {
		if (part.kind === 'typed') {
			return (
				// A message's parts keep their order and have no identity of their own.
				<p key={index} className={styles['text']}>
					{linkedText(part.text, ports.openLink)}
				</p>
			);
		}
		const key = `pasted:${String(index)}`;
		const open = row.parts.has(key);
		return (
			<div key={index} className={styles['pasted']}>
				<button
					aria-expanded={open}
					className={styles['pastedLine']}
					type='button'
					onClick={() => togglePart(row, key, !open)}
				>
					{intl.formatMessage(agentConversationMessages.messagePasted, { count: part.lines })}
					<ProductIcon name={open ? 'chevron-down' : 'chevron-right'} size='disclosure' />
				</button>
				{open ? (
					<FoldedText
						lines={CONVERSATION_LIMITS.messageLines}
						part={`${key}:all`}
						row={row}
						text={part.text}
					/>
				) : null}
			</div>
		);
	});
}

/**
 * A message the person sent, as a bubble on the right with its text as they wrote it: a long one
 * folds to its first lines, a pasted block to a line, a command shows as one with what it printed,
 * and the message read partway through a turn says so. Its images show above it and the files it
 * attached as tags; its time and a copy button show on hover, and while the Agent has not confirmed
 * it, that it is being sent. In a subagent's conversation, the task the main Agent gave it shows as
 * that Agent's text.
 */
export function MessageBubble({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, clock, outbox, ports, togglePart } = useConversationView();
	const { message } = row;
	const { sending } = message;
	const content = useConversationText(message.text);
	if (row.task) return <TaskMessage row={row} />;
	const text = content?.kind === 'read' ? content.text : textAtHand(message.text);
	const lines = lineCount(text);
	const slash = message.via === 'command' ? slashCommand(text) : null;
	const foldable =
		lines > CONVERSATION_LIMITS.messageLines &&
		slash === null &&
		message.via !== 'shell' &&
		message.parts.length === 0;
	const folded = foldable && !row.parts.has('all');
	let body: ReactNode;
	if (message.via === 'shell') {
		body = (
			<p className={styles['text']}>
				{intl.formatMessage(agentConversationMessages.ranCommand, {
					command: (
						<code key='command' className={styles['code']}>
							{withoutDirectionControls(text)}
						</code>
					),
				})}
			</p>
		);
	} else if (slash !== null) {
		body = (
			<p className={styles['text']}>
				<span className={styles['tag']}>{slash.name}</span>
				{slash.rest === '' ? null : ` ${slash.rest}`}
			</p>
		);
	} else if (message.parts.length > 0) {
		body = <MessageParts row={row} />;
	} else {
		body = (
			<p className={styles['text']}>
				{linkedText(
					folded ? firstLines(text, CONVERSATION_LIMITS.messageLines) : text,
					ports.openLink,
				)}
			</p>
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
					<ImageThumbnails align='end' images={message.images} />
				</div>
			) : null}
			{message.files.length > 0 ? (
				<div className={styles['files']}>
					{message.files.map((path, index) => (
						// The files keep the order they were attached in and may repeat.
						<span key={index} className={styles['file']}>
							<ProductIcon name='file' size='menu-leading' />
							{withoutDirectionControls(fileName(path))}
						</span>
					))}
				</div>
			) : null}
			<div className={styles['bubble']} dir='auto'>
				{body}
				{message.via === 'shell' && message.output !== null ? (
					<div className={styles['output']}>
						<OutputLines part='output' row={row} tail={false} terminal text={message.output} />
					</div>
				) : null}
				{foldable ? (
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
			{sending === null ? (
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
			) : (
				<SendingNote
					clock={clock}
					putBack={() => outbox.putBack(sending.localId, text)}
					sentAt={sending.sentAt}
					switchToTerminal={actions.switchToTerminal ?? null}
				/>
			)}
		</div>
	);
}
