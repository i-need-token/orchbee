import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../code-editor';
import {
	HtmlPreview,
	type HtmlPreviewHandle,
	type HtmlPreviewPorts,
	type HtmlPreviewText,
} from '../../../../../../../../html-preview';
import type { FileTabContents, FileTabPage } from '../../../../../../../workspace-stores';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostPageStands,
} from '../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownLinks } from '../../../file-overlay-frame/components/file-tab-content/hooks/useFileTabMarkdownLinks';
import { FileTabPreviewMessage } from '../file-tab-preview-message/FileTabPreviewMessage';

interface FileTabHtmlPreviewProps {
	readonly contents: FileTabContents;
	/** The file's name. */
	readonly name: string;
	readonly page: Extract<FileTabPage, { readonly preview: 'html-preview' }>;
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
	readonly shown: boolean;
}

const nowhere = (): void => undefined;

/**
 * An HTML file's text as a page, which follows its unsaved edits and the files it takes in of those
 * beside it, or the message that says why it does not show. Its links open as a Markdown preview's do.
 */
export function FileTabHtmlPreview({
	contents,
	name,
	page: {
		hold: { document },
		id,
		resource,
		scope,
		tabId,
	},
	runtime,
	shown,
}: FileTabHtmlPreviewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { markdownLinks } = useFileOverlayHostEditor();
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const model = state.kind === 'text' ? state.model : null;
	const { publishHandle } = useFileOverlayHostPageStands();
	const onHandle = useMemoizedFn((handle: HtmlPreviewHandle | null) => publishHandle(id, handle));
	const text = useMemo(
		(): HtmlPreviewText | null =>
			model === null
				? null
				: {
						// A text let go of while its page still shows.
						get: () => (model.isDisposed() ? '' : model.getValue()),
						subscribe: (listener) => {
							const changes = model.onDidChangeContent(listener);
							return () => changes.dispose();
						},
					},
		[model],
	);
	const { openLink } = useFileTabMarkdownLinks({
		contents,
		hasFocus: () => false,
		preview: null,
		resource,
		// The page itself goes to its own places.
		scrollTo: nowhere,
		tabId,
	});
	const ports = useMemo(
		(): HtmlPreviewPorts => ({
			holdFile: (file) => scope.openBytes(file),
			locateFile: async (path, from, signal) => {
				const terminal = contents.terminalOf(tabId);
				const file = await markdownLinks.locate(from ?? resource, path, signal, terminal);
				return file?.resource ?? null;
			},
			openLink,
		}),
		[contents, markdownLinks, openLink, resource, scope, tabId],
	);
	return (
		<>
			{text === null ? null : (
				<HtmlPreview
					label={intl.formatMessage(fileOverlayMessages.viewPreviewOf, { name })}
					ports={ports}
					shown={shown}
					text={text}
					onHandle={onHandle}
				/>
			)}
			{shown && state.kind !== 'loading' && state.kind !== 'text' ? (
				<FileTabPreviewMessage tabId={tabId}>
					<runtime.CodeEditorDocumentPlaceholder document={document} name={name} state={state} />
				</FileTabPreviewMessage>
			) : null}
		</>
	);
}
