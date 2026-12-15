import type { IntlShape } from '@orchbee/i18n';
import { WORKBENCH_MAXIMUM_LABEL_LENGTH } from '@orchbee/workbench-client-protocol';

import {
	fileContentTab,
	fileTabName,
	fileTabPath,
	splitFileTabPath,
	type FileTabInput,
} from '../../file-overlay';
import type { WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';

/** A Panel with the Tab and the Area of Tabs it stands in. */
export interface PlacedPanel {
	readonly panel: PanelLeaf;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** A Panel by its Tab and Area of Tabs, as an open names where it puts a content. */
export interface PanelPlace {
	readonly panelId: string;
	readonly tabId: string;
	readonly terminalContextId: string;
}

/** A context for an authority call that nobody cancels. */
export const UNCANCELLED = {
	markCommitted: (): void => undefined,
	signal: new AbortController().signal,
};

/** Every Panel of a Workspace, in each of its Areas of Tabs. */
export function workspacePanels(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspace: WorkbenchWorkspace,
): PlacedPanel[] {
	const contexts = [workspace.terminalContextId, ...(workspace.floatingTerminalContextIds ?? [])];
	return contexts.flatMap((terminalContextId) =>
		(
			runtime.getTerminalContext(terminalContextId)?.panelWorkspaceStore.getSnapshot().tabs ?? []
		).flatMap(({ root, tabId }) =>
			collectPanelLeaves(root).map((panel) => ({ panel, tabId, terminalContextId })),
		),
	);
}

/** The file content of the Workspace that shows the tab `tabId`, with its Panel; null where none does. */
export function findFileContent(
	panels: readonly PlacedPanel[],
	workspaceMachine: string,
	tabId: string,
): { readonly contentId: string; readonly place: PanelPlace } | null {
	for (const { panel, tabId: placeTabId, terminalContextId } of panels) {
		for (const content of panel.contents) {
			if (content.kind !== 'file' || fileContentTab(content, workspaceMachine)?.id !== tabId) {
				continue;
			}
			return {
				contentId: content.contentId,
				place: { panelId: panel.id, tabId: placeTabId, terminalContextId },
			};
		}
	}
	return null;
}

/**
 * The one file a content of `input` shows, which a window that cannot read its editor names and
 * copies: a file's, its Markdown preview's, or a change's between two versions of that file; null
 * where it shows none or several.
 */
export function fileContentPath(input: FileTabInput): string | null {
	if (input.kind === 'file' || input.kind === 'markdown-preview') return input.resource.path;
	if (input.kind !== 'change' || input.right.kind === 'untitled') return null;
	const { left, right } = input;
	return left === null || (left.kind !== 'untitled' && left.resource.key === right.resource.key)
		? right.resource.path
		: null;
}

/** The name a file content of `input` carries, as its tab names it, within the bound of a label. */
export function fileContentLabel(input: FileTabInput, intl: IntlShape): string {
	const fileName = splitFileTabPath(fileTabPath(input)).name;
	return [...fileTabName({ input }, fileName, intl)]
		.slice(0, WORKBENCH_MAXIMUM_LABEL_LENGTH)
		.join('');
}
