import type { ActionExecutionContext, ActionResult, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarFileEditors } from '../../file-bar';
import type { FileOverlayStore, FileTabContents } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { pickFileEditor } from './pickFileEditor';
import { registerWorkbenchFileComparisonActions } from './registerWorkbenchFileComparisonActions';
import {
	registerWorkbenchReopenWithAction,
	type WorkbenchReopenedTab,
} from './registerWorkbenchReopenWithAction';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import { WorkbenchFileComparisons } from './WorkbenchFileComparisons';

interface UseWorkbenchFileEditorsOptions {
	readonly actionScope: ActionScope;
	/** The content behind a Workspace's tabs, once anything asked for it. */
	readonly contentsOf: (workspaceId: string, store: FileOverlayStore) => FileTabContents | null;
	readonly fileOverlay: Pick<
		WorkbenchFileOverlayView,
		'openFile' | 'typedRuntime' | 'workspaceTabs'
	>;
	/** Where Open With and Reopen Editor With list the editors. */
	readonly quickInput: WorkbenchQuickInputSessions;
	readonly workspaceId: string | null;
}

type OpenWith = Parameters<FileBarFileEditors['openWith']>;

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };
const UNCHANGED: ActionResult<void> = { kind: 'unchanged' };

/** How an open names the editor that shows its file. */
function shownIn(editor: NonNullable<Awaited<ReturnType<typeof pickFileEditor>>>['editor']) {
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
	quickInput,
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
	const pickEditor = useMemoizedFn((id: string, resource: FileResource, signal: AbortSignal) => {
		const { store } = tabsOf(id);
		// VS Code's active editor of a file is the first of its group that shows the file itself.
		const shown = store.state
			.getState()
			.tabs.tabs.find(
				({ input }) =>
					(input.kind === 'file' || input.kind === 'search-file') &&
					input.resource.key === resource.key,
			);
		return pickFileEditor({
			activeEditor: shown === undefined ? null : (contentsOf(id, store)?.editorOf(shown) ?? null),
			intl,
			path: resource.path,
			quickInput,
			signal,
		});
	});
	const openWith = useMemoizedFn(async (...[context, id, resource]: OpenWith) => {
		const picked = await pickEditor(id, resource, context.signal);
		if (picked === null) return CANCELLED;
		context.markCommitted();
		const { editor, inBackground } = picked;
		return openFile(
			{
				...shownIn(editor),
				focus: !inBackground,
				preview: true,
				resource,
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
				readonly editor: NonNullable<Awaited<ReturnType<typeof pickEditor>>>['editor'];
				readonly tab: WorkbenchReopenedTab;
			}[] = [];
			for (const tab of tabs) {
				// VS Code asks for each tab in turn, and reopens none once a pick is cancelled.
				const picked = await pickEditor(id, tab.input.resource, signal);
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
				result = await openFile(
					{
						...shownIn(editor),
						before: tab.id,
						focus: true,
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
		return {
			chooseToCompare: (id, resource) =>
				comparisons.choose(id, { side: { kind: 'file', resource } }),
			compare: (id, left, right) =>
				comparisons.compare(
					id,
					{ side: { kind: 'file', resource: left } },
					{ side: { kind: 'file', resource: right } },
					invocation,
				),
			compareWithChosen: (id, resource) => {
				const chosen = comparisons.chosen(id);
				return chosen === null
					? null
					: comparisons.compare(id, chosen, { side: { kind: 'file', resource } }, invocation);
			},
			hasChosen: (id) => comparisons.chosen(id) !== null,
			openWith,
		};
	}, [actionScope, comparisons, openWith]);
}
