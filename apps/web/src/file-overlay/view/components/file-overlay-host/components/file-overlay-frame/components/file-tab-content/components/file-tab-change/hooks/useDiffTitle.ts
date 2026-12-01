import { useMemoizedFn } from '@orchbee/foundation/react';

import type { CodeEditorDiffHandle } from '../../../../../../../../../../../code-editor';
import type { FileOverlayMenuCommand } from '../../../../../../../../../file-overlay-contract';
import { useFileOverlayFrameContentMenu } from '../../../../../contexts/file-overlay-frame-store';
import { useFileTabDiffView } from '../../../hooks/useFileTabDiffView';
import { useFileTabMenuCommands } from '../../../hooks/useFileTabMenuCommands';
import { useFileTabTitleButtons } from '../../../hooks/useFileTabTitleButtons';
import {
	ACCESSIBLE_VIEWER_ITEMS,
	DIFF_TITLE_ITEMS,
	DIFF_VIEW_ITEMS,
} from '../constants/diff-title-items';

/**
 * The shown diff's title, as VS Code's: the buttons every diff has after those of Git, from VS Code's
 * order 10 on, and in More Actions how diffs show and the accessible viewer.
 */
export function useDiffTitle(handle: CodeEditorDiffHandle | null): void {
	const menuCommands = useFileTabMenuCommands();
	useFileTabTitleButtons(DIFF_TITLE_ITEMS, 10);
	const viewItems = useMemoizedFn((): readonly FileOverlayMenuCommand[] =>
		menuCommands(DIFF_VIEW_ITEMS),
	);
	useFileTabDiffView(handle?.layout ?? null, viewItems);
	const accessibleViewer = useMemoizedFn((): readonly FileOverlayMenuCommand[] =>
		menuCommands(ACCESSIBLE_VIEWER_ITEMS),
	);
	useFileOverlayFrameContentMenu(accessibleViewer, '2_diff');
}
