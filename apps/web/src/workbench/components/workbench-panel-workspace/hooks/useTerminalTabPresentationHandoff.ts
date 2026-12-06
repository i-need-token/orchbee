import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { WorkbenchTerminalPresentationReadiness } from '../../../types/workbench-terminal-surface';
import type { TabPanelWorkspace } from '../model/panel-workspace-state';
import { projectTerminalTabPresentationHandoffTarget } from '../model/projectTerminalTabPresentationHandoffTarget';
import { projectTerminalTabPresentationRevision } from '../model/projectTerminalTabPresentationRevision';
import { resolveTerminalTabPresentationDisplayedTab } from '../model/resolveTerminalTabPresentationDisplayedTab';
import {
	transitionTerminalTabPresentationHandoff,
	type TerminalTabPresentationHandoffState,
} from '../model/transitionTerminalTabPresentationHandoff';

interface UseTerminalTabPresentationHandoffOptions {
	readonly activeTab: TabPanelWorkspace | null;
	readonly presentationScopeId: string;
	readonly tabs: readonly TabPanelWorkspace[];
	readonly terminalSurfaceAvailable: boolean;
}

interface TerminalTabPresentationHandoffView {
	readonly displayedTab: TabPanelWorkspace | null;
	readonly state: TerminalTabPresentationHandoffState;
	reportPresentationReady(
		epoch: number,
		targetTabId: string,
		targetRevision: string,
		presentationId: TerminalPresentationId,
		readiness: WorkbenchTerminalPresentationReadiness,
	): void;
}

/** Coordinates one atomic visual and interaction handoff between terminal layout revisions. */
export function useTerminalTabPresentationHandoff({
	activeTab,
	presentationScopeId,
	tabs,
	terminalSurfaceAvailable,
}: UseTerminalTabPresentationHandoffOptions): TerminalTabPresentationHandoffView {
	const targetRevision = React.useMemo(
		() => projectTerminalTabPresentationRevision(presentationScopeId, activeTab),
		[activeTab, presentationScopeId],
	);
	const expectedPresentationIds = React.useMemo(
		() => projectTerminalTabPresentationHandoffTarget(activeTab, terminalSurfaceAvailable),
		[activeTab, terminalSurfaceAvailable],
	);
	const [presentation, setPresentation] = React.useState<{
		readonly displayedTab: TabPanelWorkspace | null;
		readonly state: TerminalTabPresentationHandoffState;
	}>(() => ({
		displayedTab: activeTab,
		state: transitionTerminalTabPresentationHandoff(null, {
			expectedPresentationIds,
			outgoingAvailable: false,
			targetRevision,
			targetTabId: activeTab?.tabId ?? null,
			type: 'target-observed',
		}),
	}));

	React.useLayoutEffect(() => {
		setPresentation((current) => {
			const currentDisplayedTab = resolveTerminalTabPresentationDisplayedTab({
				activeTab,
				currentDisplayedTab: current.displayedTab,
				presentationScopeId,
				state: current.state,
				tabs,
				targetRevision,
			});
			const state = transitionTerminalTabPresentationHandoff(current.state, {
				expectedPresentationIds,
				outgoingAvailable: currentDisplayedTab !== null,
				targetRevision,
				targetTabId: activeTab?.tabId ?? null,
				type: 'target-observed',
			});
			const displayedTab = resolveTerminalTabPresentationDisplayedTab({
				activeTab,
				currentDisplayedTab,
				presentationScopeId,
				state,
				tabs,
				targetRevision,
			});
			return state === current.state && displayedTab === current.displayedTab
				? current
				: { displayedTab, state };
		});
	}, [activeTab, expectedPresentationIds, presentationScopeId, tabs, targetRevision]);

	// Rendering takes the newest snapshot of the displayed revision as it finds it, so the Panels show
	// their terminals' latest names and states in the pass that brought them, not again one commit
	// later. The snapshot is kept for when its revision leaves `tabs`, while the outgoing Tab stays
	// on view until the target is ready. It is kept through an updater, which a readiness report
	// this render left for later still reaches.
	const latestDisplayedTab = resolveTerminalTabPresentationDisplayedTab({
		activeTab,
		currentDisplayedTab: presentation.displayedTab,
		presentationScopeId,
		state: presentation.state,
		tabs,
		targetRevision,
	});
	if (latestDisplayedTab !== presentation.displayedTab) {
		setPresentation((current) => {
			const displayedTab = resolveTerminalTabPresentationDisplayedTab({
				activeTab,
				currentDisplayedTab: current.displayedTab,
				presentationScopeId,
				state: current.state,
				tabs,
				targetRevision,
			});
			return displayedTab === current.displayedTab
				? current
				: { displayedTab, state: current.state };
		});
	}

	const reportPresentationReady = useMemoizedFn(
		(
			epoch: number,
			targetTabId: string,
			reportedTargetRevision: string,
			presentationId: TerminalPresentationId,
			readiness: WorkbenchTerminalPresentationReadiness,
		): void => {
			setPresentation((current) => {
				const state = transitionTerminalTabPresentationHandoff(current.state, {
					epoch,
					presentationId,
					readiness,
					targetRevision: reportedTargetRevision,
					targetTabId,
					type: 'presentation-ready',
				});
				const displayedTab = resolveTerminalTabPresentationDisplayedTab({
					activeTab,
					currentDisplayedTab: current.displayedTab,
					presentationScopeId,
					state,
					tabs,
					targetRevision,
				});
				return state === current.state && displayedTab === current.displayedTab
					? current
					: { displayedTab, state };
			});
		},
	);

	return { displayedTab: latestDisplayedTab, reportPresentationReady, state: presentation.state };
}
