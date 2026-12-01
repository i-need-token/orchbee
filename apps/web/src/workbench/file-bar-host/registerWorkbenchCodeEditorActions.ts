import {
	defineAction,
	noActionInput,
	type ActionDisposable,
	type ActionMessageDescriptor,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { codeEditorMessages, workbenchMessages } from '@orchbee/i18n';

import {
	CODE_EDITOR_ACTION_IDS,
	type CodeEditorDisplay,
	type CodeEditorDisplayOptions,
} from '../../code-editor';

interface RegisterWorkbenchCodeEditorActionsOptions {
	/** How the page's editors show their text. */
	readonly display: Pick<CodeEditorDisplay, 'change' | 'getOptions'>;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** The page's editor font zoom, in Monaco's steps of a tenth of the font size. */
	readonly zoom: {
		getLevel(): number;
		setLevel(level: number): void;
	};
}

const EDITOR_CATEGORY = {
	id: 'code-editor',
	title: codeEditorMessages.actionCategory,
};
const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};

/**
 * VS Code's Increase, Decrease and Reset Editor Font Size, and what its View and Selection menus
 * switch in the editor's settings. Each holds for every editor on the page, so they exist once, in
 * the Workbench's scope, wherever the File Bar is offered, and run whether or not an editor shows.
 * The terminals keep their own size.
 */
export function registerWorkbenchCodeEditorActions({
	display,
	runtime,
	scope,
	zoom,
}: RegisterWorkbenchCodeEditorActionsOptions): ActionDisposable {
	const zoomAction = (
		id: string,
		title: ActionMessageDescriptor,
		next: (level: number) => number,
	): ActionDisposable =>
		runtime.register(
			scope,
			defineAction({
				category: EDITOR_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'code-editor.font-zoom',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						zoom.setLevel(next(zoom.getLevel()));
						return { kind: 'completed' };
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		);
	const displayAction = (
		id: string,
		title: ActionMessageDescriptor,
		{
			category = VIEW_CATEGORY,
			checked,
			next,
		}: {
			readonly category?: { readonly id: string; readonly title: ActionMessageDescriptor };
			/** Whether the Action shows a check while the editors show so; none without one. */
			readonly checked?: (options: CodeEditorDisplayOptions) => boolean;
			readonly next: (options: CodeEditorDisplayOptions) => Partial<CodeEditorDisplayOptions>;
		},
	): ActionDisposable =>
		runtime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'code-editor.display',
					mode: 'foreground',
				},
				getAvailability: () => ({
					kind: 'enabled',
					...(checked === undefined ? {} : { checked: checked(display.getOptions()) }),
				}),
				handler: {
					execute: (context) => {
						context.markCommitted();
						display.change(next(display.getOptions()));
						return { kind: 'completed' };
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		);
	const setRenderWhitespace = (
		id: string,
		renderWhitespace: CodeEditorDisplayOptions['renderWhitespace'],
	): ActionDisposable =>
		displayAction(
			id,
			{ ...codeEditorMessages.setRenderWhitespace, values: { value: renderWhitespace } },
			{
				checked: (options) => options.renderWhitespace === renderWhitespace,
				next: () => ({ renderWhitespace }),
			},
		);
	const registrations = [
		// VS Code parity: editor.action.toggleMinimap.
		displayAction(CODE_EDITOR_ACTION_IDS.toggleMinimap, codeEditorMessages.toggleMinimap, {
			checked: ({ minimap }) => minimap,
			next: ({ minimap }) => ({ minimap: !minimap }),
		}),
		// VS Code parity: editor.action.toggleRenderWhitespace.
		displayAction(
			CODE_EDITOR_ACTION_IDS.toggleRenderWhitespace,
			codeEditorMessages.toggleRenderWhitespace,
			{
				next: ({ renderWhitespace }) => ({
					renderWhitespace: renderWhitespace === 'none' ? 'all' : 'none',
				}),
			},
		),
		// VS Code parity: editor.action.renderWhitespace.none, boundary, selection, trailing and all.
		setRenderWhitespace(CODE_EDITOR_ACTION_IDS.setRenderWhitespaceNone, 'none'),
		setRenderWhitespace(CODE_EDITOR_ACTION_IDS.setRenderWhitespaceBoundary, 'boundary'),
		setRenderWhitespace(CODE_EDITOR_ACTION_IDS.setRenderWhitespaceSelection, 'selection'),
		setRenderWhitespace(CODE_EDITOR_ACTION_IDS.setRenderWhitespaceTrailing, 'trailing'),
		setRenderWhitespace(CODE_EDITOR_ACTION_IDS.setRenderWhitespaceAll, 'all'),
		// VS Code parity: editor.action.toggleRenderControlCharacter.
		displayAction(
			CODE_EDITOR_ACTION_IDS.toggleControlCharacters,
			codeEditorMessages.toggleControlCharacters,
			{
				checked: ({ renderControlCharacters }) => renderControlCharacters,
				next: ({ renderControlCharacters }) => ({
					renderControlCharacters: !renderControlCharacters,
				}),
			},
		),
		// VS Code parity: editor.action.toggleStickyScroll.
		displayAction(
			CODE_EDITOR_ACTION_IDS.toggleStickyScroll,
			codeEditorMessages.toggleStickyScroll,
			{
				checked: ({ stickyScroll }) => stickyScroll,
				next: ({ stickyScroll }) => ({ stickyScroll: !stickyScroll }),
			},
		),
		// VS Code parity: editor.action.toggleColumnSelection.
		displayAction(
			CODE_EDITOR_ACTION_IDS.toggleColumnSelection,
			codeEditorMessages.toggleColumnSelection,
			{
				category: EDITOR_CATEGORY,
				checked: ({ columnSelection }) => columnSelection,
				next: ({ columnSelection }) => ({ columnSelection: !columnSelection }),
			},
		),
		// VS Code parity: workbench.action.toggleMultiCursorModifier.
		displayAction(
			CODE_EDITOR_ACTION_IDS.toggleMultiCursorModifier,
			codeEditorMessages.toggleMultiCursorModifier,
			{
				category: EDITOR_CATEGORY,
				next: ({ multiCursorModifier }) => ({
					multiCursorModifier: multiCursorModifier === 'alt' ? 'ctrlCmd' : 'alt',
				}),
			},
		),
		// VS Code parity: editor.action.fontZoomIn.
		zoomAction(
			CODE_EDITOR_ACTION_IDS.fontZoomIn,
			codeEditorMessages.fontZoomIn,
			(level) => level + 1,
		),
		// VS Code parity: editor.action.fontZoomOut.
		zoomAction(
			CODE_EDITOR_ACTION_IDS.fontZoomOut,
			codeEditorMessages.fontZoomOut,
			(level) => level - 1,
		),
		// VS Code parity: editor.action.fontZoomReset.
		zoomAction(CODE_EDITOR_ACTION_IDS.fontZoomReset, codeEditorMessages.fontZoomReset, () => 0),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
