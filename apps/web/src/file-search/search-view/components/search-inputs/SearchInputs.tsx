import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Input,
	Kbd,
	ProductIcon,
	Toggle,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useId, useRef, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react';

import type { TextSearchInput } from '../../../model';
import type { TextSearchReplaceBox, TextSearchTrigger } from '../../../text-search';
import styles from './SearchInputs.module.css';

type SearchInputKey = 'caseSensitive' | 'preserveCase' | 'regex' | 'replaceAll' | 'wholeWord';

interface SearchInputsProps {
	/** Whether files to include and files to exclude show, as Toggle Search Details turns them. */
	readonly detailsShown: boolean;
	/** Holds files to exclude, which the view's keys move to. */
	readonly excludesBoxReference: RefObject<HTMLInputElement | null>;
	/** Holds files to include, which the view's keys move to. */
	readonly includesBoxReference: RefObject<HTMLInputElement | null>;
	readonly input: TextSearchInput;
	/** The keys of the toggles and of Replace All, which their tooltips show beside their names. */
	readonly keyLabels: Readonly<Record<SearchInputKey, string | undefined>>;
	readonly replace: TextSearchReplaceBox;
	/** Whether Replace All replaces now: the replace box shows over results. */
	readonly replaceAllEnabled: boolean;
	/** Holds the replace box, which the view's keys move to. */
	readonly replaceBoxReference: RefObject<HTMLInputElement | null>;
	/** Whether Toggle Replace shows: the Workspace's files can be written. */
	readonly replaces: boolean;
	/** Holds the search box, which a focus request selects. */
	readonly searchBoxReference: RefObject<HTMLInputElement | null>;
	/** VS Code's error under the search box: why its text could not be searched; null for none. */
	readonly error: string | null;
	readonly onChange: (input: TextSearchInput, trigger: TextSearchTrigger) => void;
	readonly onDetailsToggle: () => void;
	/** Escape in a box, which cancels a running search. */
	readonly onEscape: () => void;
	/** The replace box or Preserve Case changed. */
	readonly onReplaceChange: (replace: TextSearchReplaceBox) => void;
	readonly onReplaceAll: () => void;
	/** Enter in a box, which searches at once. */
	readonly onSubmit: () => void;
}

interface SearchToggleProps {
	readonly icon: ProductIconName;
	/** The toggle's key, which its tooltip shows; none for a toggle without one. */
	readonly keyLabel?: string | undefined;
	readonly label: string;
	readonly onPressedChange: (pressed: boolean, event: Event) => void;
	readonly pressed: boolean;
	readonly toggleRef?: Ref<HTMLButtonElement> | undefined;
}

