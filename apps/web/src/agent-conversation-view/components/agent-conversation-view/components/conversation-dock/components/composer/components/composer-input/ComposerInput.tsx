import {
	useRef,
	type ClipboardEvent,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import type { TextRange } from '../../utils/composer-text';
import styles from './ComposerInput.module.css';

interface ComposerInputProps {
	readonly inputRef: RefObject<HTMLTextAreaElement | null>;
	readonly value: string;
	readonly label: string;
	readonly placeholder: string;
	readonly disabled: boolean;
	/** The ids of what says why the message cannot go now, which describes the box. */
	readonly describedBy: string | undefined;
	/** The menu of suggestions the box controls while it shows, and the suggestion highlighted in it. */
	readonly menu: { readonly id: string; readonly active: string | null } | null;
	/** The files and folders the text names whole, each marked as one piece, in the text's order. */
	readonly mentions: readonly TextRange[];
	/** What the command the text holds takes after its name, shown faint after it; null for nothing. */
	readonly hint: string | null;
	readonly onChange: (text: string, caret: number) => void;
	readonly onCaret: (caret: number) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
	readonly onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * How much of the text the copy behind the box takes: enough to lay out the ten lines the box grows
 * to at any width, without laying out a long text twice.
 */
const REPLICA_CHARACTERS = 4_000;

/** The text as the copy behind the box lays it out, each mention in a piece of its own. */
function replicaPieces(text: string, mentions: readonly TextRange[]): ReactNode[] {
	const pieces: ReactNode[] = [];
	let at = 0;
	for (const { end, start } of mentions) {
		if (start < at || start >= text.length) continue;
		if (start > at) pieces.push(text.slice(at, start));
		pieces.push(
			<mark key={start} className={styles['mention']}>
				{text.slice(start, end)}
			</mark>,
		);
		at = end;
	}
	if (at < text.length) pieces.push(text.slice(at));
	return pieces;
}

/**
 * The box the person types the next message into, which grows with its text to ten lines and then
 * scrolls. A copy of the text behind it, in the same layout, sets its height, so growing takes no
 * measuring; the copy also marks each file or folder the text names as one piece, and shows faint
 * after a command what it takes, as the box's own text cannot.
 */
export function ComposerInput({
	describedBy,
	disabled,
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
	value,
}: ComposerInputProps): ReactNode {
	const replica = useRef<HTMLDivElement>(null);
	const text = value.slice(0, REPLICA_CHARACTERS);
	return (
		<div className={styles['root']}>
			<div ref={replica} aria-hidden className={styles['replica']}>
				{replicaPieces(text, mentions)}
				{hint === null ? null : <span className={styles['hint']}>{hint}</span>}
				{/* A line the text ends with still takes its height. */}{' '}
			</div>
			<textarea
				ref={inputRef}
				aria-activedescendant={menu?.active ?? undefined}
				aria-autocomplete={menu === null ? undefined : 'list'}
				aria-controls={menu?.id}
				aria-describedby={describedBy}
				aria-label={label}
				className={styles['input']}
				disabled={disabled}
				placeholder={placeholder}
				rows={1}
				value={value}
				onChange={(event) =>
					onChange(event.currentTarget.value, event.currentTarget.selectionStart)
				}
				onKeyDown={onKeyDown}
				onPaste={onPaste}
				onScroll={(event) => {
					if (replica.current !== null) replica.current.scrollTop = event.currentTarget.scrollTop;
				}}
				onSelect={(event) => onCaret(event.currentTarget.selectionStart)}
			/>
		</div>
	);
}
