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
	// The files the folders last opened list, which a pick among them opens where the shown tab reads
	// its own, of its Workspace or of its terminal, and where they are.
	const picking = React.useRef<{
		readonly place: FileOverlayPlace;
		readonly tabId: string | undefined;
		readonly terminal: string | null;
	} | null>(null);
	const openPicked: FileOverlayBreadcrumbs['openFile'] = useMemoizedFn((path, { preview }) => {
		const picked = picking.current;
		if (picked === null || workspaceId === null) return;
		const { root, rules } = picked.place;
		const outside = root === null || !isFilePathWithin(path, root, rules);
		reportActionOutcome('pointer', () =>
			openFile(
				{
					focus: true,
					from: picked.tabId,
					grant: outside ? 'quick-open' : undefined,
					preview,
					resource: { key: filePathKey(path, rules), path },
					terminal: picked.terminal,
					workspaceId,
				},
				{ scope: actionScope, source: 'pointer' },
			),
		);
	});
	const openFolders: FileOverlayBreadcrumbs['openFolders'] = useMemoizedFn(async (signal) => {
		const shown =
			workspaceId === null ? undefined : workspaceTabs(workspaceId).store.state.getState().tabs;
		const tab = shown?.tabs.find(({ id }) => id === shown.activeId);
		const terminal = tab?.terminal ?? null;
		const opened = await openBreadcrumbsFolders(sessions, workspaceId, terminal, signal);
		if (opened.kind === 'ok') {
			picking.current = { place: opened.value.place, tabId: tab?.id, terminal };
		}
		return opened;
	});
	return React.useMemo(
		() => ({ enabled, openFile: openPicked, openFolders }),
		[enabled, openFolders, openPicked],
	);
}
