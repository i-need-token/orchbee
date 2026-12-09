import { describe, expect, it } from 'vitest';

import {
	NO_WORKBENCH_AGENT_ROW_FOLDS,
	reconcileWorkbenchAgentRowFolds,
	toggleWorkbenchMainAgentRowFold,
	toggleWorkbenchWorkspaceAgentFold,
	type WorkbenchAgentRowFolds,
} from '../workbench-agent-overview-views';

/** A layout of Workspaces, each listing the Panels whose main Agent rows it shows. */
function layout(
	workspaces: Readonly<Record<string, readonly string[]>>,
	otherPanels: Readonly<Record<string, string>> = {},
) {
	const panelWorkspaces = new Map<string, string>(Object.entries(otherPanels));
	for (const [workspaceId, panels] of Object.entries(workspaces)) {
		for (const panelId of panels) panelWorkspaces.set(panelId, workspaceId);
	}
	return {
		panelIds: new Set(panelWorkspaces.keys()),
		workspaceIds: new Set([...Object.keys(workspaces), ...panelWorkspaces.values()]),
	};
}

function reconcile(
	folds: WorkbenchAgentRowFolds,
	next: ReturnType<typeof layout>,
): WorkbenchAgentRowFolds {
	return reconcileWorkbenchAgentRowFolds(folds, next.panelIds, next.workspaceIds);
}

describe('Agent row folds', () => {
	it('keeps a main Agent row unfolded through a Panel move and a folded Workspace', () => {
		const twoRows = layout({ a: ['p1', 'p2'], b: ['p3', 'p4'] });
		let folds = reconcile(NO_WORKBENCH_AGENT_ROW_FOLDS, twoRows);
		expect(folds.unfoldedPanelIds.size).toBe(0);
		folds = toggleWorkbenchMainAgentRowFold(folds, 'p1');
		folds = toggleWorkbenchWorkspaceAgentFold(folds, 'a');
		folds = reconcile(folds, layout({ a: ['p2'], b: ['p1', 'p3', 'p4'] }));
		expect(folds.unfoldedPanelIds).toEqual(new Set(['p1']));
		expect(folds.foldedWorkspaceIds).toEqual(new Set(['a']));
	});

	it('forgets the folds of a Panel and a Workspace that no longer exist', () => {
		let folds = reconcile(NO_WORKBENCH_AGENT_ROW_FOLDS, layout({ a: ['p1', 'p2'], b: ['p3'] }));
		folds = toggleWorkbenchMainAgentRowFold(folds, 'p1');
		folds = toggleWorkbenchWorkspaceAgentFold(folds, 'b');
		folds = reconcile(folds, layout({ a: ['p2', 'p5'] }));
		expect(folds.unfoldedPanelIds.size).toBe(0);
		expect(folds.foldedWorkspaceIds.size).toBe(0);
	});

	it('shows the Agent rows of a Workspace from its first one on, and keeps the fold the person chose as rows come and go', () => {
		let folds = reconcile(NO_WORKBENCH_AGENT_ROW_FOLDS, layout({ a: ['p1'] }));
		expect(folds.foldedWorkspaceIds.has('a')).toBe(false);
		folds = toggleWorkbenchWorkspaceAgentFold(folds, 'a');
		folds = reconcile(folds, layout({ a: ['p1', 'p2'] }));
		folds = reconcile(folds, layout({ a: ['p2'] }, { p1: 'a' }));
		expect(folds.foldedWorkspaceIds).toEqual(new Set(['a']));
		folds = toggleWorkbenchWorkspaceAgentFold(folds, 'a');
		expect(folds.foldedWorkspaceIds.size).toBe(0);
	});

	it('returns the same folds once they match the layout, so rendering settles', () => {
		const next = layout({ a: ['p1', 'p2'], b: ['p3'] });
		const folds = reconcile(
			toggleWorkbenchMainAgentRowFold(NO_WORKBENCH_AGENT_ROW_FOLDS, 'p1'),
			next,
		);
		expect(reconcile(folds, next)).toBe(folds);
	});
});
