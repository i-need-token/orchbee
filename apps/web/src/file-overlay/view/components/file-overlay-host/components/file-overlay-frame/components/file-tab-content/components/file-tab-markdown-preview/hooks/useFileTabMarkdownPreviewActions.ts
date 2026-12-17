import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages } from '@orchbee/i18n';

import type { MarkdownPreviewHandle } from '../../../../../../../../../../../markdown-preview';
import {
	FILE_OVERLAY_ACTION_IDS,
	FILE_OVERLAY_MARKDOWN_ACTION_IDS,
	type FileTextRange,
} from '../../../../../../../../../../file-overlay-actions';
import type {
	FileTabInput,
	FileTabMarkdownPreviewInput,
} from '../../../../../../../../../../file-tab-inputs';
import type { FileTabContents } from '../../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostDispatch,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownActions } from '../../../hooks/useFileTabMarkdownActions';
import { useFileTabMarkdownMenu } from '../../../hooks/useFileTabMarkdownMenu';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../hooks/useFileTabTitleButtons';
import { useFileTabViews } from '../../../hooks/useFileTabViews';

interface FileTabMarkdownPreviewActionsOptions {
	readonly contents: FileTabContents;
	/** The shown preview; null until it shows. */
	readonly handle: MarkdownPreviewHandle | null;
	readonly input: FileTabInput;
	readonly tabId: string;
}

const NO_ITEMS: readonly FileTabTitleItem[] = [];

const OPEN_SOURCE: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.openSource,
		icon: 'file-code',
		id: 'markdown.showSource',
		input: undefined,
		label: markdownPreviewMessages.openSourceFile,
	},
];

/**
 * VS Code's Markdown commands on a preview: the way back to its text, which a preview in a tab of its
 * own opens as a file and one in its text's place shows there again, and in More Actions rendering it
 * again and locking a tab of its own to its file. The call it returns shows a line of the text, from 0.
 */
export function useFileTabMarkdownPreviewActions({
	contents,
	handle,
	input,
	tabId,
}: FileTabMarkdownPreviewActionsOptions): (line: number) => void {
	const { actionRuntime, actionScope, reportActionOutcome } = useFileOverlayHostEditor();
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const preview = input.kind === 'markdown-preview' ? input : null;
	const openSource = (selection?: FileTextRange): void => {
		if (preview === null) {
			if (selection !== undefined) {
				contents.store.openings.note(input, contents.machineOf(tabId), { selection });
			}
			contents.showView(tabId, 'code');
			focusRequest.ask();
			return;
		}
		const { resource } = preview;
		const invocation = { scope: actionScope, source: 'programmatic' } as const;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(
				FILE_OVERLAY_ACTION_IDS.openFile,
				{
					// The file's name, and its own open tab, may show its preview.
					editor: 'text-editor',
					focus: true,
					from: tabId,
					preview: true,
					resource,
					selection,
					workspaceId,
				},
				invocation,
			),
		);
	};
	const reopen = (): void => {
		contents.switchView(tabId, 'code');
		focusRequest.ask();
	};
	const toggleLock = (shown: FileTabMarkdownPreviewInput): void =>
		dispatch({
			id: tabId,
			input: { ...shown, locked: !shown.locked },
			type: 'markdown-preview-changed',
		});
	useFileTabMarkdownActions({
		openSource: () => openSource(),
		refresh: handle === null ? undefined : () => handle.refresh(),
		reopenAsSource: preview === null ? reopen : undefined,
		toggleLock: preview === null ? undefined : () => toggleLock(preview),
	});
	useFileTabViews('markdown', preview === null ? 'preview' : null, reopen);
	// VS Code's navigation@3.
	useFileTabTitleButtons(preview === null ? NO_ITEMS : OPEN_SOURCE, 3);
	useFileTabMarkdownMenu();
	return useMemoizedFn((line: number) => {
		const startLineNumber = line + 1;
		openSource({ endColumn: 1, endLineNumber: startLineNumber, startColumn: 1, startLineNumber });
	});
}
