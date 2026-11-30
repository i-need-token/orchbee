import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { loadCodeEditor } from '../../code-editor';
import { loadFileOverlay, type FileOverlayStore, type FileTabContents } from '../../file-overlay';
import type { DesktopHeldEdit, DesktopHeldEdits } from '../../file-session';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

interface UseWorkbenchHeldEditsOptions {
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Where unsaved edits outlive this File Bar; absent outside Desktop. */
	readonly edits: DesktopHeldEdits | undefined;
	/** The content behind a Workspace's tabs, which starts as it is asked for. */
	readonly startContents: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
	/** The window's Workspaces, whose edits it shows again. */
	readonly workspaceIds: ReadonlySet<string>;
	readonly workspaceTabs: WorkbenchFileOverlayView['workspaceTabs'];
}

/**
 * Leaves every Workspace's unsaved edits to the File Bar that shows it next, as VS Code's hot exit
 * keeps a window's over a reload, and shows again the edits an earlier File Bar left for this window's
 * Workspaces, unsaved in their tabs. They wait until the editor and the save question have loaded, so
 * a tab with unsaved edits can always be saved or asked about.
 */
export function useWorkbenchHeldEdits({
	contentsOf,
	edits,
	startContents,
	unsavedTabs,
	workspaceIds,
	workspaceTabs,
}: UseWorkbenchHeldEditsOptions): void {
	const locale = resolveOrchbeeLocale([useOrchbeeIntl().locale]);
	const read = useMemoizedFn((): readonly DesktopHeldEdit[] =>
		unsavedTabs().flatMap(({ store, tab, workspaceId }) => {
			const edit = contentsOf(workspaceId, store)?.heldEdits(tab.id) ?? null;
			return edit === null ? [] : [{ edit, workspaceId }];
		}),
	);
	// A layout effect ends before the content's own effect lets go of its documents.
	React.useLayoutEffect(() => edits?.hold(read), [edits, read]);
	React.useEffect(() => {
		if (edits === undefined) return undefined;
		let current = true;
		const restore = (): void => {
			if (![...workspaceIds].some((id) => edits.has(id))) return;
			void Promise.all([loadCodeEditor(locale), loadFileOverlay()]).then(
				([runtime]) => {
					if (!current) return;
					for (const id of workspaceIds) {
						const contents = edits.has(id) ? startContents(id, workspaceTabs(id).store) : null;
						if (contents === null) continue;
						contents.attach((lease) => runtime.createCodeEditorFileDocuments(runtime, lease));
						for (const edit of edits.take(id)) contents.restoreEdits(edit);
					}
				},
				// Nothing to show them in; they wait for the next File Bar.
				() => undefined,
			);
		};
		restore();
		const unsubscribe = edits.subscribe(restore);
		return () => {
			current = false;
			unsubscribe();
		};
	}, [edits, locale, startContents, workspaceIds, workspaceTabs]);
}
