import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Kbd, ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import type { SearchBoxHistories, SearchHistoryBox, TextSearchInput } from '../../../model';
import {
	SearchBox,
	searchBoxKey,
	SearchDetailsToggle,
	SearchError,
	SearchField,
	SearchPatternBoxes,
	SearchToggle,
	type SearchBoxElement,
} from '../../../search-widgets';
import type { TextSearchReplaceBox, TextSearchTrigger } from '../../../text-search';
import styles from './SearchInputs.module.css';

type SearchInputKey = 'caseSensitive' | 'preserveCase' | 'regex' | 'replaceAll' | 'wholeWord';

interface SearchInputsProps {
	/** Whether Source Control lists changed files, which Search only in Changed Files takes. */
	readonly changes: boolean;
	/** Whether files to include and files to exclude show, as Toggle Search Details turns them. */
	readonly detailsShown: boolean;
	/** Holds files to exclude, which the view's keys move to. */
	readonly excludesBoxReference: RefObject<HTMLInputElement | null>;
	/** What the boxes held before; undefined without a session, which keeps it. */
	readonly histories: SearchBoxHistories | undefined;
	/** Holds files to include, which the view's keys move to. */
	readonly includesBoxReference: RefObject<HTMLInputElement | null>;
	readonly input: TextSearchInput;
	/** The keys of the toggles and of Replace All, which their tooltips show beside their names. */
	readonly keyLabels: Readonly<Record<SearchInputKey, string | undefined>>;
	readonly replace: TextSearchReplaceBox;
	/** Whether Replace All replaces now: the replace box shows over results. */
	readonly replaceAllEnabled: boolean;
	/** Holds the replace box, which the view's keys move to. */
	readonly replaceBoxReference: RefObject<HTMLTextAreaElement | null>;
	/** Whether Toggle Replace shows: the Workspace's files can be written. */
	readonly replaces: boolean;
	/** Holds the search box, which a focus request selects. */
	readonly searchBoxReference: RefObject<HTMLTextAreaElement | null>;
	/** VS Code's error under the search box: why its text could not be searched; null for none. */
	readonly error: string | null;
	readonly onChange: (input: TextSearchInput, trigger: TextSearchTrigger) => void;
	readonly onDetailsToggle: () => void;
	/** Escape in a box other than the replace box, which cancels a running search. */
	readonly onEscape: () => void;
	/** The replace box or Preserve Case changed. */
	readonly onReplaceChange: (replace: TextSearchReplaceBox) => void;
	readonly onReplaceAll: () => void;
	/** Enter in a box, which searches at once. */
	readonly onSubmit: () => void;
}

/**
 * VS Code's search widgets: Toggle Replace before the boxes, where the files can be written; the
 * search box with Match Case, Match Whole Word and Use Regular Expression inside its end; the replace
 * box it shows, with Preserve Case inside its end and Replace All after it; then Toggle Search
 * Details, which shows files to include and files to exclude with their toggles. Typing searches after
 * VS Code's delay, a toggle at once, Enter in any box at once, and Escape cancels a running search,
 * except in the replace box, which it hides. Up and Down go through what a box held before. A toggle
 * the pointer pressed gives the keys back to its box, as VS Code's find input does. While the replace
 * box shows, Tab moves as VS Code's widget moves it: from the search box to the replace box, from there
 * to the search box's toggles, and from Use Regular Expression to Preserve Case, and Shift+Tab back.
 */
