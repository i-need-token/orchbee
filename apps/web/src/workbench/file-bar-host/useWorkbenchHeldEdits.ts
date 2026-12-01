import { useMemoizedFn } from '@orchbee/foundation/react';
import { resolveOrchbeeLocale, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { loadCodeEditor } from '../../code-editor';
import {
	fileTabSaveName,
	loadFileOverlay,
	type FileOverlayStore,
	type FileTabContents,
} from '../../file-overlay';
import type { DesktopHeldEdit, DesktopHeldEdits } from '../../file-session';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchGoneWorkspaces } from './WorkbenchGoneWorkspaces';

interface UseWorkbenchHeldEditsOptions {
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	/** Where unsaved edits outlive this File Bar; absent outside Desktop. */
	readonly edits: DesktopHeldEdits | undefined;
	/** The Workspaces that went, whose edits come back behind their cards. */
	readonly goneWorkspaces: Pick<WorkbenchGoneWorkspaces, 'nameOf' | 'noteName'>;
	/** The content behind a Workspace's tabs, which starts as it is asked for. */
	readonly startContents: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly unsavedTabs: WorkbenchFileOverlayView['unsavedTabs'];
	readonly workspaceTabs: WorkbenchFileOverlayView['workspaceTabs'];
}

/**
 * Leaves every Workspace's unsaved edits to the File Bar that shows its machine next, as VS Code's hot
 * exit keeps a window's over a reload, and shows again the edits an earlier File Bar left, unsaved in
 * their tabs, even those of a Workspace that is gone by now. They wait until the editor and the save
 * question have loaded, so a tab with unsaved edits can always be saved or asked about.
 */
export function useWorkbenchHeldEdits({
	contentsOf,
	edits,
	goneWorkspaces,
	startContents,
	unsavedTabs,
	workspaceTabs,
}: UseWorkbenchHeldEditsOptions): void {
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	const read = useMemoizedFn((): readonly DesktopHeldEdit[] =>
		unsavedTabs().flatMap(({ store, tab, workspaceId }) => {
			const edit = contentsOf(workspaceId, store)?.heldEdits(tab.id) ?? null;
			if (edit === null) return [];
			const name = fileTabSaveName(tab, intl);
			const workspaceName = goneWorkspaces.nameOf(workspaceId) ?? '';
			return [{ edit, name, workspaceId, workspaceName }];
		}),
	);
	// A layout effect ends before the content's own effect lets go of its documents.
	React.useLayoutEffect(() => edits?.hold(read), [edits, read]);
	React.useEffect(() => {
		if (edits === undefined) return undefined;
		let current = true;
		const restore = (): void => {
			if (edits.waiting().length === 0) return;
			void Promise.all([loadCodeEditor(locale), loadFileOverlay()]).then(
				([runtime]) => {
					if (!current) return;
					for (const { workspaceId, workspaceName } of edits.waiting()) {
						const contents = startContents(workspaceId, workspaceTabs(workspaceId).store);
						if (contents === null) continue;
						goneWorkspaces.noteName(workspaceId, workspaceName);
						contents.attach((lease) => runtime.createCodeEditorFileDocuments(runtime, lease));
						for (const edit of edits.take(workspaceId)) contents.restoreEdits(edit);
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
	}, [edits, goneWorkspaces, locale, startContents, workspaceTabs]);
}
