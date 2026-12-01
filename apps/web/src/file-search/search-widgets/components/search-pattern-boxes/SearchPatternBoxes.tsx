import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import type { TextSearchInput } from '../../../model';
import { SearchField } from '../search-field/SearchField';
import { SearchToggle } from '../search-toggle/SearchToggle';
import styles from './SearchPatternBoxes.module.css';

interface SearchPatternBoxesProps {
	/** Holds files to exclude, which the keys move to. */
	readonly excludesBoxReference: RefObject<HTMLInputElement | null>;
	/** Holds files to include, which the keys move to. */
	readonly includesBoxReference: RefObject<HTMLInputElement | null>;
	readonly input: Pick<TextSearchInput, 'excludes' | 'includes' | 'useExcludeSettings'>;
	readonly onChange: (change: Partial<Pick<TextSearchInput, 'excludes' | 'includes'>>) => void;
	readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	readonly onUseExcludeSettingsChange: (use: boolean, event: Event) => void;
}

/**
 * VS Code's files to include and files to exclude, the latter with Use Exclude Settings and Ignore
 * Files inside its end.
 */
export function SearchPatternBoxes({
	excludesBoxReference,
	includesBoxReference,
	input,
	onChange,
	onKeyDown,
	onUseExcludeSettingsChange,
}: SearchPatternBoxesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	return (
		<>
			<label className={styles['label']} htmlFor={`${id}-includes`}>
				{intl.formatMessage(fileSearchMessages.viewIncludes)}
			</label>
			<SearchField
				boxReference={includesBoxReference}
				compact
				id={`${id}-includes`}
				onChange={(includes) => onChange({ includes })}
				onKeyDown={onKeyDown}
				placeholder={intl.formatMessage(fileSearchMessages.viewIncludesPlaceholder)}
				value={input.includes}
			/>
			<label className={styles['label']} htmlFor={`${id}-excludes`}>
				{intl.formatMessage(fileSearchMessages.viewExcludes)}
			</label>
			<SearchField
				boxReference={excludesBoxReference}
				compact
				id={`${id}-excludes`}
				onChange={(excludes) => onChange({ excludes })}
				onKeyDown={onKeyDown}
				placeholder={intl.formatMessage(fileSearchMessages.viewExcludesPlaceholder)}
				toggles={{
					content: (
						<SearchToggle
							compact
							icon='exclude'
							label={intl.formatMessage(fileSearchMessages.viewUseExcludeSettings)}
							onPressedChange={onUseExcludeSettingsChange}
							pressed={input.useExcludeSettings}
						/>
					),
					count: 1,
				}}
				value={input.excludes}
			/>
		</>
	);
}
