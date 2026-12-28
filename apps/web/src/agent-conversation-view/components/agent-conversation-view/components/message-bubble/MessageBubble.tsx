import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	asTyped,
	type ConversationImage,
	type ConversationUserMessage,
} from '../../../../../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	type MessageRow,
	textAtHand,
	withoutDirectionControls,
} from '../../../../../agent-conversation-policy';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationText } from '../../hooks/useConversationText';
import { firstLines, lineCount } from '../../utils/conversation-format';
import { fileNames, filesBesides, isPicture, messagePieces } from '../../utils/message-files';
import { messageApart } from '../../utils/messageApart';
import { messageTime } from '../../utils/messageTime';
import { BusyIcon } from '../busy-icon/BusyIcon';
import { CopyButton } from '../copy-button/CopyButton';
import { FileChip } from '../file-chip/FileChip';
import { FoldedMarkdown } from '../folded-markdown/FoldedMarkdown';
import { FoldedText } from '../folded-text/FoldedText';
import { GoBackButton } from '../go-back-button/GoBackButton';
import { ImageThumbnails } from '../image-thumbnails/ImageThumbnails';
import { LinkedText } from '../linked-text/LinkedText';
import { OutputLines } from '../output-lines/OutputLines';
import { SendingNote } from '../sending-note/SendingNote';
import { MessageQuote } from './components/message-quote/MessageQuote';
import styles from './MessageBubble.module.css';

/**
 * Whether the Agent keeps a message among the person's, which it can go back to: any but a shell
 * command, and a command of its own that it only answered.
 */
function kept({ output, via }: ConversationUserMessage): boolean {
	return via === 'command' ? output === null : via !== 'shell';
}

interface MessageBubbleProps {
	readonly row: MessageRow;
}

/** What a message's words show besides themselves: its web addresses, and the files it names. */
interface MessageWords {
	/** The files the Agent's record says the message attached, by the paths it names them by. */
	readonly attached: readonly string[];
	/** What names each file the message names. */
	readonly names: ReadonlyMap<string, string>;
}

