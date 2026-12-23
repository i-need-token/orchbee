import type { ActionResult } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { codeEditorMessages } from '@orchbee/i18n';
import { useState, type ComponentProps, type ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../../../code-editor';
import { FILE_OVERLAY_IMAGE_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import type { FileSaveDecision } from '../../../../../../../../file-overlay-contract';
import { FileSaveQuestion } from '../../../../../../../file-save-question/FileSaveQuestion';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostFocusRequest,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabImageActions } from '../../hooks/useFileTabImageActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';

interface FileTabSvgProps {
	readonly contents: FileTabContents;
	/** The file's text, which the editor shows. */
	readonly document: ComponentProps<
		Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
	>['document'];
	readonly name: string;
	readonly tabId: string;
}

const REOPEN_AS_PREVIEW: readonly FileTabTitleItem[] = [
	{
		actionId: FILE_OVERLAY_IMAGE_ACTION_IDS.reopenAsPreview,
		icon: 'preview',
		id: 'imagePreview.reopenAsPreview',
		input: undefined,
		label: codeEditorMessages.imageReopenAsPreview,
	},
];

const COMPLETED: ActionResult<void> = { kind: 'completed' };

/**
 * VS Code's way from an SVG file's text to its image in the text's place, which asks the save question
 * first about unsaved edits, as the image holds none.
 */
export function FileTabSvg({ contents, document, name, tabId }: FileTabSvgProps): ReactNode {
	const commands = useFileOverlayHostCommands();
	const focusRequest = useFileOverlayHostFocusRequest();
	const [asking, setAsking] = useState(false);
	const showImage = (): void => {
		contents.openAsImage(tabId);
		focusRequest.ask();
	};
	const decide = async (decision: FileSaveDecision): Promise<void> => {
		setAsking(false);
		switch (decision) {
			case 'cancel':
				return;
			case 'discard':
				if ((await document.revert()).kind === 'ok') showImage();
				return;
			case 'save':
				if (await commands.saveTab(tabId)) showImage();
		}
	};
	const giveFocus = useMemoizedFn((): false => {
		focusRequest.ask();
		return false;
	});
	useFileTabImageActions({
		reopenAsPreview: () => {
			const state = document.getState();
			if (state.kind === 'text' && state.unsaved) setAsking(true);
			else showImage();
			return COMPLETED;
		},
	});
	useFileTabTitleButtons(REOPEN_AS_PREVIEW);
	return (
		<FileSaveQuestion
			files={[{ id: tabId, name }]}
			finalFocus={giveFocus}
			onDecide={(decision) => void decide(decision)}
			open={asking}
		/>
	);
}
