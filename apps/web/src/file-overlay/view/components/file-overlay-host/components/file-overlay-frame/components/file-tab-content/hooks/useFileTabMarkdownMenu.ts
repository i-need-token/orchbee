import { useMemoizedFn } from '@orchbee/foundation/react';
import { markdownPreviewMessages, useOrchbeeIntl } from '@orchbee/i18n';

import { FILE_OVERLAY_MARKDOWN_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import type { FileOverlayMenuCommand } from '../../../../../../../file-overlay-contract';
import { useFileOverlayHostEditor } from '../../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameContentMenu } from '../../../contexts/file-overlay-frame-store';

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

/** VS Code's Markdown commands in a preview's More Actions, those that the shown preview offers. */
export function useFileTabMarkdownMenu(): void {
	const intl = useOrchbeeIntl();
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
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
	useFileOverlayFrameContentMenu(menu, '1_markdown');
}