function SearchToggle({
	icon,
	keyLabel,
	label,
	onPressedChange,
	pressed,
	toggleRef,
}: SearchToggleProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Toggle
						aria-label={label}
						className={styles['toggle']}
						onPressedChange={(next, details) => onPressedChange(next, details.event)}
						pressed={pressed}
						ref={toggleRef}
						size='sm'
						variant='default'
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent side='bottom'>
				{label}
				{keyLabel === undefined ? null : <Kbd>{keyLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/** Enter and Escape without modifiers, which every box answers alike. */
function boxKey(event: KeyboardEvent<HTMLInputElement>): 'Enter' | 'Escape' | null {
	if (
		event.nativeEvent.isComposing ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.shiftKey
	) {
		return null;
	}
	return event.key === 'Enter' || event.key === 'Escape' ? event.key : null;
}

/**
 * VS Code's search widgets: Toggle Replace before the boxes, where the files can be written; the
 * search box with Match Case, Match Whole Word and Use Regular Expression inside its end; the replace
 * box it shows, with Preserve Case inside its end and Replace All after it; then Toggle Search
 * Details, which shows files to include and files to exclude, the latter with Use Exclude Settings
 * and Ignore Files inside it. Typing searches after VS Code's delay, a toggle at once, Enter in any
 * box at once, and Escape cancels a running search. A toggle the pointer pressed gives the keys back
 * to its box, as VS Code's find input does. While the replace box shows, Tab moves as VS Code's
 * widget moves it: from the search box to the replace box, from there to the search box's toggles,
 * and from Use Regular Expression to Preserve Case, and Shift+Tab back.
 */
export function SearchInputs({
	detailsShown,
	error,
	excludesBoxReference,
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
	const searchLabel = intl.formatMessage(fileSearchMessages.viewSearchInput);
	const detailsLabel = intl.formatMessage(fileSearchMessages.viewToggleDetails);
	const includesLabel = intl.formatMessage(fileSearchMessages.viewIncludes);
	const excludesLabel = intl.formatMessage(fileSearchMessages.viewExcludes);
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
	const onBoxKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
		const key = boxKey(event);
		if (key === null) return;
		event.preventDefault();
		if (key === 'Enter') onSubmit();
		else onEscape();
	};
	const toggle = (next: TextSearchInput, event: Event, box: HTMLInputElement | null): void => {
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
				<div className={styles['field']}>
					<Input
						aria-describedby={error === null ? undefined : `${id}-error`}
						aria-invalid={error === null ? undefined : true}
						aria-label={searchLabel}
						className={styles['searchBox']}
						onChange={(event) =>
							onChange({ ...input, pattern: event.currentTarget.value }, 'pattern-typed')
						}
						onKeyDown={onBoxKeyDown}
						placeholder={searchLabel}
						ref={searchBoxReference}
						spellCheck={false}
						value={input.pattern}
					/>
					<div className={styles['toggles']}>
						<SearchToggle
							icon='case-sensitive'
							keyLabel={keyLabels.caseSensitive}
							label={intl.formatMessage(fileSearchMessages.viewMatchCase)}
							onPressedChange={(pressed, event) =>
								toggle({ ...input, caseSensitive: pressed }, event, searchBoxReference.current)
							}
							pressed={input.caseSensitive}
							toggleRef={matchCaseReference}
						/>
						<SearchToggle
							icon='whole-word'
							keyLabel={keyLabels.wholeWord}
							label={intl.formatMessage(fileSearchMessages.viewMatchWholeWord)}
							onPressedChange={(pressed, event) =>
								toggle({ ...input, wholeWord: pressed }, event, searchBoxReference.current)
							}
							pressed={input.wholeWord}
						/>
						<SearchToggle
							icon='regex'
							keyLabel={keyLabels.regex}
							label={intl.formatMessage(fileSearchMessages.viewUseRegex)}
							onPressedChange={(pressed, event) =>
								toggle({ ...input, regex: pressed }, event, searchBoxReference.current)
							}
							pressed={input.regex}
							toggleRef={regexReference}
						/>
					</div>
				</div>
				{replaceShown ? (
					<div className={styles['replaceRow']} id={`${id}-replace`}>
						<div className={styles['field']}>
							<Input
								aria-label={replaceLabel}
								className={styles['replaceBox']}
								onChange={(event) =>
									onReplaceChange({ ...replace, pattern: event.currentTarget.value })
								}
								onKeyDown={onBoxKeyDown}
								placeholder={replaceLabel}
								ref={replaceBoxReference}
								spellCheck={false}
								value={replace.pattern}
							/>
							<div className={styles['toggles']}>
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
							</div>
						</div>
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
			{error === null ? null : (
				<p className={styles['error']} id={`${id}-error`}>
					{error}
				</p>
			)}
			<div className={styles['detailsBar']}>
				<Tooltip>
					<TooltipTrigger
						render={
							<button
								aria-controls={`${id}-details`}
								aria-expanded={detailsShown}
								aria-label={detailsLabel}
								className={styles['more']}
								type='button'
								onClick={onDetailsToggle}
							/>
						}
					>
						<ProductIcon name='ellipsis' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>{detailsLabel}</TooltipContent>
				</Tooltip>
			</div>
			<div className={styles['details']} hidden={!detailsShown} id={`${id}-details`}>
				<label className={styles['label']} htmlFor={`${id}-includes`}>
					{includesLabel}
				</label>
				<Input
					className={styles['patternBox']}
					id={`${id}-includes`}
					onChange={(event) =>
						onChange({ ...input, includes: event.currentTarget.value }, 'globs-typed')
					}
					onKeyDown={onBoxKeyDown}
					placeholder={intl.formatMessage(fileSearchMessages.viewIncludesPlaceholder)}
					ref={includesBoxReference}
					spellCheck={false}
					value={input.includes}
				/>
				<label className={styles['label']} htmlFor={`${id}-excludes`}>
					{excludesLabel}
				</label>
				<div className={styles['field']}>
					<Input
						className={styles['excludesBox']}
						id={`${id}-excludes`}
						onChange={(event) =>
							onChange({ ...input, excludes: event.currentTarget.value }, 'globs-typed')
						}
						onKeyDown={onBoxKeyDown}
						placeholder={intl.formatMessage(fileSearchMessages.viewExcludesPlaceholder)}
						ref={excludesBoxReference}
						spellCheck={false}
						value={input.excludes}
					/>
					<div className={styles['toggles']}>
						<SearchToggle
							icon='exclude'
							label={intl.formatMessage(fileSearchMessages.viewUseExcludeSettings)}
							onPressedChange={(pressed, event) =>
								toggle(
									{ ...input, useExcludeSettings: pressed },
									event,
									excludesBoxReference.current,
								)
							}
							pressed={input.useExcludeSettings}
						/>
					</div>
				</div>
			</div>
		</div>
	);
}