/** A message's words with its web addresses as links and each file it names as a chip among them. */
function messageText(text: string, words: MessageWords): ReactNode[] {
	return messagePieces(text, words.attached).map((piece, index) =>
		piece.kind === 'file' ? (
			<FileChip
				key={index}
				inline
				name={words.names.get(piece.path) ?? piece.path}
				path={piece.path}
			/>
		) : (
			<LinkedText key={index} text={piece.text} />
		),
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

/** Texts a message quotes, `from` of which come before them in it. */
function MessageQuotes({
	from,
	row,
	texts,
}: MessageBubbleProps & {
	readonly from: number;
	readonly texts: readonly string[];
}): ReactNode {
	if (texts.length === 0) return null;
	return (
		<div className={styles['quotes']}>
			{texts.map((text, index) => {
				// A message's quotes keep their order and have no identity of their own.
				const at = from + index;
				return <MessageQuote key={at} part={`quote:${String(at)}`} row={row} text={text} />;
			})}
		</div>
	);
}

/** What a shell command the person ran printed, under it in its bubble, or that it still runs. */
function CommandOutput({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { output, outputBefore, running } = row.message;
	if (running) {
		return (
			<p className={styles['running']}>
				<BusyIcon />
				{intl.formatMessage(agentConversationMessages.commandRunning)}
			</p>
		);
	}
	if (output === null) return null;
	return (
		<div className={styles['output']}>
			{outputBefore === 0 ? null : (
				<p className={styles['before']}>
					{intl.formatMessage(agentConversationMessages.detailsOutputEarlierUnshown, {
						count: outputBefore,
					})}
				</p>
			)}
			<OutputLines part='output' row={row} tail={false} terminal text={output} />
		</div>
	);
}

/** Whether `text` lines its words up in columns, as what is printed for a screen can. */
function linesUp(text: string): boolean {
	return (text.match(/\S {2,}\S/gu) ?? []).length > 1;
}

/**
 * A message the person sent, as a bubble on the right with its text as they wrote it: a long one
 * folds to its first lines, a pasted block to a line, a shell command shows as one with what it
 * printed, a command of the Agent's as one with what the Agent answered it with under the bubble, on
 * the left, and a message read partway through a turn, or a question asked on the side, says so. The
 * files it attached show above it, pictures as thumbnails and others as chips that link to them:
 * those its record names and those its last paragraph names alone, which the bubble then leaves out,
 * as the input box adds the files of a message. A file named among its words is a chip there, and no
 * message shows a file's `@` and path. A text it quotes shows as a quote before its words, or after
 * a command's, without the marks it is sent with.
 *
 * Its time, a copy button, which copies the message as sent, and the way back to before it show on
 * hover, and while the Agent has not confirmed it, that it is being sent. In a subagent's
 * conversation, the task the main Agent gave it shows as that Agent's text.
 */
export function MessageBubble({ row }: MessageBubbleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { actions, clock, outbox, today, togglePart } = useConversationView();
	const { message } = row;
	const { sending } = message;
	const content = useConversationText(message.text);
	if (row.task) return <TaskMessage row={row} />;
	const text = content?.kind === 'read' ? content.text : textAtHand(message.text);
	const slash = message.via === 'command' ? slashCommand(text) : null;
	const plain = message.via !== 'shell' && message.parts.length === 0;
	const attached = message.files;
	const written = slash === null ? text : slash.rest;
	const {
		after,
		before,
		files: atEnd,
		words: body,
	} = plain
		? messageApart(written, attached, slash !== null)
		: { after: [], before: [], files: [], words: written };
	let worded: readonly string[] = [];
	if (slash === null && message.parts.length > 0) {
		worded = message.parts.flatMap((part) => (part.kind === 'typed' ? [part.text] : []));
	} else if (message.via !== 'shell') worded = [body];
	const named = filesIn(worded, attached);
	const files = filesBesides([...atEnd, ...attached], named);
	const shownFiles = files.filter((path) => !isPicture(path));
	const images: readonly ConversationImage[] = [
		...message.images,
		...files.filter(isPicture).map((path) => ({ kind: 'file' as const, path })),
	];
	const words: MessageWords = { attached, names: fileNames([...named, ...files]) };
	const lines = lineCount(body);
	const foldable = plain && lines > CONVERSATION_LIMITS.messageLines;
	const folded = foldable && !row.parts.has('all');
	const wordsShown = folded ? firstLines(body, CONVERSATION_LIMITS.messageLines) : body;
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
				{body === '' ? null : [' ', ...messageText(wordsShown, words)]}
			</p>
		);
	} else if (message.parts.length > 0) {
		shown = <MessageParts row={row} words={words} />;
	} else if (body.trim() !== '') {
		shown = <p className={styles['text']}>{messageText(wordsShown, words)}</p>;
	}
	let label: string | null = null;
	if (row.aside) label = intl.formatMessage(agentConversationMessages.sideQuestion);
	else if (row.midTurn) label = intl.formatMessage(agentConversationMessages.midTurn);
	return (
		<div className={styles['root']}>
			<div className={styles['said']}>
				{label === null ? null : <span className={styles['label']}>{label}</span>}
				{images.length > 0 ? (
					<div className={styles['images']}>
						<ImageThumbnails images={images} names={words.names} namedBy='person' />
					</div>
				) : null}
				{shownFiles.length > 0 ? (
					<div className={styles['files']}>
						{shownFiles.map((path) => (
							<FileChip
								key={path}
								inline={false}
								name={words.names.get(path) ?? path}
								path={path}
							/>
						))}
					</div>
				) : null}
				{shown === null && before.length + after.length === 0 ? null : (
					<div className={styles['bubble']} dir='auto'>
						<MessageQuotes from={0} row={row} texts={before} />
						{shown}
						{message.via === 'shell' ? <CommandOutput row={row} /> : null}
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
						<MessageQuotes from={before.length} row={row} texts={after} />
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
						{actions.goBackTo === undefined || row.aside || !kept(message) ? null : (
							<GoBackButton goBackTo={actions.goBackTo} messageId={message.id} />
						)}
					</div>
				) : (
					<SendingNote
						clock={clock}
						putBack={() => outbox.putBack(sending.localId, asTyped(text, message.via))}
						sentAt={sending.sentAt}
					/>
				)}
			</div>
			{message.via === 'command' && message.output !== null ? (
				<div
					className={styles['answer']}
					data-columns={linesUp(textAtHand(message.output)) ? '' : undefined}
				>
					<FoldedText
						lines={CONVERSATION_LIMITS.messageLines}
						part='output'
						row={row}
						text={message.output}
					/>
				</div>
			) : null}
		</div>
	);
}
