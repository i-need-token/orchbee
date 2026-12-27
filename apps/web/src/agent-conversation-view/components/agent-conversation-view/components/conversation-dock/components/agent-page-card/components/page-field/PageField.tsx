import { agentConversationPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { InputGroup, InputGroupAddon, InputGroupInput, ProductIcon } from '@orchbee/ui/components';
import { useId, type KeyboardEvent, type ReactNode } from 'react';

import { plainText } from '../../../../../../utils/plainText';
import type { PageNote } from '../../utils/pageNotes';
import styles from './PageField.module.css';

interface PageFieldProps {
	/** What it is for, above it; null for a search, whose placeholder says so. */
	readonly label: string | null;
	/** More on that, below the label; null for nothing. */
	readonly about: string | null;
	readonly placeholder: string | null;
	readonly text: string;
	/** What the Agent says of the text; null for nothing. */
	readonly note: PageNote | null;
	/** Whether the Agent goes on only once it holds something. */
	readonly required: boolean;
	/** Changes what it holds; null where the person can't. */
	readonly onChange: ((text: string) => void) | null;
	readonly onEnter: () => void;
	/** The button beside it; null for none. */
	readonly children: ReactNode;
}

/** The box of a page of the Agent's, which searches the page or takes what the page asks for. */
export function PageField({
	about,
	children,
	label,
	note,
	onChange,
	onEnter,
	placeholder,
	required,
	text,
}: PageFieldProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	const aboutId = `${id}-about`;
	const noteId = `${id}-note`;
	const described = [...(about === null ? [] : [aboutId]), ...(note === null ? [] : [noteId])];
	const enter = (event: KeyboardEvent<HTMLInputElement>): void => {
		// Enter that ends an input method's composition belongs to it.
		if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
		event.preventDefault();
		onEnter();
	};
	const search = label === null;
	return (
		<div className={styles['root']}>
			{label === null ? null : (
				<label className={styles['label']} htmlFor={id}>
					{label}
				</label>
			)}
			{about === null ? null : (
				<p className={styles['about']} dir='auto' id={aboutId}>
					{about}
				</p>
			)}
			<div className={styles['line']}>
				<InputGroup className={styles['field']}>
					{search ? (
						<InputGroupAddon className={styles['icon']}>
							<ProductIcon name='search' />
						</InputGroupAddon>
					) : null}
					<InputGroupInput
						aria-describedby={described.length === 0 ? undefined : described.join(' ')}
						aria-invalid={note?.failed === true ? true : undefined}
						aria-label={
							search
								? (placeholder ?? intl.formatMessage(agentConversationPageMessages.field))
								: undefined
						}
						aria-required={required ? true : undefined}
						autoComplete='off'
						className={styles['input']}
						data-page-field=''
						disabled={onChange === null}
						id={id}
						placeholder={placeholder ?? undefined}
						spellCheck={false}
						value={text}
						onChange={(event) =>
							onChange?.(plainText(event.currentTarget.value).replaceAll('\t', ' '))
						}
						onKeyDown={enter}
					/>
				</InputGroup>
				{children}
			</div>
			{note === null ? null : (
				<p
					className={styles['note']}
					data-failed={note.failed ? '' : undefined}
					dir='auto'
					id={noteId}
					role={note.failed ? 'alert' : 'status'}
				>
					{note.text}
				</p>
			)}
		</div>
	);
}
