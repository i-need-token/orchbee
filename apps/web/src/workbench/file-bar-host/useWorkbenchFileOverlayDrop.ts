import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { FileDragFile } from '../../file-drag';
import {
	fileTabFile,
	type FileOverlayFrameDrop,
	type FileOverlayOpenFile,
	type FileOverlayStore,
	type FileTab,
} from '../../file-overlay';
import {
	filePathKey,
	readFilePathRules,
	type DesktopLocalFileHost,
	type FilePathRules,
	type FileSessionRegistry,
} from '../../file-session';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import { fileOverlayFrameDrop } from './fileOverlayFrameDrop';

interface UseWorkbenchFileOverlayDropOptions {
	/** The Workbench's own scope, where the overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Brings the window to the front. */
	readonly focusWindow: () => void;
	/** This computer's own files; null where the active Workspace is on another machine. */
	readonly localFileHost: DesktopLocalFileHost | null;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Client's file sessions, which tell how a Workspace's machine writes paths. */
	readonly sessions: FileSessionRegistry | null;
	/** The active Workspace's overlay; null outside a Workspace. */
	readonly store: FileOverlayStore | null;
	/** The active Workspace; null outside a Workspace. */
	readonly workspaceId: string | null;
}

/** The places of the files in a drop, without the folders, by which the host knows their paths. */
function droppedFilePlaces(transfer: DataTransfer): readonly number[] {
	return Array.from(transfer.items)
		.filter((item) => item.kind === 'file')
		.flatMap((item, place) => (item.webkitGetAsEntry()?.isDirectory === true ? [] : [place]));
}

/**
 * The tab that files dropped before `place` go before, one after another, or null for last: the first
 * from there on that is none of theirs, since theirs move there as well.
 */
function tabAfterDrop(
	tabs: readonly FileTab[],
	place: string | null,
	dropped: ReadonlySet<string>,
): string | null {
	const from = tabs.findIndex((tab) => tab.id === place);
	if (from < 0) return null;
	const moves = ({ input }: FileTab): boolean => {
		const file = input.kind === 'change' ? null : fileTabFile(input);
		return file !== null && dropped.has(file.resource.key);
	};
	return tabs.slice(from).find((tab) => !moves(tab))?.id ?? null;
}

/**
 * What the shown Workspace's overlay does with files dropped on its frame, as VS Code's editor area
 * does: it opens them pinned, the first active with the keys, and between two tabs of the row where
 * they are dropped there. Files dragged in from outside Orchbee open where they are, whether or not
 * they are in the Workspace's root, once the window is in front; folders among them open nothing.
 */
export function useWorkbenchFileOverlayDrop({
	actionScope,
	focusWindow,
	localFileHost,
	openFile,
	reportActionOutcome,
	sessions,
	store,
	workspaceId,
}: UseWorkbenchFileOverlayDropOptions): FileOverlayFrameDrop | null {
	const openPinned = useMemoizedFn(
		(
			files: readonly FileDragFile[],
			rules: FilePathRules,
			droppedIn: string,
			before: string | null | undefined,
			{ grant, terminal }: { readonly grant?: 'os-open'; readonly terminal: string | null },
		) => {
			const [first] = files;
			if (first === undefined) return;
			const open = (
				{ path, selection }: FileDragFile,
				focus: boolean,
				place: string | null | undefined,
			): void => {
				reportActionOutcome('pointer', () =>
					openFile(
						{
							before: place,
							focus,
							grant,
							preview: false,
							resource: { key: filePathKey(path, rules), path },
							...(selection === undefined ? {} : { selection }),
							terminal,
							workspaceId: droppedIn,
						},
						{ scope: actionScope, source: 'pointer' },
					),
				);
			};
			if (files.length === 1) {
				open(first, true, before);
				return;
			}
			const dropped = new Set(files.map(({ path }) => filePathKey(path, rules)));
			const tabs = store?.state.getState().tabs.tabs ?? [];
			const place = before === undefined ? undefined : tabAfterDrop(tabs, before, dropped);
			for (const file of files) open(file, false, place);
			open(first, true, undefined);
		},
	);
	const openArriving = useMemoizedFn(
		async (transfer: DataTransfer, before: string | null | undefined): Promise<void> => {
			if (localFileHost === null || sessions === null || workspaceId === null) return;
			const places = droppedFilePlaces(transfer);
			const arriving = await localFileHost.arrivingPaths();
			const paths = places.map((place) => arriving?.[place] ?? '').filter((path) => path !== '');
			const files = paths.map((path) => ({ path }));
			if (files.length === 0) return;
			focusWindow();
			const hold = sessions.hold(workspaceId);
			try {
				const rules = await readFilePathRules(hold.session, new AbortController().signal);
				const opened = { grant: 'os-open', terminal: null } as const;
				if (rules !== null) openPinned(files, rules, workspaceId, before, opened);
			} finally {
				hold.release();
			}
		},
	);
	const takesArriving = localFileHost !== null && sessions !== null;
	return React.useMemo(
		() =>
			workspaceId === null
				? null
				: fileOverlayFrameDrop({
						open: ({ files, rules, terminal, workspaceId: droppedIn }, before) =>
							openPinned(files, rules, droppedIn, before, { terminal }),
						openArriving: takesArriving
							? (transfer, before) => {
									void openArriving(transfer, before);
								}
							: null,
						workspaceId,
					}),
		[openArriving, openPinned, takesArriving, workspaceId],
	);
}
