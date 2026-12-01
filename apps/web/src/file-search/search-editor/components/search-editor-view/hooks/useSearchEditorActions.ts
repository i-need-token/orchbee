import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { fileSearchMessages, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect } from 'react';

import { SEARCH_EDITOR_ACTION_IDS } from '../../../../../file-search-actions';
import type { SearchEditorModel } from '../../../model';

type SearchEditorCommand = keyof typeof SEARCH_EDITOR_ACTION_IDS;

// VS Code parity: rerunSearchEditorSearch, search.searchEditor.action.deleteFileResults,
// selectAllSearchEditorMatches, search.action.focusQueryEditorWidget and its includes and excludes, and
// the search editor's toggles.
const TITLES = {
	decreaseContextLines: fileSearchMessages.editorDecreaseContextLines,
	deleteFileResults: fileSearchMessages.editorDeleteFileResults,
	focusExcludes: fileSearchMessages.editorFocusExcludes,
	focusIncludes: fileSearchMessages.editorFocusIncludes,
	focusInput: fileSearchMessages.editorFocusInput,
	increaseContextLines: fileSearchMessages.editorIncreaseContextLines,
	searchAgain: fileSearchMessages.editorSearchAgain,
	selectAllMatches: fileSearchMessages.editorSelectAllMatches,
	toggleCaseSensitive: fileSearchMessages.editorToggleCaseSensitive,
	toggleContextLines: fileSearchMessages.editorToggleContextLines,
	toggleRegex: fileSearchMessages.editorToggleRegex,
	toggleWholeWord: fileSearchMessages.editorToggleWholeWord,
} as const satisfies Readonly<Record<SearchEditorCommand, MessageDescriptor>>;

const COMMANDS: readonly SearchEditorCommand[] = [
	'decreaseContextLines',
	'deleteFileResults',
	'focusExcludes',
	'focusIncludes',
	'focusInput',
	'increaseContextLines',
	'searchAgain',
	'selectAllMatches',
	'toggleCaseSensitive',
	'toggleContextLines',
	'toggleRegex',
	'toggleWholeWord',
];

const CATEGORY = { id: 'search-editor', title: fileSearchMessages.editorCategory };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };

function run(command: SearchEditorCommand, model: SearchEditorModel): void {
	switch (command) {
		case 'decreaseContextLines':
			model.addContextLines(-1);
			break;
		case 'deleteFileResults':
			model.results?.searchResults?.deleteFileResults();
			break;
		case 'focusExcludes':
			model.focus('excludes', false);
			break;
		case 'focusIncludes':
			model.focus('includes', false);
			break;
		case 'focusInput':
			model.focus('search', true);
			break;
		case 'increaseContextLines':
			model.addContextLines(1);
			break;
		case 'searchAgain':
			void model.search({ showStart: false });
			break;
		case 'selectAllMatches':
			model.results?.searchResults?.selectAll();
			break;
		case 'toggleCaseSensitive':
			model.toggle('caseSensitive');
			break;
		case 'toggleContextLines':
			model.toggle('showContext');
			break;
		case 'toggleRegex':
			model.toggle('regex');
			break;
		case 'toggleWholeWord':
			model.toggle('wholeWord');
			break;
	}
}

/** VS Code's commands on a search editor, as Actions while it shows. */
export function useSearchEditorActions(
	model: SearchEditorModel,
	actionRuntime: ActionRuntime,
	actionScope: ActionScope,
): void {
	useEffect(() => {
		const registrations = COMMANDS.map((command) =>
			actionRuntime.register(
				actionScope,
				defineAction({
					category: CATEGORY,
					execution: {
						concurrency: 'parallel',
						concurrencyKey: () => command,
						mode: 'foreground',
					},
					getAvailability: () => ENABLED,
					handler: {
						execute: (context) => {
							context.markCommitted();
							run(command, model);
							return COMPLETED;
						},
					},
					id: SEARCH_EDITOR_ACTION_IDS[command],
					input: noActionInput,
					title: TITLES[command],
				}),
			),
		);
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, model]);
}