export function SearchInputs({
	changes,
	detailsShown,
	error,
	excludesBoxReference,
	histories,
	includesBoxReference,
	input,
	keyLabels,
	onChange,
	onDetailsToggle,
	onEscape,
	onReplaceAll,
	onReplaceChange,
	onSubmit,
	replace,
	replaceAllEnabled,
	replaceBoxReference,
	replaces,
	searchBoxReference,
}: SearchInputsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	const matchCaseReference = useRef<HTMLButtonElement>(null);
	const regexReference = useRef<HTMLButtonElement>(null);
	const preserveCaseReference = useRef<HTMLButtonElement>(null);
	const replaceAllReference = useRef<HTMLButtonElement>(null);
	const replaceLabel = intl.formatMessage(fileSearchMessages.viewReplace);
	const toggleReplaceLabel = intl.formatMessage(fileSearchMessages.viewToggleReplace);
	const replaceAllLabel = intl.formatMessage(
		replaceAllEnabled
			? fileSearchMessages.viewReplaceAll
			: fileSearchMessages.viewReplaceAllDisabled,
	);
	const replaceShown = replaces && replace.shown;
	// VS Code's widget moves Tab past the DOM's order while the replace box shows.
	const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey || !replaceShown) {
			return;
		}
		const { target } = event;
		let next: HTMLElement | null = null;
		if (event.shiftKey) {
			if (target === replaceBoxReference.current) next = searchBoxReference.current;
			else if (target === matchCaseReference.current) next = replaceBoxReference.current;
			else if (target === preserveCaseReference.current || target === replaceAllReference.current) {
				next = regexReference.current;
			}
		} else if (target === searchBoxReference.current) next = replaceBoxReference.current;
		else if (target === replaceBoxReference.current) next = matchCaseReference.current;
		else if (target === regexReference.current) next = preserveCaseReference.current;
		if (next === null) return;
		event.preventDefault();
		next.focus({ preventScroll: true });
	};
	const hideReplace = (): void => {
		const box = searchBoxReference.current;
		box?.focus({ preventScroll: true });
		box?.select();
		onReplaceChange({ ...replace, shown: false });
	};
	const onBoxKeyDown = (box: SearchHistoryBox, event: KeyboardEvent<SearchBoxElement>): void => {
		const key = searchBoxKey(event);
		if (key === null) return;
		event.preventDefault();
		if (key === 'Enter') {
			// VS Code's replace box leaves its history to the delay after typing.
			if (box !== 'replace') histories?.[box].add(input[box]);
			onSubmit();
		} else if (box === 'replace') hideReplace();
		else onEscape();
	};
	const toggle = (next: TextSearchInput, event: Event, box: SearchBoxElement | null): void => {
		onChange(next, 'now');
		if (event instanceof MouseEvent && event.detail > 0) box?.focus({ preventScroll: true });
	};
	return (
		<div className={styles['root']} onKeyDown={onTabKeyDown}>
			<div className={styles['widget']}>
				{replaces ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<button
									aria-controls={`${id}-replace`}
									aria-expanded={replace.shown}
									aria-label={toggleReplaceLabel}
									className={styles['toggleReplace']}
									type='button'
									onClick={() => onReplaceChange({ ...replace, shown: !replace.shown })}
								/>
							}
						>
							<ProductIcon name={replace.shown ? 'chevron-down' : 'chevron-right'} />
						</TooltipTrigger>
						<TooltipContent side='bottom'>{toggleReplaceLabel}</TooltipContent>
					</Tooltip>
				) : null}
				<SearchBox
					boxReference={searchBoxReference}
					errorId={error === null ? undefined : `${id}-error`}
					history={histories?.pattern}
					input={input}
					keyLabels={keyLabels}
					matchCaseReference={matchCaseReference}
					onKeyDown={(event) => onBoxKeyDown('pattern', event)}
					onPatternChange={(pattern) => onChange({ ...input, pattern }, 'pattern-typed')}
					onToggle={(option, pressed, event) =>
						toggle({ ...input, [option]: pressed }, event, searchBoxReference.current)
					}
					regexReference={regexReference}
				/>
				{replaceShown ? (
					<div className={styles['replaceRow']} id={`${id}-replace`}>
						<SearchField
							boxReference={replaceBoxReference}
							history={histories?.replace}
							label={replaceLabel}
							multiline
							onChange={(pattern) => onReplaceChange({ ...replace, pattern })}
							onKeyDown={(event) => onBoxKeyDown('replace', event)}
							placeholder={replaceLabel}
							toggles={{
								content: (
									<SearchToggle
										icon='preserve-case'
										keyLabel={keyLabels.preserveCase}
										label={intl.formatMessage(fileSearchMessages.viewPreserveCase)}
										onPressedChange={(pressed, event) => {
											onReplaceChange({ ...replace, preserveCase: pressed });
											if (event instanceof MouseEvent && event.detail > 0) {
												replaceBoxReference.current?.focus({ preventScroll: true });
											}
										}}
										pressed={replace.preserveCase}
										toggleRef={preserveCaseReference}
									/>
								),
								count: 1,
							}}
							value={replace.pattern}
						/>
						<Tooltip>
							<TooltipTrigger
								render={
									<button
										aria-disabled={replaceAllEnabled ? undefined : true}
										aria-label={replaceAllLabel}
										className={styles['replaceAll']}
										ref={replaceAllReference}
										tabIndex={replaceAllEnabled ? undefined : -1}
										type='button'
										onClick={() => {
											if (replaceAllEnabled) onReplaceAll();
										}}
									/>
								}
							>
								<ProductIcon name='replace-all' />
							</TooltipTrigger>
							<TooltipContent side='bottom'>
								{replaceAllLabel}
								{replaceAllEnabled && keyLabels.replaceAll !== undefined ? (
									<Kbd>{keyLabels.replaceAll}</Kbd>
								) : null}
							</TooltipContent>
						</Tooltip>
					</div>
				) : null}
			</div>
			{error === null ? null : <SearchError id={`${id}-error`}>{error}</SearchError>}
			<div className={styles['detailsBar']}>
				<SearchDetailsToggle
					controls={`${id}-details`}
					onToggle={onDetailsToggle}
					shown={detailsShown}
				/>
			</div>
			<div className={styles['details']} hidden={!detailsShown} id={`${id}-details`}>
				<SearchPatternBoxes
					changes={changes}
					excludesBoxReference={excludesBoxReference}
					histories={histories}
					includesBoxReference={includesBoxReference}
					input={input}
					onChange={(change) => onChange({ ...input, ...change }, 'globs-typed')}
					onKeyDown={onBoxKeyDown}
					onOnlyChange={(only, event) =>
						toggle({ ...input, only }, event, includesBoxReference.current)
					}
					onUseExcludeSettingsChange={(useExcludeSettings, event) =>
						toggle({ ...input, useExcludeSettings }, event, excludesBoxReference.current)
					}
				/>
			</div>
		</div>
	);
}
