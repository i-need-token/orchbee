import type { IntlShape } from '@orchbee/i18n';
import { WORKBENCH_MAXIMUM_LABEL_LENGTH } from '@orchbee/workbench-client-protocol';

import {
	fileContentTab,
	fileTabName,
	fileTabPath,
	splitFileTabPath,
	type FileOverlayPlace,
	type FileTab,
	type FileTabInput,
} from '../../file-overlay';
import { relativeFilePath } from '../../file-session';
import { listWorkspaceAreaContexts, type WorkbenchWorkspace } from '../../project-workspace';
import {
	collectPanelLeaves,
	type PanelLeaf,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchPanelFileTitle } from '../types/workbench-panel-file';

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

/** A file content with the Panel it stands in. */
export interface PlacedFileContent {
	readonly contentId: string;
	readonly place: PanelPlace;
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
	return listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) =>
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
): PlacedFileContent | null {
	for (const { panel, tabId: placeTabId, terminalContextId } of panels) {
		const { content } = panel;
		if (content.kind !== 'file' || fileContentTab(content, workspaceMachine)?.id !== tabId) {
			continue;
		}
		return {
			contentId: content.contentId,
			place: { panelId: panel.id, tabId: placeTabId, terminalContextId },
		};
	}
	return null;
}

/**
 * A Markdown file's preview that stands in the Tab of the Panel `place` already, whether it is locked
 * to its file or not; null where none does.
 */
export function findPreviewBeside(
	panels: readonly PlacedPanel[],
	workspaceMachine: string,
	{ input, machine }: Pick<FileTab, 'input' | 'machine'>,
	place: PanelPlace,
): PlacedFileContent | null {
	if (input.kind !== 'markdown-preview') return null;
	for (const { panel, tabId, terminalContextId } of panels) {
		const { content } = panel;
		if (tabId !== place.tabId || terminalContextId !== place.terminalContextId) continue;
		if (content.kind !== 'file') continue;
		const shown = fileContentTab(content, workspaceMachine);
		if (shown?.input.kind !== 'markdown-preview' || shown.machine !== machine) continue;
		if (shown.input.resource.key !== input.resource.key) continue;
		return {
			contentId: content.contentId,
			place: { panelId: panel.id, tabId, terminalContextId },
		};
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

/**
 * The title of a file content with the folder its file is in, as Copy Relative Path copies it: below
 * the root of the files at `place`, and whole for a file outside it. What the label says around the
 * file's name, as `Preview`, stays there. Null where the label says all there is, as for a file right
 * in the root, and for a view of no one file.
 */
export function fileContentTitle(
	{ label, path }: { readonly label: string; readonly path: string | null },
	{ root, rules }: FileOverlayPlace,
): WorkbenchPanelFileTitle | null {
	if (path === null || root === null) return null;
	const { name } = splitFileTabPath(path);
	const folder = relativeFilePath(path, root, rules).slice(0, -name.length);
	const at = label.lastIndexOf(name);
	return folder === '' || at < 0
		? null
		: { folder: `${label.slice(0, at)}${folder}`, name: label.slice(at) };
}
