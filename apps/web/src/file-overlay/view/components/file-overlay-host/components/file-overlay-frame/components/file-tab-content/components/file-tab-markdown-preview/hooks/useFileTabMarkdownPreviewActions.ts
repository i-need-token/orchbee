import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';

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
import { fileTabId } from '../../../../../../../../../../model';
import type { FileTabContents } from '../../../../../../../../../../workspace-stores';
import type { FileOverlayMenuCommand } from '../../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostDispatch,
	useFileOverlayHostEditor,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentMenu } from '../../../../../contexts/file-overlay-frame-store';
import { useFileTabMarkdownActions } from '../../../hooks/useFileTabMarkdownActions';
import {
	useFileTabTitleButtons,
	type FileTabTitleItem,
} from '../../../hooks/useFileTabTitleButtons';

interface FileTabMarkdownPreviewActionsOptions {
	readonly contents: FileTabContents;
	/** The shown preview; null until it shows. */
	readonly handle: MarkdownPreviewHandle | null;
	readonly input: FileTabInput;
	readonly tabId: string;
}

const OPEN_SOURCE: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.openSource,
		icon: 'file-code',
		id: 'markdown.showSource',
		input: undefined,
		label: markdownPreviewMessages.openSourceFile,
	},
];

const REOPEN_AS_SOURCE: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_MARKDOWN_ACTION_IDS.reopenAsSource,
		icon: 'file-code',
		id: 'markdown.reopenAsSource',
		input: undefined,
		label: markdownPreviewMessages.reopenAsSource,
	},
];

/** VS Code's group 1_markdown of the editor title. */
const MENU = [
	{
		command: 'refresh',
		id: 'markdown.preview.refresh',
		title: markdownPreviewMessages.refreshPreview,
	},
	{
		command: 'toggleLock',
		id: 'markdown.preview.toggleLock',
		title: markdownPreviewMessages.togglePreviewLocking,
	},
] as const;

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
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, reportActionOutcome, shortcutLabelForAction } =
		useFileOverlayHostEditor();
	const dispatch = useFileOverlayHostDispatch();
	const focusRequest = useFileOverlayHostFocusRequest();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const preview = input.kind === 'markdown-preview' ? input : null;
	const openSource = (selection?: FileTextRange): void => {
		if (preview === null) {
			if (selection !== undefined) contents.store.openings.note(input, { selection });
			contents.showMarkdownPreview(tabId, false);
			focusRequest.ask();
			return;
		}
		const { resource } = preview;
		// The file's own tab may show its preview, which the person asks the text of.
		contents.showMarkdownPreview(fileTabId({ kind: 'file', resource }), false);
		const invocation = { scope: actionScope, source: 'programmatic' } as const;
		reportActionOutcome(invocation.source, () =>
			actionRuntime.execute(
				FILE_OVERLAY_ACTION_IDS.openFile,
				{ focus: true, preview: true, resource, selection, workspaceId },
				invocation,
			),
		);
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
		reopenAsSource: preview === null ? () => openSource() : undefined,
		toggleLock: preview === null ? undefined : () => toggleLock(preview),
		togglePreview: preview === null ? () => openSource() : undefined,
	});
	// VS Code's navigation@3.
	useFileTabTitleButtons(preview === null ? REOPEN_AS_SOURCE : OPEN_SOURCE, 3);
	const menu = useMemoizedFn((): readonly FileOverlayMenuCommand[] => {
		const invocation = { scope: actionScope, source: 'menu' } as const;
		return MENU.flatMap(({ command, id, title }): FileOverlayMenuCommand[] => {
			const actionId = FILE_OVERLAY_MARKDOWN_ACTION_IDS[command];
			const resolved = actionRuntime.resolveAction(actionId, undefined, invocation);
			if (resolved === null || resolved.availability.kind === 'hidden') return [];
			return [
				{
					disabled: resolved.availability.kind === 'disabled',
					id,
					kind: 'command',
					label: intl.formatMessage(title),
					run: () => {
						actionRuntime.execute(actionId, undefined, invocation);
					},
					shortcut: shortcutLabelForAction(actionId),
				},
			];
		});
	});
	// VS Code's group 1_markdown.
	useFileOverlayFrameContentMenu(menu, 1);
	return useMemoizedFn((line: number) => {
		const startLineNumber = line + 1;
		openSource({ endColumn: 1, endLineNumber: startLineNumber, startColumn: 1, startLineNumber });
	});
}
