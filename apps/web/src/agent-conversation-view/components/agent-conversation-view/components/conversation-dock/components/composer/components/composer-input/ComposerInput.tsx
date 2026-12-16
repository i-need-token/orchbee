import type { ClipboardEvent, KeyboardEvent, ReactNode, RefObject } from 'react';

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
	readonly onChange: (text: string, caret: number) => void;
	readonly onCaret: (caret: number) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
	readonly onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * How much of the text the hidden copy beside the box takes: enough to lay out the ten lines the box
 * grows to at any width, without laying out a long paste twice.
 */
const REPLICA_CHARACTERS = 4_000;

/**
 * The box the person types the next message into, which grows with its text to ten lines and then
 * scrolls. A hidden copy of the text beside it sets its height, so growing takes no measuring.
 */
export function ComposerInput({
	describedBy,
	disabled,
	inputRef,
	label,
	menu,
	onCaret,
	onChange,
	onKeyDown,
	onPaste,
	placeholder,
	value,
}: ComposerInputProps): ReactNode {
	return (
		<div className={styles['root']} data-replica={value.slice(0, REPLICA_CHARACTERS)}>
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
				onSelect={(event) => onCaret(event.currentTarget.selectionStart)}
			/>
		</div>
	);
}
