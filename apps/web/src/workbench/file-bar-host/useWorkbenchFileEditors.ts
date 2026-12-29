import type { ActionExecutionContext, ActionResult, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarFileEditors } from '../../file-bar';
import { isFileTextPreview, type FileOverlayStore, type FileTabContents } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { pickFileEditor } from './pickFileEditor';
import { registerWorkbenchFileComparisonActions } from './registerWorkbenchFileComparisonActions';
import {
	registerWorkbenchReopenWithAction,
	type WorkbenchReopenedTab,
} from './registerWorkbenchReopenWithAction';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { WorkbenchFileComparisons, type WorkbenchComparedFile } from './WorkbenchFileComparisons';

interface UseWorkbenchFileEditorsOptions {
	readonly actionScope: ActionScope;
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'openFile' | 'typedRuntime' | 'workspaceTabs'
	>;
	/** Open in Browser, which shows a file as a web page. */
	readonly filePages: Pick<FileBarFileEditors, 'openInBrowser' | 'opensInBrowser'>;
	/** Asks about a file's unsaved text before an editor without it shows the file; whether it may. */
	readonly leaveText: (
		workspaceId: string,
		machine: string | undefined,
		resource: FileResource,
	) => Promise<boolean>;
	/** Where Open With and Reopen Editor With list the editors. */
	readonly quickInput: WorkbenchQuickInputSessions;
	/**
	 * The machine a Workspace's tabs of a terminal's files, by its Presentation, or of its own for
	 * none, name where that is not the Workspace's.
	 */
	readonly tabMachine: (workspaceId: string, terminal: string | null) => string | undefined;
	readonly workspaceId: string | null;
}

type OpenWith = Parameters<FileBarFileEditors['openWith']>;
type PickedEditor = NonNullable<Awaited<ReturnType<typeof pickFileEditor>>>['editor'];

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** How an open names the editor that shows its file. */
function shownIn(editor: PickedEditor) {
	return editor === 'markdown-preview'
		? ({ asMarkdownPreview: { fragment: null } } as const)
		: ({ editor } as const);
}

/**
 * The window's comparisons of two files, which the Explorer and the shown overlay's tabs open, and Open
 * With and Reopen Editor With, which the Explorer opens a file and a tab shows its own in an editor of
 * the person's choice with.
 */
