import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardEvent, ReactNode, Ref, RefObject } from 'react';

import type { SearchBoxHistory, TextSearchInput } from '../../../model';
import type { SearchBoxElement } from '../../search-box-element';
import { SearchField } from '../search-field/SearchField';
import { SearchToggle } from '../search-toggle/SearchToggle';

type SearchBoxOption = 'caseSensitive' | 'regex' | 'wholeWord';

interface SearchBoxProps {
	/** Holds the search box, which a focus request moves the keys to. */
	readonly boxReference: RefObject<HTMLTextAreaElement | null>;
	/** Names what says why the box's text could not be searched; undefined while it can. */
	readonly errorId: string | undefined;
	/** What was searched for before; undefined where nothing keeps it. */
	readonly history: SearchBoxHistory | undefined;
	readonly input: Pick<TextSearchInput, SearchBoxOption | 'pattern'>;
	/** The toggles' keys, which their tooltips show beside their names. */
	readonly keyLabels: Readonly<Record<SearchBoxOption, string | undefined>>;
	readonly matchCaseReference?: Ref<HTMLButtonElement> | undefined;
	readonly onKeyDown: (event: KeyboardEvent<SearchBoxElement>) => void;
	readonly onPatternChange: (pattern: string) => void;
	readonly onToggle: (option: SearchBoxOption, pressed: boolean, event: Event) => void;
	readonly regexReference?: Ref<HTMLButtonElement> | undefined;
}

/**
 * VS Code's search box, with Match Case, Match Whole Word and Use Regular Expression inside its end.
 * Page Up and Page Down move its cursor to the start and the end of its text.
 */
export function SearchBox({
	boxReference,
	errorId,
	history,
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
	const onBoxKeyDown = (event: KeyboardEvent<SearchBoxElement>): void => {
		onKeyDown(event);
		if (
			event.defaultPrevented ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			(event.key !== 'PageDown' && event.key !== 'PageUp')
		) {
			return;
		}
		event.preventDefault();
		const { currentTarget: box } = event;
		const place = event.key === 'PageUp' ? 0 : box.value.length;
		box.setSelectionRange(place, place);
	};
	return (
		<SearchField
			boxReference={boxReference}
			errorId={errorId}
			history={history}
			label={label}
			multiline
			onChange={onPatternChange}
			onKeyDown={onBoxKeyDown}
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
