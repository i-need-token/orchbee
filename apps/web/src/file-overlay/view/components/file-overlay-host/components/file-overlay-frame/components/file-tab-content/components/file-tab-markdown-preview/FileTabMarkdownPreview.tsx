import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import type {
	CodeEditorOverlayDocuments,
	CodeEditorOverlayHold,
	loadCodeEditor,
} from '../../../../../../../../../../code-editor';
import type { FileTabInput } from '../../../../../../../../../file-tab-inputs';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import { useFileOverlayHostOfferContentFocus } from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabFind } from '../../hooks/useFileTabFind';
import { FileTabContentFailure } from '../file-tab-content-failure/FileTabContentFailure';
import {
	FileTabMarkdownDocument,
	type FileTabShownMarkdown,
} from '../file-tab-markdown-document/FileTabMarkdownDocument';
import { useFileTabMarkdownPreviewActions } from './hooks/useFileTabMarkdownPreviewActions';
import { useFileTabMarkdownRuntime } from './hooks/useFileTabMarkdownRuntime';
import styles from './FileTabMarkdownPreview.module.css';

interface FileTabMarkdownPreviewProps {
	readonly contents: FileTabContents;
	/** The Workspace's documents, which the preview's images are held from. */
	readonly documents: CodeEditorOverlayDocuments;
	readonly hold: Extract<CodeEditorOverlayHold, { readonly kind: 'text' }>;
	/** What the tab shows: a preview, or a file whose preview takes its text's place. */
	readonly input: FileTabInput;
	/** The previewed file's name. */
	readonly name: string;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
	readonly tabId: string;
}

/**
 * The active tab's Markdown preview: of the file VS Code's preview tab shows, or of the tab's own
 * text in its place. It follows the text's unsaved edits, and takes the keys an ask gave its tab once
 * it shows, or the message that says why it does not.
 */
export function FileTabMarkdownPreview({
	contents,
	documents,
	hold,
	input,
	name,
	runtime,
	tabId,
}: FileTabMarkdownPreviewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { load, retry } = useFileTabMarkdownRuntime();
	const { document } = hold;
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const [shown, setShown] = useState<FileTabShownMarkdown | null>(null);
	// As the tab moves to another text, the preview that goes cannot take the keys.
	const handle = state.kind === 'text' && shown?.model === state.model ? shown.handle : null;
	const placeholderReference = useRef<HTMLDivElement>(null);
	const takeKeys = useMemoizedFn((options: FocusOptions) => {
		if (handle === null) placeholderReference.current?.focus({ ...options, preventScroll: true });
		else handle.focus(options);
	});
	const refused = state.kind !== 'loading' && state.kind !== 'text';
	useFileOverlayHostOfferContentFocus(
		tabId,
		refused || (state.kind === 'text' && handle !== null) ? takeKeys : null,
	);
	useFileTabFind(handle === null ? null : { run: () => handle.find(), writable: () => false });
	const openSource = useFileTabMarkdownPreviewActions({ contents, handle, input, tabId });
	if (state.kind === 'loading') return null;
	if (state.kind !== 'text') {
		return (
			<div className={styles['root']} ref={placeholderReference} tabIndex={-1}>
				{state.kind === 'error' && state.error.code === 'not-found' ? (
					<p className={styles['message']}>
						{intl.formatMessage(markdownPreviewMessages.notFound, { name })}
					</p>
				) : (
					<runtime.CodeEditorDocumentPlaceholder document={document} name={name} state={state} />
				)}
			</div>
		);
	}
	if (load.kind === 'failed') return <FileTabContentFailure onRetry={retry} />;
	if (load.kind === 'loading') return null;
	return (
		<FileTabMarkdownDocument
			chunk={load.runtime}
			contents={contents}
			documents={documents}
			handle={handle}
			hold={hold}
			// Each text starts where its own file's editor was left.
			key={state.model.id}
			label={intl.formatMessage(markdownPreviewMessages.label, { name })}
			model={state.model}
			preview={input.kind === 'markdown-preview' ? input : null}
			resource={input.kind === 'markdown-preview' || input.kind === 'file' ? input.resource : null}
			runtime={runtime}
			tabId={tabId}
			onOpenSource={openSource}
			onShown={setShown}
		/>
	);
}
