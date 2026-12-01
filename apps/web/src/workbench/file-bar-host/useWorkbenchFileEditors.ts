import type { ActionResult, ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import type { FileBarFileEditors } from '../../file-bar';
import type { FileOverlayStore, FileTabContents } from '../../file-overlay';
import type { WorkbenchQuickInputSessions } from '../components/workbench-search-surface/model/WorkbenchQuickInputSessions';
import { pickFileEditor } from './pickFileEditor';
import { registerWorkbenchFileComparisonActions } from './registerWorkbenchFileComparisonActions';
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
	/** Where Open With lists the editors. */
	readonly quickInput: WorkbenchQuickInputSessions;
	readonly workspaceId: string | null;
}

type OpenWith = Parameters<FileBarFileEditors['openWith']>;

const CANCELLED: ActionResult<void> = { kind: 'cancelled' };

/**
 * The window's comparisons of two files, which the Explorer and the shown overlay's tabs open, and
 * Open With, which the Explorer opens a file in an editor of the person's choice with.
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
	const { typedRuntime } = fileOverlay;
	React.useEffect(() => {
		if (workspaceId === null) return undefined;
		const { state } = tabsOf(workspaceId).store;
		const registrations = registerWorkbenchFileComparisonActions({
			comparisons,
			scope: actionScope,
			tabOf: (id) => {
				const { activeId, tabs } = state.getState().tabs;
				return tabs.find((tab) => tab.id === (id ?? activeId));
			},
			typedRuntime,
			workspaceId,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, comparisons, tabsOf, typedRuntime, workspaceId]);
	const openWith = useMemoizedFn(async (...[context, id, resource]: OpenWith) => {
		const { store } = tabsOf(id);
		const contents = contentsOf(id, store);
		// VS Code's active editor of a file is the first of its group that shows the file itself.
		const shown = store.state
			.getState()
			.tabs.tabs.find(
				({ input }) =>
					(input.kind === 'file' || input.kind === 'search-file') &&
					input.resource.key === resource.key,
			);
		const picked = await pickFileEditor({
			activeEditor: shown === undefined ? null : (contents?.editorOf(shown) ?? null),
			intl,
			path: resource.path,
			quickInput,
			signal: context.signal,
		});
		if (picked === null) return CANCELLED;
		context.markCommitted();
		const { editor, inBackground } = picked;
		return openFile(
			{
				...(editor === 'markdown-preview' ? { asMarkdownPreview: { fragment: null } } : { editor }),
				focus: !inBackground,
				preview: true,
				resource,
				workspaceId: id,
			},
			{ scope: actionScope, source: 'programmatic' },
		).completion;
	});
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
