import { Dialog, DialogContent, ProductIcon, ViewProgress } from '@orchbee/ui/components';
import * as React from 'react';

import styles from './SearchBox.module.css';

/** What the field says and answers to; the box sets how it looks, and that it takes the focus. */
export interface SearchBoxField {
	readonly 'aria-activedescendant': string | undefined;
	readonly 'aria-autocomplete'?: 'list' | undefined;
	readonly 'aria-controls': string | undefined;
	readonly 'aria-expanded': boolean | undefined;
	readonly 'aria-invalid'?: boolean | undefined;
	readonly 'aria-label': string;
	readonly onChange: React.ChangeEventHandler<HTMLInputElement>;
	readonly onKeyDown: React.KeyboardEventHandler<HTMLInputElement>;
	readonly onKeyUp?: React.KeyboardEventHandler<HTMLInputElement> | undefined;
	readonly placeholder: string | undefined;
	readonly ref?: React.Ref<HTMLInputElement> | undefined;
	readonly role: 'combobox' | undefined;
	readonly type: 'password' | 'text';
	readonly value: string;
}

interface SearchBoxProps {
	/** Whether something under the field is still being found, which a line under it runs for. */
	readonly busy: boolean;
	readonly busyLabel: string;
	/** The lines, the list and the footer under the field. */
	readonly children: React.ReactNode;
	/** Whether the rows the box runs are Actions that act once it has closed and given focus back. */
	readonly commandSurface?: boolean | undefined;
	readonly description?: string | undefined;
	/** What follows the field on its line, as a count or buttons. */
	readonly fieldEnd?: React.ReactNode;
	/** Hides the field, which still takes the keys, as VS Code's quick navigate shows none. */
	readonly fieldHidden?: boolean | undefined;
	readonly input: SearchBoxField;
	readonly label: string;
	readonly onOpenChange: (open: boolean, details: { readonly reason: string }) => void;
	/** What holds the keys inside the box, for a keyboard scope. */
	readonly scopeReference?: React.Ref<HTMLDivElement> | undefined;
	/** What the box is, for the window's own rules about where it may show. */
	readonly slot: string;
	readonly surfaceReference?: React.Ref<HTMLDivElement> | undefined;
}

/**
 * The box Search and every pick show in: a field on its own line over what it finds, dimming the
 * window behind it. Its width, place, field and rows are the same for each, so that one looks and
 * answers as the other does.
 */
export function SearchBox({
	busy,
	busyLabel,
	children,
	commandSurface = false,
	description,
	fieldEnd,
	fieldHidden = false,
	input,
	label,
	onOpenChange,
	scopeReference,
	slot,
	surfaceReference,
}: SearchBoxProps): React.ReactNode {
	return (
		<Dialog onOpenChange={onOpenChange} open>
			<DialogContent
				aria-description={description}
				aria-label={label}
				className={styles['surface']}
				data-slot={slot}
				data-workbench-command-surface={commandSurface ? 'true' : undefined}
				finalFocus={false}
				ref={surfaceReference}
				showCloseButton={false}
			>
				<div className={styles['scope']} ref={scopeReference}>
					<div className={styles['field']} data-hidden={fieldHidden ? '' : undefined}>
						<ProductIcon name='search' />
						<input
							aria-activedescendant={input['aria-activedescendant']}
							aria-autocomplete={input['aria-autocomplete']}
							aria-controls={input['aria-controls']}
							aria-expanded={input['aria-expanded']}
							aria-invalid={input['aria-invalid']}
							aria-label={input['aria-label']}
							autoComplete='off'
							autoFocus
							className={styles['input']}
							placeholder={input.placeholder}
							readOnly={fieldHidden}
							ref={input.ref}
							role={input.role}
							spellCheck={false}
							type={input.type}
							value={input.value}
							onChange={input.onChange}
							onKeyDown={input.onKeyDown}
							onKeyUp={input.onKeyUp}
						/>
						{fieldEnd}
					</div>
					{/* VS Code's busy quick input runs a progress line under its field. */}
					<div className={styles['progress']}>
						{busy ? <ViewProgress label={busyLabel} /> : null}
					</div>
					{children}
				</div>
			</DialogContent>
		</Dialog>
	);
}
