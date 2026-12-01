import type { ActionRuntime, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import {
	fileBreadcrumbsPath,
	readFileBreadcrumbs,
	writeFileBreadcrumbs,
	type FileOverlayBreadcrumbs,
	type FileOverlayPlace,
} from '../../file-overlay';
import { filePathKey, isFilePathWithin, type FileSessionRegistry } from '../../file-session';
import type { WorkbenchLayoutStorage } from '../../workbench-layout-storage';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { openBreadcrumbsFolders } from './openBreadcrumbsFolders';
import { registerWorkbenchFileBreadcrumbsActions } from './registerWorkbenchFileBreadcrumbsActions';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchFileBreadcrumbsOptions {
	readonly actionRuntime: ActionRuntime;
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'focusBreadcrumbs' | 'openFile' | 'workspaceTabs'
	>;
	/** Where the active Workspace's files are now; null while it is not known. */
	readonly place: () => FileOverlayPlace | null;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Client's file sessions; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	/** Where this device remembers whether breadcrumbs show. */
	readonly storage: WorkbenchLayoutStorage | undefined;
	readonly workspaceId: string | null;
}

/**
 * What the shown overlay's breadcrumbs need of the Workbench, and VS Code's commands of them. Whether
 * they show is the device's choice, the same for every Workspace.
 */
export function useWorkbenchFileBreadcrumbs({
	actionRuntime,
	actionScope,
	fileOverlay: { focusBreadcrumbs, openFile, workspaceTabs },
	place,
	reportActionOutcome,
	sessions,
	storage,
	workspaceId,
}: UseWorkbenchFileBreadcrumbsOptions): FileOverlayBreadcrumbs {
	const [enabled, setEnabled] = React.useState(() => readFileBreadcrumbs(storage));
	const isEnabled = useMemoizedFn(() => enabled);
	const change = useMemoizedFn((next: boolean) => {
		setEnabled(next);
		writeFileBreadcrumbs(storage, next);
		actionRuntime.notifyChanged();
	});
	const named = useMemoizedFn((): boolean => {
		if (workspaceId === null) return false;
		const { mode, tabs } = workspaceTabs(workspaceId).store.state.getState();
		const tab = tabs.tabs.find(({ id }) => id === tabs.activeId);
		return mode.kind === 'open' && tab !== undefined && fileBreadcrumbsPath(tab.input) !== null;
	});
	React.useEffect(() => {
		const registrations = registerWorkbenchFileBreadcrumbsActions({
			change,
			focus: focusBreadcrumbs,
			isEnabled,
			named,
			runtime: actionRuntime,
			scope: actionScope,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionRuntime, actionScope, change, focusBreadcrumbs, isEnabled, named]);
	const openPicked: FileOverlayBreadcrumbs['openFile'] = useMemoizedFn((path, { preview }) => {
		const now = place();
		if (now === null || workspaceId === null) return;
		const { root, rules } = now;
		const outside = root === null || !isFilePathWithin(path, root, rules);
		reportActionOutcome('pointer', () =>
			openFile(
				{
					focus: true,
					grant: outside ? 'quick-open' : undefined,
					preview,
					resource: { key: filePathKey(path, rules), path },
					workspaceId,
				},
				{ scope: actionScope, source: 'pointer' },
			),
		);
	});
	const openFolders: FileOverlayBreadcrumbs['openFolders'] = useMemoizedFn((signal) =>
		openBreadcrumbsFolders(sessions, workspaceId, signal),
	);
	return React.useMemo(
		() => ({ enabled, openFile: openPicked, openFolders }),
		[enabled, openFolders, openPicked],
	);
}
