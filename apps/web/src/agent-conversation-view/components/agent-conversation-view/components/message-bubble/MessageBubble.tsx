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
import { messageTime } from '../../utils/messageTime';
import { CopyButton } from '../copy-button/CopyButton';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { FoldedText } from '../folded-text/FoldedText';
import { ImageThumbnails } from '../image-thumbnails/ImageThumbnails';
import { OutputLines } from '../output-lines/OutputLines';
import { SendingNote } from '../sending-note/SendingNote';
import { FileChip } from './components/file-chip/FileChip';
import styles from './MessageBubble.module.css';
import { attachedAtEnd, fileNames, filesBesides, messagePieces } from './utils/message-files';

interface MessageBubbleProps {
	readonly row: MessageRow;
}

/** What a message's words show besides themselves: its web addresses, and the files it names. */
interface MessageWords {
	/** The files the Agent's record says the message attached, by the paths it names them by. */
	readonly attached: readonly string[];
	/** What names each file the message names. */
	readonly names: ReadonlyMap<string, string>;
	readonly openLink: (href: string) => void;
}

/** A web address in a message, up to the space or the closing mark that ends it. */
const ADDRESS = /https?:\/\/[^\s<>"'`）」』】]+[^\s<>"'`）」』】.,;:!?。，；：！？)\]]/gu;

/**
 * A message's text with its web addresses as links the application opens, which carry their address
 * so that the pointer and the system's menu for links show where each leads.
 */
function linkedText(text: string, openLink: (href: string) => void, key: string): ReactNode[] {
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
				key={`${key}${String(start)}`}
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

/** A message's words with its web addresses as links and each file it names as a chip among them. */
function messageText(text: string, words: MessageWords): ReactNode[] {
	return messagePieces(text, words.attached).flatMap((piece, index): ReactNode[] =>
		piece.kind === 'file'
			? [
					<FileChip
						key={index}
						inline
						name={words.names.get(piece.path) ?? piece.path}
						path={piece.path}
					/>,
				]
			: linkedText(piece.text, words.openLink, `${String(index)}:`),
	);
}

/** The files a message names among the words that show, in order. */
function filesIn(texts: readonly string[], attached: readonly string[]): string[] {
	return texts.flatMap((text) =>
		messagePieces(text, attached).flatMap((piece) => (piece.kind === 'file' ? [piece.path] : [])),
	);
}

/** A slash command the person gave, its name as a tag and what follows it. */
function slashCommand(text: string): { readonly name: string; readonly rest: string } | null {
	const match = /^(\/\S+)\s*([\s\S]*)$/u.exec(text);
	return match === null ? null : { name: match[1] ?? '', rest: match[2] ?? '' };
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
function MessageParts({
	row,
	words,
}: MessageBubbleProps & { readonly words: MessageWords }): ReactNode {
	const intl = useOrchbeeIntl();
	const { togglePart } = useConversationView();
	return row.message.parts.map((part, index) => {
		if (part.kind === 'typed') {
			return (
				// A message's parts keep their order and have no identity of their own.
				<p key={index} className={styles['text']}>
					{messageText(part.text, words)}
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
 * and a message read partway through a turn, or a question asked on the side, says so. Its images
 * show above it, and the files it attached as chips that open them: those its record names and those
 * its last paragraph names alone, which the bubble then leaves out, as the input box adds the files
 * picked for it. A file named among its words is a chip there, and no message shows a file's `@` and
 * path. Its time and a copy button, which copies the message as sent, show on hover, and while the
 * Agent has not confirmed it, that it is being sent. In a subagent's conversation, the task the main
 * Agent gave it shows as that Agent's text.
 */
export function MessageBubble({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { clock, outbox, ports, today, togglePart } = useConversationView();
	const { message } = row;
	const { sending } = message;
	const content = useConversationText(message.text);
	if (row.task) return <TaskMessage row={row} />;
	const text = content?.kind === 'read' ? content.text : textAtHand(message.text);
	const slash = message.via === 'command' ? slashCommand(text) : null;
	const plain = slash === null && message.via !== 'shell' && message.parts.length === 0;
	const attached = message.files;
	const { body, files: atEnd } = plain ? attachedAtEnd(text, attached) : { body: text, files: [] };
	let worded: readonly string[] = [];
	if (slash !== null) worded = [slash.rest];
	else if (message.parts.length > 0) {
		worded = message.parts.flatMap((part) => (part.kind === 'typed' ? [part.text] : []));
	} else if (plain) worded = [body];
	const named = filesIn(worded, attached);
	const files = filesBesides([...atEnd, ...attached], named);
	const words: MessageWords = {
		attached,
		names: fileNames([...named, ...files]),
		openLink: ports.openLink,
	};
	const lines = lineCount(body);
	const foldable = plain && lines > CONVERSATION_LIMITS.messageLines;
	const folded = foldable && !row.parts.has('all');
	let shown: ReactNode = null;
	if (message.via === 'shell') {
		shown = (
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
		shown = (
			<p className={styles['text']}>
				<span className={styles['tag']}>{slash.name}</span>
				{slash.rest === '' ? null : [' ', ...messageText(slash.rest, words)]}
			</p>
		);
	} else if (message.parts.length > 0) {
		shown = <MessageParts row={row} words={words} />;
	} else if (body.trim() !== '') {
		shown = (
			<p className={styles['text']}>
				{messageText(folded ? firstLines(body, CONVERSATION_LIMITS.messageLines) : body, words)}
			</p>
		);
	}
	let label: string | null = null;
	if (row.aside) label = intl.formatMessage(agentConversationMessages.sideQuestion);
	else if (row.midTurn) label = intl.formatMessage(agentConversationMessages.midTurn);
	return (
		<div className={styles['root']}>
			{label === null ? null : <span className={styles['label']}>{label}</span>}
			{message.images.length > 0 ? (
				<div className={styles['images']}>
					<ImageThumbnails align='end' images={message.images} />
				</div>
			) : null}
			{files.length > 0 ? (
				<div className={styles['files']}>
					{files.map((path) => (
						<FileChip key={path} inline={false} name={words.names.get(path) ?? path} path={path} />
					))}
				</div>
			) : null}
			{shown === null ? null : (
				<div className={styles['bubble']} dir='auto'>
					{shown}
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
			)}
			{sending === null ? (
				<div className={styles['actions']}>
					{message.time === null ? null : (
						<span className={styles['time']}>{messageTime(intl, message.time, today)}</span>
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
				/>
			)}
		</div>
	);
}
