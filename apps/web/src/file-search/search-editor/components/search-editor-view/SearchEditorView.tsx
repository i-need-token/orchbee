import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Input, ViewProgress } from '@orchbee/ui/components';
import {
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
	type KeyboardEvent,
	type ReactNode,
} from 'react';

import type { FileOverlayOpenFile, FileTabSearchEditorProps } from '../../../../file-overlay';
import { SEARCH_EDITOR_ACTION_IDS } from '../../../../file-search-actions';
import { foundFileToOpen, TYPING_DELAY, type SearchedBoxHistories } from '../../../model';
import {
	SearchBox,
	searchBoxKey,
	SearchDetailsToggle,
	SearchError,
	searchErrorText,
	SearchLink,
	SearchPatternBoxes,
	SearchToggle,
	SearchWarnings,
	type SearchBoxElement,
} from '../../../search-widgets';
import type { SearchEditorModel } from '../../model';
import { useSearchEditorActions } from './hooks/useSearchEditorActions';
import { useSearchEditorKeys } from './hooks/useSearchEditorKeys';
import styles from './SearchEditorView.module.css';

interface SearchEditorViewProps extends FileTabSearchEditorProps {
	readonly model: SearchEditorModel;
	/** Opens the file a place in the results shows. */
	readonly openFile: FileOverlayOpenFile;
	/** The Workspace the editor searches. */
	readonly workspaceId: string;
}

/**
 * VS Code's search editor: the search box with its toggles, the context lines box with Toggle Context
 * Lines, Toggle Search Details with files to include and files to exclude, what a search has to say,
 * and the results below. Typing searches after VS Code's delay, and a toggle or Enter at once. A
 * double click in the results opens the place it shows, as a preview with the keys.
 */
