import { Input } from '@orchbee/ui/components';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';

import styles from './SearchField.module.css';

interface SearchFieldProps {
	readonly boxReference?: RefObject<HTMLInputElement | null> | undefined;
	/** Takes the height of a pattern box, which is shorter than the search box. */
	readonly compact?: boolean | undefined;
	/** Names what says why the box's text could not be used; undefined while it can. */
	readonly errorId?: string | undefined;
	readonly id?: string | undefined;
	/** The box's name, for a box no label names. */
	readonly label?: string | undefined;
	readonly onChange: (value: string) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	readonly placeholder: string;
	/** The toggles inside the box's end, one of them or three. */
	readonly toggles?: { readonly content: ReactNode; readonly count: 1 | 3 } | undefined;
	readonly value: string;
}

/** One of VS Code's search boxes, with its toggles inside its end as in VS Code's find input. */
export function SearchField({
	boxReference,
	compact = false,
	errorId,
	id,
	label,
	onChange,
	onKeyDown,
	placeholder,
	toggles,
	value,
}: SearchFieldProps): ReactNode {
	return (
		<div
			className={styles['root']}
			data-compact={compact ? '' : undefined}
			data-toggles={toggles?.count}
		>
			<Input
				aria-describedby={errorId}
				aria-invalid={errorId === undefined ? undefined : true}
				aria-label={label}
				className={styles['box']}
				id={id}
				onChange={(event) => onChange(event.currentTarget.value)}
				onKeyDown={onKeyDown}
				placeholder={placeholder}
				ref={boxReference}
				spellCheck={false}
				value={value}
			/>
			{toggles === undefined ? null : <div className={styles['toggles']}>{toggles.content}</div>}
		</div>
	);
}
