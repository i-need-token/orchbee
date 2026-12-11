import { markdownPreviewMessages } from '@orchbee/i18n';
import type { ComponentProps, ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../file-session';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_MARKDOWN_ACTION_IDS,
} from '../../../../../../../../../file-overlay-actions';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownActions } from '../../hooks/useFileTabMarkdownActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';
import { useFileTabIsMarkdown } from './hooks/useFileTabIsMarkdown';

type TextDocument = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>['document'];

interface FileTabMarkdownProps {
	/** Whose preview takes the text's place in its tab; null where the tab shows more than the text. */
	readonly contents: FileTabContents | null;
	/** The text the editor shows, in a diff its right side's. */
	readonly document: TextDocument;
	/** The file a preview of its own shows; null for a new file, which has none. */
	readonly resource: FileResource | null;
	readonly tabId: string;
}

const NO_ITEMS: readonly FileTabTitleItem[] = [];

const OPEN_TO_SIDE: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.openPreviewToSide,
		icon: 'open-preview',
		id: 'markdown.showPreviewToSide',
		input: undefined,
		label: markdownPreviewMessages.openPreviewToSide,
	},
];

const REOPEN: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.reopenAsPreview,
		icon: 'preview',
		id: 'markdown.reopenAsPreview',
		input: undefined,
		label: markdownPreviewMessages.openAsPreview,
	},
];

/**
 * VS Code's Markdown commands and title buttons on an editor of Markdown text: its file's preview in a
 * tab of its own, which the overlay's one row of tabs holds to the side as well, and the preview in
 * the text's place. It draws nothing.
 */
export function FileTabMarkdown({
	contents,
	document,
	resource,
	tabId,
}: FileTabMarkdownProps): ReactNode {
	const { actionRuntime, actionScope, reportActionOutcome } = useFileOverlayHostEditor();
	const focusRequest = useFileOverlayHostFocusRequest();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const markdown = useFileTabIsMarkdown(document);
	const open =
		!markdown || resource === null
			? undefined
			: (): void => {
					// The Markdown Action turned its invocation into the open, so it runs the overlay's.
					const invocation = { scope: actionScope, source: 'programmatic' } as const;
					reportActionOutcome(invocation.source, () =>
						actionRuntime.execute(
							FILE_OVERLAY_ACTION_IDS.openFile,
							{
								focus: true,
								from: tabId,
								markdownPreview: { kind: 'markdown-preview', locked: false, resource },
								preview: false,
								workspaceId,
							},
							invocation,
						),
					);
				};
	const reopen =
		!markdown || contents === null
			? undefined
			: (): void => {
					contents.showMarkdownPreview(tabId, true);
					focusRequest.ask();
				};
	useFileTabMarkdownActions({
		openPreview: open,
		openPreviewToSide: open,
		reopenAsPreview: reopen,
		togglePreview: reopen,
	});
	// VS Code's navigation@1 and navigation@3.
	useFileTabTitleButtons(markdown && resource !== null ? OPEN_TO_SIDE : NO_ITEMS, 1);
	useFileTabTitleButtons(markdown && contents !== null ? REOPEN : NO_ITEMS, 3);
	return null;
}
