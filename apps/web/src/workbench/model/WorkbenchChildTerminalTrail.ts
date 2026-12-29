import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import {
	collectPanelLeaves,
	panelTerminal,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from './WorkbenchProjectWorkspaceRuntime';

/**
 * The child terminals this window has shown in its Panels' drawers, the most recent first, which
 * Toggle child terminal opens a collapsed drawer on again. It lasts as long as the window; a child
 * that is gone leaves it, so the drawer opens on the one shown before it.
 */
export class WorkbenchChildTerminalTrail {
	private entries: readonly TerminalPresentationId[] = [];
	private readonly runtime: WorkbenchProjectWorkspaceRuntime;

	public constructor(runtime: WorkbenchProjectWorkspaceRuntime) {
		this.runtime = runtime;
	}

	/** Follows the runtime's navigation until the returned function stops it. */
	public readonly observe = (): (() => void) => {
		this.record();
		return this.runtime.subscribeNavigation(this.record);
	};

	public recent(): readonly TerminalPresentationId[] {
		return this.entries;
	}

	private readonly record = (): void => {
		const shown = this.shownChildren();
		this.entries = [
			...shown,
			...this.entries.filter(
				(entry) => !shown.includes(entry) && this.runtime.holdsPresentation(entry),
			),
		];
	};

	/** The child terminals the open drawers of the Tab in focus show. */
	private shownChildren(): readonly TerminalPresentationId[] {
		const context = this.runtime.getFocusedTerminalContext();
		if (context === null) return [];
		const tabId = context.tabModel.getSnapshot().activeTabId;
		const tab = context.panelWorkspaceStore
			.getSnapshot()
			.tabs.find((candidate) => candidate.tabId === tabId);
		if (tab === undefined) return [];
		return collectPanelLeaves(tab.root).flatMap(
			(panel) => panelTerminal(panel)?.activeChildPresentationId ?? [],
		);
	}
}
