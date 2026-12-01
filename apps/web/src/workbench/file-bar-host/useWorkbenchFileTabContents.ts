import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	FileTabContentRegistry,
	type FileOverlayStore,
	type FileTabContents,
	type FileTabSearchEditorFactory,
} from '../../file-overlay';
import type { FileSessionRegistry } from '../../file-session';
import type { WorkbenchWorkspace } from '../../project-workspace';

interface UseWorkbenchFileTabContentsOptions {
	/** Makes the search editors of a Workspace's tabs. */
	readonly searchEditorsOf: (workspaceId: string) => FileTabSearchEditorFactory;
	/** The Client's file sessions; without them no tab shows content. */
	readonly sessions: FileSessionRegistry | null;
	/** The shown Workspace's overlay while it shows; null otherwise. */
	readonly store: FileOverlayStore | null;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
	/** The window's Workspaces, whose tabs' content lives while they exist. */
	readonly workspaces: readonly WorkbenchWorkspace[];
}

interface WorkbenchFileTabContentsView {
	/** Drops the content a Workspace that is gone left, with the file session its documents hold. */
	readonly drop: (workspaceId: string) => void;
	/** The content behind a Workspace's tabs in its overlay `store`; null without file sessions. */
	readonly of: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** The content behind a Workspace's tabs in its overlay `store`, once anything asked for it. */
	readonly peek: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** The content behind the shown overlay's tabs; null while no overlay shows. */
	readonly shown: FileTabContents | null;
}

/**
 * Keeps the content behind each Workspace's file tabs for this Workbench while its Workspace exists,
 * and gives the shown overlay its Workspace's. New file sessions, as a new connection brings, start
 * every Workspace's content again, with the tabs where they were.
 */
export function useWorkbenchFileTabContents({
	searchEditorsOf,
	sessions,
	store,
	workspaceId,
	workspaces,
}: UseWorkbenchFileTabContentsOptions): WorkbenchFileTabContentsView {
	const registry = React.useMemo(
		() => (sessions === null ? null : new FileTabContentRegistry(sessions, searchEditorsOf)),
		[searchEditorsOf, sessions],
	);
	React.useEffect(() => () => registry?.dispose(), [registry]);
	// A window that hides may go without another word, as may a document that its page leaves.
	React.useEffect(() => {
		if (registry === null) return undefined;
		const onLeave = (): void => registry.keepPositions();
		const onVisibilityChange = (): void => {
			if (document.visibilityState === 'hidden') registry.keepPositions();
		};
		globalThis.addEventListener('pagehide', onLeave);
		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			globalThis.removeEventListener('pagehide', onLeave);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	}, [registry]);
	React.useEffect(() => {
		registry?.retain(new Set(workspaces.map((workspace) => workspace.id)));
	}, [registry, workspaces]);
	const contentsOf = useMemoizedFn(
		(id: string, of: FileOverlayStore) => registry?.of(id, of) ?? null,
	);
	const drop = useMemoizedFn((id: string) => registry?.drop(id));
	const peek = useMemoizedFn((id: string, of: FileOverlayStore) => registry?.peek(id, of) ?? null);
	const shown =
		registry === null || store === null || workspaceId === null
			? null
			: registry.of(workspaceId, store);
	return React.useMemo(
		() => ({ drop, of: contentsOf, peek, shown }),
		[contentsOf, drop, peek, shown],
	);
}