export function SearchEditorView({
	actionRuntime,
	actionScope,
	children,
	model,
	openFile,
	platform,
	results,
	shortcutLabelForAction,
	workspaceId,
}: SearchEditorViewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const id = useId();
	const searchBoxReference = useRef<HTMLTextAreaElement>(null);
	const includesBoxReference = useRef<HTMLInputElement>(null);
	const excludesBoxReference = useRef<HTMLInputElement>(null);
	const state = useSyncExternalStore(model.subscribe, model.getState);
	const { boxes } = state;
	const { showDetails } = boxes;
	useSearchEditorActions(model, actionRuntime, actionScope);
	const keys = useSearchEditorKeys({
		actionScope,
		excludesBoxReference,
		includesBoxReference,
		model,
		platform,
		searchBoxReference,
	});
	useLayoutEffect(() => {
		model.show({
			box: (target) => {
				if (target === 'search') return searchBoxReference.current;
				// The boxes are hidden until the details show, and a hidden box takes no focus.
				if (!showDetails) return null;
				return (target === 'excludes' ? excludesBoxReference : includesBoxReference).current;
			},
			results,
		});
	}, [model, results, showDetails]);
	useLayoutEffect(() => () => model.show(null), [model]);
	const searchResults = results?.searchResults ?? null;
	useEffect(
		() =>
			searchResults?.onDoubleClick((clicked) => {
				const target = model.target(clicked);
				if (target === null) return false;
				const { place, resource } = target;
				openFile(
					{
						...foundFileToOpen(resource),
						focus: true,
						preview: true,
						selection:
							place === null
								? undefined
								: {
										endColumn: place.column,
										endLineNumber: place.line,
										startColumn: place.column,
										startLineNumber: place.line,
									},
						workspaceId,
					},
					{ scope: actionScope, source: 'pointer' },
				);
				return true;
			}),
		[actionScope, model, openFile, searchResults, workspaceId],
	);
	const error = searchErrorText(intl, state);
	const contextLabel = intl.formatMessage(fileSearchMessages.editorToggleContextLines);
	/** A toggle the pointer pressed gives the keys back to its box, as VS Code's find input does. */
	const giveBack = (event: Event, box: SearchBoxElement | null): void => {
		if (event instanceof MouseEvent && event.detail > 0) box?.focus({ preventScroll: true });
	};
	const onBoxKeyDown = (
		box: keyof SearchedBoxHistories,
		event: KeyboardEvent<SearchBoxElement>,
	): void => {
		if (searchBoxKey(event) !== 'Enter') return;
		event.preventDefault();
		model.histories[box].add(boxes[box]);
		void model.search({ showStart: box === 'pattern' });
	};
	return (
		<div
			className={styles['root']}
			data-slot='search-editor'
			onKeyDown={keys.onKeyDown}
			onKeyDownCapture={keys.onKeyDownCapture}
		>
			{state.progress ? (
				<ViewProgress label={intl.formatMessage(fileSearchMessages.viewProgress)} />
			) : null}
			<div className={styles['query']} onFocus={() => model.focused(false)}>
				<div className={styles['search']}>
					<SearchBox
						boxReference={searchBoxReference}
						errorId={error === null ? undefined : `${id}-error`}
						history={model.histories.pattern}
						input={boxes}
						keyLabels={keys.labels}
						onKeyDown={(event) => onBoxKeyDown('pattern', event)}
						onPatternChange={(pattern) => model.typePattern(pattern)}
						onToggle={(option, pressed, event) => {
							model.toggle(option, pressed);
							giveBack(event, searchBoxReference.current);
						}}
					/>
					<Input
						aria-label={intl.formatMessage(fileSearchMessages.editorContextLines)}
						className={styles['contextLines']}
						onChange={(event) => model.typeContextLines(event.currentTarget.value)}
						size='sm'
						type='number'
						value={boxes.contextLines}
					/>
					<div className={styles['toggleContext']}>
						<SearchToggle
							icon='list-selection'
							keyLabel={shortcutLabelForAction(SEARCH_EDITOR_ACTION_IDS.toggleContextLines)}
							label={contextLabel}
							onPressedChange={(pressed) => model.toggle('showContext', pressed)}
							pressed={boxes.showContext}
						/>
					</div>
				</div>
				{error === null ? null : <SearchError id={`${id}-error`}>{error}</SearchError>}
				<div className={styles['details']}>
					<div className={styles['toggleDetails']}>
						<SearchDetailsToggle
							controls={`${id}-details`}
							keyLabel={keys.labels.toggleDetails}
							onToggle={() => model.update({ showDetails: !showDetails })}
							shown={showDetails}
						/>
					</div>
					<div className={styles['patterns']} hidden={!showDetails} id={`${id}-details`}>
						<SearchPatternBoxes
							excludesBoxReference={excludesBoxReference}
							histories={model.histories}
							includesBoxReference={includesBoxReference}
							input={boxes}
							onChange={(change) => {
								model.update(change);
								void model.search({ delay: TYPING_DELAY, showStart: false });
							}}
							onKeyDown={onBoxKeyDown}
							onOnlyChange={(only, event) => {
								model.update({ only: only === 'open-editors' ? only : null });
								void model.search();
								giveBack(event, includesBoxReference.current);
							}}
							onUseExcludeSettingsChange={(useExcludeSettings, event) => {
								model.update({ useExcludeSettings });
								void model.search();
								giveBack(event, excludesBoxReference.current);
							}}
						/>
					</div>
				</div>
				<div className={styles['messages']}>
					{state.offersRun ? (
						<SearchLink onPress={() => void model.search({ focusResults: true })}>
							{intl.formatMessage(fileSearchMessages.editorRun)}
						</SearchLink>
					) : null}
					<SearchWarnings
						omittedLongLines={state.omittedLongLines}
						symlinkLoops={state.symlinkLoops}
					/>
				</div>
			</div>
			<div className={styles['results']} onFocus={() => model.focused(true)}>
				{children}
			</div>
			<div className={styles['liveRegion']} role='status'>
				{state.match === null
					? null
					: intl.formatMessage(fileSearchMessages.editorMatch, {
							file: state.match.file,
							line: state.match.line,
							match: state.match.text,
						})}
			</div>
		</div>
	);
}
