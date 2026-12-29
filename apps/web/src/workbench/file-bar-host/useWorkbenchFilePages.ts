import {
	defineAction,
	type ActionAvailability,
	type ActionResult,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarFileEditors } from '../../file-bar';
import { FILE_OVERLAY_PAGE_ACTION_IDS, fileTabFile, isWebPageFile } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import {
	workbenchFileOverlayTabInput,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { OpenFilePage } from '../web-pages/FloatingPageOpener';
import { webPageFileAddress } from '../web-pages/web-page-file-address';
import { namedFileTab } from './file-overlay-tab-targets';
import { THIS_COMPUTER } from './this-computer';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchFilePagesOptions {
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'typedRuntime' | 'workspaceTabs'>;
	/** The machine that holds a Workspace's files, or runs a terminal, by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** Shows a file's page; null where the window opens no files as pages. */
	readonly openFilePage: OpenFilePage | null;
	readonly workspaceId: string | null;
}

/** Open in Browser on a file of the Explorer. */
type WorkbenchFilePages = Pick<FileBarFileEditors, 'openInBrowser' | 'opensInBrowser'>;

const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** The tab or the file is gone, or the window opens no pages any more. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/** The page of an HTML file; null for any other file, and for one on another machine than this one. */
function filePage({ path }: FileResource, machine: string) {
	if (machine !== THIS_COMPUTER || !isWebPageFile(path)) return null;
	const url = webPageFileAddress(path);
	return url === null ? null : { machine, url };
}

/**
 * Open in Browser, which shows an HTML file as a page of Orchbee's own browser: on a tab of the shown
 * Workspace's overlay, the one its menu or its title row is for or the active one, and on a file of the
 * Explorer. The page loads the file as it is on disk.
 */
export function useWorkbenchFilePages({
	actionScope,
	fileOverlay: { typedRuntime, workspaceTabs },
	machineOf,
	openFilePage,
	workspaceId,
}: UseWorkbenchFilePagesOptions): WorkbenchFilePages {
	React.useEffect(() => {
		if (openFilePage === null || workspaceId === null) return undefined;
		const { state } = workspaceTabs(workspaceId).store;
		const pageOf = (input: WorkbenchFileOverlayTabInput) => {
			const tab = namedFileTab(state.getState().tabs, workspaceId, input);
			const file = tab === undefined ? null : fileTabFile(tab.input);
			return file === null ? null : filePage(file.resource, tab?.machine ?? machineOf(workspaceId));
		};
		const registration = typedRuntime.register(
			actionScope,
			defineAction({
				category: FILE_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: (input) =>
						input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => (pageOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: (context, input) => {
						const page = pageOf(input);
						return page === null ? SCOPE_CHANGED : openFilePage(context, page);
					},
				},
				id: FILE_OVERLAY_PAGE_ACTION_IDS.openInBrowser,
				input: workbenchFileOverlayTabInput,
				title: webPageMessages.openInBrowser,
			}),
		);
		return () => registration.dispose();
	}, [actionScope, machineOf, openFilePage, typedRuntime, workspaceId, workspaceTabs]);
	const pageIn = useMemoizedFn(
		(
			...[{ terminal, workspaceId: id }, resource]: Parameters<FileBarFileEditors['opensInBrowser']>
		) => (openFilePage === null ? null : filePage(resource, machineOf(terminal ?? id))),
	);
	const openInBrowser = useMemoizedFn(
		(...[context, place, resource]: Parameters<FileBarFileEditors['openInBrowser']>) => {
			const page = pageIn(place, resource);
			return page === null || openFilePage === null
				? Promise.resolve(SCOPE_CHANGED)
				: openFilePage(context, page);
		},
	);
	return React.useMemo(
		() => ({
			openInBrowser,
			opensInBrowser: (place, resource) => pageIn(place, resource) !== null,
		}),
		[openInBrowser, pageIn],
	);
}
