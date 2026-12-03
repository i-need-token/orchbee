import * as React from 'react';

import { getDisplayedTerminal, type PanelLeaf } from '../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../types/panel-workspace-view';
import type { TerminalTabPresentationLayer } from '../../../../types/terminal-tab-presentation-layer';
import type { WorkbenchTerminalSurface } from '../../../../../../types/workbench-terminal-surface';
import type { WorkbenchTerminalFocusRequest } from '../../../../../../model/resolveWorkbenchFocusTarget';
import { WorkbenchPanelBottomBar } from './components/workbench-panel-bottom-bar/WorkbenchPanelBottomBar';
import { WorkbenchPanelDropPlaceholder } from './components/workbench-panel-drop-placeholder/WorkbenchPanelDropPlaceholder';
import { WorkbenchPanelFocusScrim } from './components/workbench-panel-focus-scrim/WorkbenchPanelFocusScrim';
import { WorkbenchPanelHeader } from './components/workbench-panel-header/WorkbenchPanelHeader';
import { WorkbenchPanelVisualSelectionTarget } from './components/workbench-panel-visual-selection-target/WorkbenchPanelVisualSelectionTarget';
import { WorkbenchTerminalViewport } from './components/workbench-terminal-viewport/WorkbenchTerminalViewport';
import styles from './WorkbenchPanel.module.css';

interface WorkbenchPanelProps {
	readonly layer: TerminalTabPresentationLayer;
	readonly layoutSettled: boolean;
	readonly panel: PanelLeaf;
	readonly terminalAutoFocusAllowed: boolean;
	readonly terminalFocusRequest: WorkbenchTerminalFocusRequest | null;
	readonly terminalSurface?: WorkbenchTerminalSurface | undefined;
	readonly view: WorkbenchPanelWorkspaceView;
}

export function WorkbenchPanel({
	layer,
	layoutSettled,
	panel,
	terminalAutoFocusAllowed,
	terminalFocusRequest,
	terminalSurface,
	view,
}: WorkbenchPanelProps): React.ReactNode {
	const displayedTerminal = getDisplayedTerminal(panel);
	const machine = view.machineMarks?.shown[displayedTerminal.presentationId];
	// A lone Panel needs no header: its bottom bar names a shown child terminal and leads back. Only
	// a terminal on another machine than its Tab's gets one, to name that machine.
	const showHeader = view.panelCount > 1 || machine !== undefined;
	const isDropPlaceholder = view.panelDrag.draggingPanelId === panel.id;
	const isInactive =
		view.panelCount > 1 && view.activeTab !== null && view.activeTab.focusedPanelId !== panel.id;
	const visualSelectionTarget = view.panelVisualSelection?.targets.find(
		(target) => target.panelId === panel.id,
	);

	if (isDropPlaceholder) {
		return (
			<section
				className={styles['root']}
				data-drop-placeholder='true'
				data-panel-id={panel.id}
				data-slot='workbench-panel'
			>
				<WorkbenchPanelDropPlaceholder />
			</section>
		);
	}

	return (
		<section
			className={styles['root']}
			data-focused={view.activeTab?.focusedPanelId === panel.id || undefined}
			data-inactive={isInactive || undefined}
			data-panel-id={panel.id}
			data-slot='workbench-panel'
			onFocusCapture={() => view.focusPanel(panel.id, 'programmatic')}
			onPointerDown={(event) => {
				if (event.button === 0) view.focusPanel(panel.id, 'pointer');
			}}
		>
			{showHeader && <WorkbenchPanelHeader machine={machine} panel={panel} view={view} />}
			<WorkbenchTerminalViewport
				layer={layer}
				layoutSettled={layoutSettled}
				panelId={panel.id}
				terminal={displayedTerminal}
				terminalRole={panel.activeChildPresentationId === null ? 'primary' : 'child'}
				terminalAutoFocusAllowed={terminalAutoFocusAllowed}
				terminalFocusRequest={terminalFocusRequest}
				terminalSurface={terminalSurface}
				view={view}
			/>
			{panel.childPresentations.length > 0 && <WorkbenchPanelBottomBar panel={panel} view={view} />}
			{isInactive && <WorkbenchPanelFocusScrim />}
			{view.panelVisualSelection !== null && visualSelectionTarget !== undefined && (
				<WorkbenchPanelVisualSelectionTarget
					label={visualSelectionTarget.label}
					messages={view.messages}
					mode={view.panelVisualSelection.mode}
					panelId={panel.id}
					prefix={view.panelVisualSelection.prefix}
				/>
			)}
		</section>
	);
}
