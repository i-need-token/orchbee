import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useId, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import type { SearchedBoxHistories, TextSearchInput } from '../../../model';
import type { SearchBoxElement } from '../../search-box-element';
import { SearchField } from '../search-field/SearchField';
import { SearchToggle } from '../search-toggle/SearchToggle';
import styles from './SearchPatternBoxes.module.css';

type SearchPatternBox = 'excludes' | 'includes';

interface SearchPatternBoxesProps {
	/** Holds files to exclude, which the keys move to. */
	readonly excludesBoxReference: RefObject<HTMLInputElement | null>;
	/** What the boxes held before; undefined where nothing keeps it. */
	readonly histories: Pick<SearchedBoxHistories, SearchPatternBox> | undefined;
	/** Holds files to include, which the keys move to. */
	readonly includesBoxReference: RefObject<HTMLInputElement | null>;
	readonly input: Pick<TextSearchInput, SearchPatternBox | 'useExcludeSettings'>;
	readonly onChange: (change: Partial<Pick<TextSearchInput, SearchPatternBox>>) => void;
	readonly onKeyDown: (box: SearchPatternBox, event: KeyboardEvent<SearchBoxElement>) => void;
	readonly onUseExcludeSettingsChange: (use: boolean, event: Event) => void;
}

/**
 * VS Code's files to include and files to exclude, the latter with Use Exclude Settings and Ignore
 * Files inside its end.
 */
export function SearchPatternBoxes({
	excludesBoxReference,
	histories,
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
				history={histories?.includes}
				id={`${id}-includes`}
				onChange={(includes) => onChange({ includes })}
				onKeyDown={(event) => onKeyDown('includes', event)}
				placeholder={intl.formatMessage(fileSearchMessages.viewIncludesPlaceholder)}
				placeholderOnFocus
				value={input.includes}
			/>
			<label className={styles['label']} htmlFor={`${id}-excludes`}>
				{intl.formatMessage(fileSearchMessages.viewExcludes)}
			</label>
			<SearchField
				boxReference={excludesBoxReference}
				compact
				history={histories?.excludes}
				id={`${id}-excludes`}
				onChange={(excludes) => onChange({ excludes })}
				onKeyDown={(event) => onKeyDown('excludes', event)}
				placeholder={intl.formatMessage(fileSearchMessages.viewExcludesPlaceholder)}
				placeholderOnFocus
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
