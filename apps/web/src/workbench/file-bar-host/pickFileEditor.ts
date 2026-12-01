import { fileOverlayMessages, type IntlShape, type MessageDescriptor } from '@orchbee/i18n';

import { imagePreviewMimeType } from '../../code-editor';
import { isSearchEditorPath, splitFileTabPath, type FileTabContents } from '../../file-overlay';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';

type FileEditor = NonNullable<ReturnType<FileTabContents['editorOf']>>;

interface PickFileEditorOptions {
	/** The editor the file is open in; null while it is not. */
	readonly activeEditor: FileEditor | null;
	readonly intl: IntlShape;
	/** The file's path, as the Workspace's file session names it. */
	readonly path: string;
	readonly quickInput: Pick<WorkbenchQuickInputSessions, 'pick'>;
	readonly signal: AbortSignal;
}

const LABELS: Readonly<Record<FileEditor, MessageDescriptor>> = {
	'image-preview': fileOverlayMessages.openWithImagePreview,
	'markdown-preview': fileOverlayMessages.openWithMarkdownPreview,
	'search-editor': fileOverlayMessages.openWithSearchEditor,
	'text-editor': fileOverlayMessages.openWithTextEditor,
};

/** The editors VS Code registers for a file's name, the text editor first. */
function editorsOf(path: string): readonly FileEditor[] {
	return [
		'text-editor',
		...(path.toLowerCase().endsWith('.md') ? (['markdown-preview'] as const) : []),
		...(imagePreviewMimeType(path) === undefined ? [] : (['image-preview'] as const)),
		...(isSearchEditorPath(path) ? (['search-editor'] as const) : []),
	];
}

/** The editor a file opens in by its name. */
function defaultEditorOf(path: string): FileEditor {
	if (isSearchEditorPath(path)) return 'search-editor';
	return imagePreviewMimeType(path) === undefined ? 'text-editor' : 'image-preview';
}

/** What the list says of an editor beside its name. */
function descriptionOf(active: boolean, standard: boolean): MessageDescriptor | null {
	if (active && standard) return fileOverlayMessages.openWithActiveDefault;
	if (active) return fileOverlayMessages.openWithActive;
	return standard ? fileOverlayMessages.openWithDefault : null;
}

/**
 * VS Code's Open With: lists the editors that can show a file, with the one it is open in and the one
 * it opens in by its name, and answers the one picked, and whether the keys stay where they were, as
 * after a pick in the background; null once the pick is cancelled.
 */
export async function pickFileEditor({
	activeEditor,
	intl,
	path,
	quickInput,
	signal,
}: PickFileEditorOptions): Promise<{
	readonly editor: FileEditor;
	readonly inBackground: boolean;
} | null> {
	const standard = defaultEditorOf(path);
	const background = new AbortController();
	let inBackground: FileEditor | null = null;
	const outcome = await quickInput.pick<FileEditor>({
		entries: editorsOf(path).map((editor) => {
			const description = descriptionOf(editor === activeEditor, editor === standard);
			return {
				description: description === null ? undefined : intl.formatMessage(description),
				id: editor,
				kind: 'item',
				label: intl.formatMessage(LABELS[editor]),
				value: editor,
			};
		}),
		onAcceptInBackground: (editor) => {
			inBackground = editor;
			background.abort();
		},
		placeholder: intl.formatMessage(fileOverlayMessages.openWithPlaceholder, {
			name: splitFileTabPath(path).name,
		}),
		signal: AbortSignal.any([signal, background.signal]),
	});
	if (outcome.kind === 'accepted') return { editor: outcome.value, inBackground: false };
	return inBackground === null ? null : { editor: inBackground, inBackground: true };
}