export function useWorkbenchFileEditors({
	actionScope,
	contentsOf,
	fileOverlay,
	filePages,
	leaveText,
	quickInput,
	tabMachine,
	workspaceId,
}: UseWorkbenchFileEditorsOptions): FileBarFileEditors {
	const intl = useOrchbeeIntl();
	const readIntl = useMemoizedFn(() => intl);
	const openFile = useMemoizedFn((...args: Parameters<typeof fileOverlay.openFile>) =>
		fileOverlay.openFile(...args),
	);
	const tabsOf = useMemoizedFn((id: string) => fileOverlay.workspaceTabs(id));
	const [comparisons] = React.useState(
		() => new WorkbenchFileComparisons({ openFile, readIntl, tabsOf }),
	);
	const pickEditor = useMemoizedFn(
		(id: string, resource: FileResource, machine: string | undefined, signal: AbortSignal) => {
			const { store } = tabsOf(id);
			// VS Code's active editor of a file is the first of its group that shows the file itself.
			const shown = store.state
				.getState()
				.tabs.tabs.find(
					({ input, machine: on }) =>
						(input.kind === 'file' || input.kind === 'search-file') &&
						input.resource.key === resource.key &&
						on === machine,
				);
			return pickFileEditor({
				activeEditor: shown === undefined ? null : (contentsOf(id, store)?.editorOf(shown) ?? null),
				intl,
				opensAsCode: store.views.opensAsCode(resource.path),
				path: resource.path,
				quickInput,
				signal,
			});
		},
	);
	/**
	 * Whether a file's tab may show the editor: one that holds no text, as the image preview, has unsaved
	 * text saved or let go first, as VS Code asks before it closes the text editor it replaces, which it
	 * shows meanwhile.
	 */
	const mayShow = useMemoizedFn(
		async (
			id: string,
			resource: FileResource,
			machine: string | undefined,
			editor: PickedEditor,
		): Promise<boolean> => {
			if (editor === 'search-editor' || editor === 'text-editor' || isFileTextPreview(editor)) {
				return true;
			}
			const { dispatch, store } = tabsOf(id);
			const { tabs } = store.state.getState().tabs;
			const own = tabs.find(
				(tab) =>
					tab.input.kind === 'file' &&
					tab.input.resource.key === resource.key &&
					tab.machine === machine,
			);
			const text = own === undefined ? null : contentsOf(id, store)?.textDocument(own.id);
			const state = text?.getState();
			if (own === undefined || state?.kind !== 'text' || !state.unsaved) return true;
			dispatch({ id: own.id, type: 'tab-activated' });
			return leaveText(id, machine, resource);
		},
	);
	const openWith = useMemoizedFn(async (...[context, place, resource]: OpenWith) => {
		const { terminal, workspaceId: id } = place;
		const machine = tabMachine(id, terminal);
		const picked = await pickEditor(id, resource, machine, context.signal);
		if (picked === null) return CANCELLED;
		context.markCommitted();
		const { editor, inBackground } = picked;
		if (!(await mayShow(id, resource, machine, editor))) return CANCELLED;
		return openFile(
			{
				...shownIn(editor),
				focus: !inBackground,
				preview: true,
				resource,
				terminal,
				workspaceId: id,
			},
			{ scope: actionScope, source: 'programmatic' },
		).completion;
	});
	const reopenWith = useMemoizedFn(
		async (
			context: ActionExecutionContext,
			id: string,
			tabs: readonly WorkbenchReopenedTab[],
			signal: AbortSignal,
		): Promise<ActionResult<void>> => {
			const reopened: {
				readonly editor: PickedEditor;
				readonly tab: WorkbenchReopenedTab;
			}[] = [];
			for (const tab of tabs) {
				// VS Code asks for each tab in turn, and reopens none once a pick is cancelled.
				const picked = await pickEditor(id, tab.input.resource, tab.machine, signal);
				if (picked === null) return CANCELLED;
				// The first shows in the end, as VS Code shows it.
				reopened.unshift({ editor: picked.editor, tab });
			}
			context.markCommitted();
			const { dispatch, store } = tabsOf(id);
			const { activeId, previewId } = store.state.getState().tabs;
			let result: ActionResult<void> = UNCHANGED;
			for (const { editor, tab } of reopened) {
				const { kind, resource } = tab.input;
				// VS Code reopens no more of them once its question about one is cancelled.
				if (!(await mayShow(id, resource, tab.machine, editor))) return CANCELLED;
				result = await openFile(
					{
						...shownIn(editor),
						before: tab.id,
						focus: true,
						// It shows its file where it read it.
						from: tab.id,
						// VS Code keeps the tab unless it was an active preview.
						preview: tab.id === activeId && tab.id === previewId,
						resource,
						workspaceId: id,
					},
					{ scope: actionScope, source: 'programmatic' },
				).completion;
				// A search editor is a tab of its own, whose file's other editors share one.
				if ((editor === 'search-editor') !== (kind === 'search-file')) {
					dispatch({ target: { ids: [tab.id], kind: 'tabs' }, type: 'close-requested' });
				}
			}
			return result;
		},
	);
	const { typedRuntime } = fileOverlay;
	React.useEffect(() => {
		if (workspaceId === null) return undefined;
		const { state } = tabsOf(workspaceId).store;
		const shown = {
			scope: actionScope,
			tabs: () => state.getState().tabs,
			typedRuntime,
			workspaceId,
		};
		const registrations = [
			...registerWorkbenchFileComparisonActions({ ...shown, comparisons }),
			registerWorkbenchReopenWithAction({
				...shown,
				reopen: (context, tabs, signal) => reopenWith(context, workspaceId, tabs, signal),
			}),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, comparisons, reopenWith, tabsOf, typedRuntime, workspaceId]);
	return React.useMemo<FileBarFileEditors>(() => {
		const invocation = { scope: actionScope, source: 'programmatic' } as const;
		// The Explorer's files compare where it reads them.
		const compared = (
			{ terminal, workspaceId: id }: Parameters<FileBarFileEditors['hasChosen']>[0],
			resource: FileResource,
		): WorkbenchComparedFile => ({
			machine: tabMachine(id, terminal),
			side: { kind: 'file', resource },
			terminal: terminal ?? undefined,
		});
		return {
			chooseToCompare: (place, resource) =>
				comparisons.choose(place.workspaceId, compared(place, resource)),
			compare: (place, left, right) =>
				comparisons.compare(
					place.workspaceId,
					compared(place, left),
					compared(place, right),
					invocation,
				),
			compareWithChosen: (place, resource) => {
				const file = compared(place, resource);
				const chosen = comparisons.chosen(place.workspaceId, file);
				return chosen === null
					? null
					: comparisons.compare(place.workspaceId, chosen, file, invocation);
			},
			hasChosen: (place, resource) =>
				comparisons.chosen(place.workspaceId, compared(place, resource)) !== null,
			openWith,
			...filePages,
		};
	}, [actionScope, comparisons, filePages, openWith, tabMachine]);
}
