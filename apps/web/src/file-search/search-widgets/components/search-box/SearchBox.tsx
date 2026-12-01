import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardEvent, ReactNode, Ref, RefObject } from 'react';

import type { TextSearchInput } from '../../../model';
import { SearchField } from '../search-field/SearchField';
import { SearchToggle } from '../search-toggle/SearchToggle';

type SearchBoxOption = 'caseSensitive' | 'regex' | 'wholeWord';

interface SearchBoxProps {
	/** Holds the search box, which a focus request moves the keys to. */
	readonly boxReference: RefObject<HTMLInputElement | null>;
	/** Names what says why the box's text could not be searched; undefined while it can. */
	readonly errorId: string | undefined;
	readonly input: Pick<TextSearchInput, SearchBoxOption | 'pattern'>;
	/** The toggles' keys, which their tooltips show beside their names. */
	readonly keyLabels: Readonly<Record<SearchBoxOption, string | undefined>>;
	readonly matchCaseReference?: Ref<HTMLButtonElement> | undefined;
	readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
	readonly onPatternChange: (pattern: string) => void;
	readonly onToggle: (option: SearchBoxOption, pressed: boolean, event: Event) => void;
	readonly regexReference?: Ref<HTMLButtonElement> | undefined;
}

/**
 * VS Code's search box, with Match Case, Match Whole Word and Use Regular Expression inside its end.
 */
export function SearchBox({
	boxReference,
	errorId,
	input,
	keyLabels,
	matchCaseReference,
	onKeyDown,
	onPatternChange,
	onToggle,
	regexReference,
}: SearchBoxProps): ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(fileSearchMessages.viewSearchInput);
	return (
		<SearchField
			boxReference={boxReference}
			errorId={errorId}
			label={label}
			onChange={onPatternChange}
			onKeyDown={onKeyDown}
			placeholder={label}
			toggles={{
				content: (
					<>
						<SearchToggle
							icon='case-sensitive'
							keyLabel={keyLabels.caseSensitive}
							label={intl.formatMessage(fileSearchMessages.viewMatchCase)}
							onPressedChange={(pressed, event) => onToggle('caseSensitive', pressed, event)}
							pressed={input.caseSensitive}
							toggleRef={matchCaseReference}
						/>
						<SearchToggle
							icon='whole-word'
							keyLabel={keyLabels.wholeWord}
							label={intl.formatMessage(fileSearchMessages.viewMatchWholeWord)}
							onPressedChange={(pressed, event) => onToggle('wholeWord', pressed, event)}
							pressed={input.wholeWord}
						/>
						<SearchToggle
							icon='regex'
							keyLabel={keyLabels.regex}
							label={intl.formatMessage(fileSearchMessages.viewUseRegex)}
							onPressedChange={(pressed, event) => onToggle('regex', pressed, event)}
							pressed={input.regex}
							toggleRef={regexReference}
						/>
					</>
				),
				count: 3,
			}}
			value={input.pattern}
		/>
	);
}
