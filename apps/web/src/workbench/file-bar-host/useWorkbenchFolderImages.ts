import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';

import { filePreviewOf, type FileOverlayListFolderImages } from '../../file-overlay';
import {
	fileNameComparer,
	filePathChild,
	filePathKey,
	filePathName,
	filePathParent,
	isFilePathWithin,
	type FileResource,
	type FileSessionRegistry,
} from '../../file-session';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { openBreadcrumbsFolders } from './openBreadcrumbsFolders';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchFolderImagesOptions {
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'openFile' | 'workspaceTabs'>;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Client's file sessions; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	readonly workspaceId: string | null;
}

/**
 * Reads the images beside one that the shown overlay's active tab shows, where the tab reads its own
 * file: in its Workspace or on the machine of its terminal. One that is gone from the folder keeps its
 * place among them while it shows.
 */
export function useWorkbenchFolderImages({
	actionScope,
	fileOverlay: { openFile, workspaceTabs },
	reportActionOutcome,
	sessions,
	workspaceId,
}: UseWorkbenchFolderImagesOptions): FileOverlayListFolderImages {
	const { locale } = useOrchbeeIntl();
	return useMemoizedFn(async (path, signal) => {
		if (workspaceId === null) return null;
		const { getState } = workspaceTabs(workspaceId).store.state;
		const activeTab = () => {
			const { activeId, tabs } = getState().tabs;
			return tabs.find(({ id }) => id === activeId);
		};
		const terminal = activeTab()?.terminal ?? null;
		const opened = await openBreadcrumbsFolders(sessions, workspaceId, terminal, signal);
		if (opened.kind === 'error') return null;
		const folders = opened.value;
		const { root, rules } = folders.place;
		const folder = filePathParent(path, rules);
		const listed = folder === null ? null : await folders.list(folder, signal);
		folders.close();
		if (folder === null || listed?.kind !== 'ok') return null;
		const names = new Map([[filePathKey(path, rules), filePathName(path, rules)]]);
		for (const { name, type, unrepresentable } of listed.value) {
			if (type !== 'file' || unrepresentable || filePreviewOf(name) !== 'image-preview') continue;
			names.set(filePathKey(filePathChild(folder, name, rules), rules), name);
		}
		const compareNames = fileNameComparer(locale);
		const outside = root === null || !isFilePathWithin(path, root, rules);
		return {
			files: [...names]
				.sort(([, one], [, other]) => compareNames(one, other))
				.map(([key, name]) => ({ key, path: filePathChild(folder, name, rules) })),
			show: (resource: FileResource) => {
				const from = activeTab()?.id;
				reportActionOutcome('button', () =>
					openFile(
						{
							editor: 'image-preview',
							focus: false,
							from,
							grant: outside ? 'quick-open' : undefined,
							preview: true,
							resource,
							workspaceId,
						},
						{ scope: actionScope, source: 'button' },
					),
				);
			},
		};
	});
}
