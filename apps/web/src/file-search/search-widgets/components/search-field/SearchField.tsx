import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input } from '@orchbee/ui/components';
import {
	useState,
	type ChangeEvent,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import type { SearchBoxHistory } from '../../../model';
import type { SearchBoxElement } from '../../search-box-element';
import { useSearchBoxHistory } from './hooks/useSearchBoxHistory';
import styles from './SearchField.module.css';

interface SearchFieldBaseProps {
	/** Takes the height of a pattern box, which is shorter than the search box. */
	readonly compact?: boolean | undefined;
	/** Names what says why the box's text could not be used; undefined while it can. */
	readonly errorId?: string | undefined;
	/** What the box held before, which Up and Down go through. */
	readonly history?: SearchBoxHistory | undefined;
	readonly id?: string | undefined;
	/** The box's name, for a box no label names. */
	readonly label?: string | undefined;
	readonly onChange: (value: string) => void;
	readonly onKeyDown: (event: KeyboardEvent<SearchBoxElement>) => void;
	readonly placeholder: string;
	/** The placeholder shows only while the box has focus. */
	readonly placeholderOnFocus?: boolean | undefined;
	/** The toggles inside the box's end, up to three of them. */
	readonly toggles?: { readonly content: ReactNode; readonly count: 1 | 2 | 3 } | undefined;
	readonly value: string;
}

interface SearchLineFieldProps extends SearchFieldBaseProps {
	readonly boxReference?: RefObject<HTMLInputElement | null> | undefined;
	readonly multiline?: false | undefined;
}

interface SearchTextFieldProps extends SearchFieldBaseProps {
	readonly boxReference?: RefObject<HTMLTextAreaElement | null> | undefined;
	/** The box takes several lines, which Control+Enter breaks, and grows with them. */
	readonly multiline: true;
}

/**
 * One of VS Code's search boxes, with its toggles inside its end as in VS Code's find input. A box
 * with a history says so in its placeholder while it has focus, and Up and Down go through it.
 */
export function SearchField(props: SearchLineFieldProps | SearchTextFieldProps): ReactNode {
	const {
		compact = false,
		errorId,
		history,
		id,
		label,
		onChange,
		onKeyDown,
		placeholder,
		placeholderOnFocus = false,
		toggles,
		value,
	} = props;
	const intl = useOrchbeeIntl();
	const [focused, setFocused] = useState(false);
	const { announcement, onKeyDown: onHistoryKeyDown } = useSearchBoxHistory({ history, onChange });
	let hint = placeholder;
	if (placeholderOnFocus && !focused) hint = '';
	else if (focused && history !== undefined && history.texts.length > 0) {
		hint = intl.formatMessage(fileSearchMessages.viewHistoryHint, { placeholder });
	}
	const onBoxChange = (event: ChangeEvent<SearchBoxElement>): void => {
		onChange(event.currentTarget.value);
	};
	const onBoxKeyDown = (event: KeyboardEvent<SearchBoxElement>): void => {
		onKeyDown(event);
		onHistoryKeyDown(event);
	};
	// VS Code breaks a line at the cursor with Control+Enter on every platform.
	const onTextKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
		const { altKey, ctrlKey, currentTarget: box, key, metaKey, nativeEvent, shiftKey } = event;
		const breaks = key === 'Enter' && ctrlKey && !altKey && !metaKey && !shiftKey;
		if (!breaks || nativeEvent.isComposing) {
			onBoxKeyDown(event);
			return;
		}
		event.preventDefault();
		box.setRangeText('\n', box.selectionStart, box.selectionEnd, 'end');
		onChange(box.value);
	};
	const box =
		props.multiline === true ? (
			<div className={styles['growing']} data-value={value}>
				<textarea
					aria-describedby={errorId}
					aria-invalid={errorId === undefined ? undefined : true}
					aria-label={label}
					className={styles['text']}
					id={id}
					onBlur={() => setFocused(false)}
					onChange={onBoxChange}
					onFocus={() => setFocused(true)}
					onKeyDown={onTextKeyDown}
					placeholder={hint}
					ref={props.boxReference}
					rows={1}
					spellCheck={false}
					value={value}
				/>
			</div>
		) : (
			<Input
				aria-describedby={errorId}
				aria-invalid={errorId === undefined ? undefined : true}
				aria-label={label}
				className={styles['box']}
				id={id}
				onBlur={() => setFocused(false)}
				onChange={onBoxChange}
				onFocus={() => setFocused(true)}
				onKeyDown={onBoxKeyDown}
				placeholder={hint}
				ref={props.boxReference}
				spellCheck={false}
				value={value}
			/>
		);
	return (
		<div
			className={styles['root']}
			data-compact={compact ? '' : undefined}
			data-multiline={props.multiline === true ? '' : undefined}
			data-toggles={toggles?.count}
		>
			{box}
			{toggles === undefined ? null : <div className={styles['toggles']}>{toggles.content}</div>}
			{history === undefined ? null : (
				<div className={styles['liveRegion']} role='status'>
					{announcement}
				</div>
			)}
		</div>
	);
}
