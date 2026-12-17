import { useMemoizedFn } from '@orchbee/foundation/react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import type {
	CodeEditorOverlayDocuments,
	CodeEditorOverlayHold,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../file-session';
import type {
	loadMarkdownPreview,
	MarkdownPreviewHandle,
	MarkdownPreviewPorts,
	MarkdownPreviewPosition,
	MarkdownPreviewStart,
	MarkdownPreviewText,
} from '../../../../../../../../../../markdown-preview';
import type { FileTabMarkdownPreviewInput } from '../../../../../../../../../file-tab-inputs';
import type {
	FileTabContents,
	FileTabTextDocument,
} from '../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownLinks } from '../../hooks/useFileTabMarkdownLinks';
import { holdMarkdownImage } from './utils/holdMarkdownImage';

type TextState = Extract<ReturnType<FileTabTextDocument['getState']>, { readonly kind: 'text' }>;

/** A preview that shows, and the text it shows. */
export interface FileTabShownMarkdown {
	readonly handle: MarkdownPreviewHandle;
	readonly model: TextState['model'];
}

interface FileTabMarkdownDocumentProps {
	/** The Markdown preview's chunk. */
	readonly chunk: Awaited<ReturnType<typeof loadMarkdownPreview>>;
	readonly contents: FileTabContents;
	/** The Workspace's documents, which the images are held from. */
	readonly documents: CodeEditorOverlayDocuments;
	/** This text's preview; null until it shows. */
	readonly handle: MarkdownPreviewHandle | null;
	/** The text's hold, with where its file's editor was left. */
	readonly hold: Extract<CodeEditorOverlayHold, { readonly kind: 'text' }>;
	readonly label: string;
	readonly model: TextState['model'];
	readonly onOpenSource: (line: number) => void;
	readonly onShown: (shown: FileTabShownMarkdown | null) => void;
	/** The preview in a tab of its own; null where it takes its text's place in the file's tab. */
	readonly preview: FileTabMarkdownPreviewInput | null;
	/** The previewed file; null for a new file. */
	readonly resource: FileResource | null;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
	readonly tabId: string;
}

/**
 * The preview of one text, which starts where its file's editor was left and leaves it where the
 * preview is scrolled to, as VS Code's preview and editor scroll together.
 */
export function FileTabMarkdownDocument({
	chunk,
	contents,
	documents,
	handle,
	hold: { viewStateKey, viewStates },
	label,
	model,
	onOpenSource,
	onShown,
	preview,
	resource,
	runtime,
	tabId,
}: FileTabMarkdownDocumentProps): ReactNode {
	const platform = useFileOverlayHostPlatform();
	const { markdownLinks } = useFileOverlayHostEditor();
	const { openings } = contents.store;
	const [start] = useState((): MarkdownPreviewStart => {
		const fragment = openings.markdownFragment(tabId);
		if (fragment !== null) return { fragment, kind: 'fragment' };
		const place = contents.markdownPlace(tabId);
		const left = viewStates.current(viewStateKey);
		// Where this preview was left, unless its file's editor has moved on since.
		if (place?.key === viewStateKey && place.editor === left) {
			return { kind: 'scroll-top', scrollTop: place.scrollTop };
		}
		return {
			kind: 'line',
			line: left === undefined ? 0 : runtime.topLineOfViewState(left, model),
		};
	});
	useEffect(() => openings.markdownStarted(tabId), [openings, tabId]);
	const onScroll = useMemoizedFn(({ line, scrollTop }: MarkdownPreviewPosition) => {
		if (model.isDisposed()) return;
		const editor = runtime.viewStateAtLine(viewStates.current(viewStateKey), line, model);
		viewStates.set(viewStateKey, editor);
		contents.keepMarkdownPlace(tabId, { editor, key: viewStateKey, scrollTop });
	});
	const text = useMemo(
		(): MarkdownPreviewText => ({
			// A text let go of while its preview still shows.
			get: () => (model.isDisposed() ? '' : model.getValue()),
			subscribe: (listener) => {
				const changes = model.onDidChangeContent(listener);
				return () => changes.dispose();
			},
		}),
		[model],
	);
	const onHandle = useMemoizedFn((shown: MarkdownPreviewHandle | null) =>
		onShown(shown === null ? null : { handle: shown, model }),
	);
	const { openImage, openLink } = useFileTabMarkdownLinks({
		contents,
		hasFocus: () => handle?.hasFocus() === true,
		preview,
		resource,
		scrollTo: (fragment) => handle?.scrollTo({ fragment, kind: 'fragment' }),
		tabId,
	});
	const ports = useMemo(
		(): MarkdownPreviewPorts => ({
			highlight: (code, language) => runtime.tokenizeCode(code, language, runtime),
			holdImage: (path) =>
				runtime.imagePreviewMimeType(path) === undefined
					? null
					: holdMarkdownImage(documents, (signal) =>
							markdownLinks.locate(resource, path, signal, contents.terminalOf(tabId)),
						),
			openImage,
			openLink,
			openSource: onOpenSource,
		}),
		[
			contents,
			documents,
			markdownLinks,
			onOpenSource,
			openImage,
			openLink,
			resource,
			runtime,
			tabId,
		],
	);
	return (
		<chunk.MarkdownPreview
			label={label}
			platform={platform}
			ports={ports}
			start={start}
			text={text}
			onHandle={onHandle}
			onScroll={onScroll}
		/>
	);
}
