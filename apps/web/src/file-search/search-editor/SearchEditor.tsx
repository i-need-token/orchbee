import { fileSearchMessages, type IntlShape } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { CodeEditorTextCodec } from '../../code-editor';
import type {
	FileOverlayOpenFile,
	FileTabSearch,
	FileTabSearchEditor,
	FileTabSearchEditorProps,
	FileTabSearchResults,
} from '../../file-overlay';
import type { FileSessionHold } from '../../file-session';
import type { SearchedBoxHistories } from '../model';
import type { FileSearchOpenTexts } from '../text-search';
import { SearchEditorView } from './components/search-editor-view/SearchEditorView';
import { SearchEditorModel, searchEditorFileName } from './model';

interface SearchEditorOptions {
	/** What the boxes of the Workspace's search editors held before, which they share. */
	readonly histories: SearchedBoxHistories;
	/** Holds the Workspace's file session while the editor is open. */
	readonly hold: FileSessionHold;
	/** The interface's language, read as the results are written. */
	readonly intl: () => IntlShape;
	/** Opens the file a place in the results shows. */
	readonly openFile: FileOverlayOpenFile;
	/** The open tabs of the Workspace and their text, read as each search starts. */
	readonly openTexts: () => FileSearchOpenTexts;
	/** What the editor searches for as it opens. */
	readonly search: FileTabSearch;
	/** The Workspace the editor searches. */
	readonly workspaceId: string;
}

/** A tab's search editor, as the file overlay shows it. */
export class SearchEditor implements FileTabSearchEditor {
	readonly model: SearchEditorModel;
	readonly #openFile: FileOverlayOpenFile;
	readonly #workspaceId: string;

	constructor({
		histories,
		hold,
		intl,
		openFile,
		openTexts,
		search,
		workspaceId,
	}: SearchEditorOptions) {
		this.#openFile = openFile;
		this.#workspaceId = workspaceId;
		this.model = new SearchEditorModel({
			histories,
			hold,
			openTexts,
			search,
			texts: () => ({
				limitHit: intl().formatMessage(fileSearchMessages.viewLimitHit),
				noResults: intl().formatMessage(fileSearchMessages.editorNoResults),
				summary: (results, files) =>
					intl().formatMessage(fileSearchMessages.editorSummary, { files, results }),
			}),
		});
	}

	get codec(): CodeEditorTextCodec {
		return this.model.codec;
	}

	get fileName(): string {
		return searchEditorFileName(this.model.searched);
	}

	attach(results: FileTabSearchResults): void {
		this.model.attach(results);
	}

	dispose(): void {
		this.model.dispose();
	}

	focus(): boolean {
		if (this.model.inResults) return false;
		this.model.focus('search', true);
		return true;
	}

	render(props: FileTabSearchEditorProps): ReactNode {
		return (
			<SearchEditorView
				actionRuntime={props.actionRuntime}
				actionScope={props.actionScope}
				model={this.model}
				openFile={this.#openFile}
				platform={props.platform}
				results={props.results}
				shortcutLabelForAction={props.shortcutLabelForAction}
				workspaceId={this.#workspaceId}
			>
				{props.children}
			</SearchEditorView>
		);
	}
}
