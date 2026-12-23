import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import {
	useRef,
	type ClipboardEvent,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import type { MentionMark } from '../../utils/composer-text';
import styles from './ComposerInput.module.css';

interface ComposerInputProps {
	readonly inputRef: RefObject<HTMLTextAreaElement | null>;
	readonly value: string;
	/** Whether the text is a command, which reads as code. */
	readonly code: boolean;
	readonly label: string;
	readonly placeholder: string;
	/** Whether the box takes no text now. It keeps the keys it has, for when it does again. */
	readonly readOnly: boolean;
	/** The ids of what says why the message cannot go now, which describes the box. */
	readonly describedBy: string | undefined;
	/** The menu of suggestions the box controls while it shows, and the suggestion highlighted in it. */
	readonly menu: { readonly id: string; readonly active: string | null } | null;
	/** The files and folders the text names whole, each shown as one piece, in the text's order. */
	readonly mentions: readonly MentionMark[];
	/** What the command the text holds takes after its name, shown faint after it; null for nothing. */
	readonly hint: string | null;
	readonly onChange: (text: string, caret: number) => void;
	readonly onCaret: (caret: number) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
	readonly onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * How much of the text the copy over the box takes: enough to lay out the ten lines the box grows
 * to at any width, without laying out a long text twice.
 */
const REPLICA_CHARACTERS = 4_000;

/** The last part of a path, which names the file or folder. */
function baseName(path: string): string {
	const parts = path.replaceAll('\\', '/').replace(/\/+$/u, '').split('/');
	return parts.at(-1) ?? path;
}

/**
 * A file or folder the text names, as one piece over its words: its icon over the `@` and its name
 * after it, with its path on hover. Pressing it puts the caret after it, as it is one piece.
 */
function mentionPiece(
	text: string,
	{ end, mention, start }: MentionMark,
	press: () => void,
): ReactNode {
	const icon =
		mention.kind === 'folder' ? (
			<ProductIcon name='folder' />
		) : (
			<FileIcon name={baseName(mention.path)} path={mention.path} />
		);
	return (
		<Tooltip key={start}>
			<TooltipTrigger
				render={
					<mark
						className={styles['mention']}
						onPointerDown={(event) => {
							event.preventDefault();
							press();
						}}
					/>
				}
			>
				<span className={styles['symbol']}>
					{text.charAt(start)}
					<span className={styles['icon']}>{icon}</span>
				</span>
				{text.slice(start + 1, end)}
			</TooltipTrigger>
			<TooltipContent>{mention.path}</TooltipContent>
		</Tooltip>
	);
}

/**
 * Where a caret that moved into a mention stands instead: past the side it came from, or at the
 * nearer side where it came from elsewhere; null where it is in none.
 */
function outsideMention(
	mentions: readonly MentionMark[],
	caret: number,
	before: number,
): number | null {
	const inside = mentions.find(({ end, start }) => caret > start && caret < end);
	if (inside === undefined) return null;
	if (before <= inside.start) return inside.end;
	if (before >= inside.end) return inside.start;
	return caret - inside.start < inside.end - caret ? inside.start : inside.end;
}

/**
 * The box the person types the next message into, which grows with its text to ten lines and then
 * scrolls. A copy of the text over it, in the same layout, sets its height, so growing takes no
 * measuring; the copy draws each file or folder the text names as one piece over its words, which
 * the caret steps past, and shows faint after a command what it takes, as the box's own text cannot.
 */
export function ComposerInput({
	code,
	describedBy,
	hint,
	inputRef,
	label,
	mentions,
	menu,
	onCaret,
	onChange,
	onKeyDown,
	onPaste,
	placeholder,
	readOnly,
	value,
}: ComposerInputProps): ReactNode {
	const replica = useRef<HTMLDivElement>(null);
	const caret = useRef(0);
	const text = value.slice(0, REPLICA_CHARACTERS);
	/** Puts the caret at `at`, where the person moved it or past a piece it moved into. */
	const moveTo = (at: number): void => {
		caret.current = at;
		onCaret(at);
	};
	const pieces: ReactNode[] = [];
	let at = 0;
	for (const mark of mentions) {
		if (mark.start < at || mark.end > text.length) continue;
		if (mark.start > at) pieces.push(text.slice(at, mark.start));
		pieces.push(
			mentionPiece(text, mark, () => {
				const element = inputRef.current;
				element?.focus();
				element?.setSelectionRange(mark.end, mark.end);
				moveTo(mark.end);
			}),
		);
		at = mark.end;
	}
	if (at < text.length) pieces.push(text.slice(at));
	return (
		<div className={styles['root']} data-code={code ? '' : undefined}>
			<textarea
				ref={inputRef}
				aria-activedescendant={menu?.active ?? undefined}
				aria-autocomplete={menu === null ? undefined : 'list'}
				aria-controls={menu?.id}
				aria-describedby={describedBy}
				aria-label={label}
				className={styles['input']}
				placeholder={placeholder}
				readOnly={readOnly}
				rows={1}
				value={value}
				onChange={(event) => {
					caret.current = event.currentTarget.selectionStart;
					onChange(event.currentTarget.value, event.currentTarget.selectionStart);
				}}
				onKeyDown={onKeyDown}
				onPaste={onPaste}
				onScroll={(event) => {
					if (replica.current !== null) replica.current.scrollTop = event.currentTarget.scrollTop;
				}}
				onSelect={(event) => {
					const element = event.currentTarget;
					const { selectionEnd, selectionStart } = element;
					const outside =
						selectionStart === selectionEnd
							? outsideMention(mentions, selectionStart, caret.current)
							: null;
					if (outside !== null) element.setSelectionRange(outside, outside);
					moveTo(outside ?? selectionStart);
				}}
			/>
			{/* After the box, so that it lies over it. */}
			<div ref={replica} aria-hidden className={styles['replica']}>
				{pieces}
				{hint === null ? null : <span className={styles['hint']}>{hint}</span>}
				{/* A line the text ends with still takes its height. */}{' '}
			</div>
		</div>
	);
}
