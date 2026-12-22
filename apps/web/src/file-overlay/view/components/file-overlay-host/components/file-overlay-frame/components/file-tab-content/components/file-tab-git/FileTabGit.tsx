import { sourceControlMessages } from '@orchbee/i18n';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { CodeEditorQuickDiff } from '../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../file-session';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostContents,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabGit } from '../../hooks/useFileTabGit';
import { useFileTabGitActions } from '../../hooks/useFileTabGitActions';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';

const NO_ITEMS: readonly FileTabTitleItem[] = [];
const subscribeToNothing = (): (() => void) => () => undefined;

interface FileTabGitProps {
	/** The editor's changes, whose ranges the commands act on; null in the image preview. */
	readonly quickDiff: CodeEditorQuickDiff | null;
	readonly resource: FileResource;
	readonly tabId: string;
}

/**
 * VS Code's Git in a file tab's title while Source Control lists a change of its file: Open Changes,
 * which opens the change, the Changes group's before the staged one's, as a preview with the keys,
 * and Stage and Unstage Changes in More Actions. A file whose change opens as the file itself, as an
 * untracked one, offers no Open Changes. The changes its editor's selections touch are staged and
 * reverted by VS Code's commands for both. It draws nothing.
 */
export function FileTabGit({ quickDiff, resource, tabId }: FileTabGitProps): ReactNode {
	const git = useFileTabGit(tabId);
	const contents = useFileOverlayHostContents();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const change = useSyncExternalStore(
		git?.subscribe ?? subscribeToNothing,
		() => git?.change(resource) ?? null,
	);
	const items = useMemo(
		(): readonly FileTabTitleItem[] =>
			change === null
				? NO_ITEMS
				: [
						{
							actionId: FILE_OVERLAY_ACTION_IDS.openFile,
							icon: 'compare-changes',
							id: 'git.openChange',
							input: { change, focus: true, from: tabId, preview: true, workspaceId },
							label: sourceControlMessages.openChange,
						},
					],
		[change, tabId, workspaceId],
	);
	// VS Code's navigation@2.
	useFileTabTitleButtons(items, 2);
	useFileTabGitActions({
		current: () => true,
		diff: false,
		encoding: () => {
			const state = contents?.fileDocument(resource.key, contents.machineOf(tabId))?.getState();
			if (state?.kind !== 'text') return null;
			const { bom, encoding } = state.content;
			return { bom, encoding };
		},
		ranges: () => quickDiff?.ranges() ?? null,
		resource,
		tabId,
		version: 'workingTree',
	});
	return null;
}
