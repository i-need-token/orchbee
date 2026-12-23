import * as React from 'react';

import { splitFileTabPath, type FileTab } from '../../file-overlay';
import type { TimelineFollowing } from '../../file-timeline';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

const NONE: TimelineFollowing = { kind: 'none' };

function subscribeToNothing(): () => void {
	return () => undefined;
}

function noFollowing(): TimelineFollowing {
	return NONE;
}

/**
 * What a tab is of to the timeline: a file, or a change's right side, as VS Code takes an editor's
 * primary side. A list of changes leaves the timeline as it was, as a repository's graph and Git's
 * output do, which VS Code shows in no editor, and what is no file on a disk, as a new file or a
 * Markdown preview, has none.
 */
function followingOf(input: FileTab['input']): TimelineFollowing {
	switch (input.kind) {
		case 'change':
			return input.right.kind === 'untitled'
				? { kind: 'unsaved', name: input.right.name }
				: { kind: 'file', resource: input.right.resource };
		case 'commit-message':
		case 'file':
		case 'search-file':
			return { kind: 'file', resource: input.resource };
		case 'commit-diff':
		case 'git-graph':
		case 'git-output':
		case 'multi-diff':
		case 'stash-diff':
			return { kind: 'keep' };
		case 'markdown-preview':
			return { kind: 'unsaved', name: splitFileTabPath(input.resource.path).name };
		// A search editor without a file has no name here either in VS Code.
		case 'search-editor':
			return { kind: 'unsaved', name: '' };
		case 'untitled':
			return { kind: 'unsaved', name: input.name };
	}
}

/** What the shown Workspace's active tab is of, which the timeline follows. */
export function useWorkbenchTimelineFollowing(
	workspaceId: string | null,
	tabsOf: WorkbenchFileOverlayView['workspaceTabs'],
): TimelineFollowing {
	const state = workspaceId === null ? null : tabsOf(workspaceId).store.state;
	const read = React.useMemo(() => {
		if (state === null) return noFollowing;
		let followed: FileTab['input'] | null = null;
		let following = NONE;
		return (): TimelineFollowing => {
			const { activeId, tabs } = state.getState().tabs;
			const input = tabs.find((tab) => tab.id === activeId)?.input ?? null;
			if (input !== followed) {
				followed = input;
				following = input === null ? NONE : followingOf(input);
			}
			return following;
		};
	}, [state]);
	return React.useSyncExternalStore(state?.subscribe ?? subscribeToNothing, read, read);
}
