import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { ViewSectionSash } from '../../../../../../../../../view-section';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { AgentStateGlyph } from '../../../../../../../../../agent-state-glyph';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import {
	getTerminalDisplayTitle,
	type PanelTerminalContent,
	type TerminalPresentation,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './WorkbenchChildTerminalDrawer.module.css';
import { useWorkbenchChildTerminalDrawerEdge } from './hooks/useWorkbenchChildTerminalDrawerEdge';

interface WorkbenchChildTerminalDrawerProps {
	readonly content: PanelTerminalContent;
	/** What the Panel shows in the main terminal's place, whose surface the rows above fade into. */
	readonly over: 'conversation' | 'terminal';
	readonly panelId: string;
	/** Draws one child terminal, `displayed` while the drawer is open on it. */
	readonly renderTerminal: (child: TerminalPresentation, displayed: boolean) => React.ReactNode;
	readonly view: WorkbenchPanelWorkspaceView;
	/** The child terminals kept mounted, in the Panel's order. */
	readonly warmChildren: readonly TerminalPresentation[];
}

/**
 * A Panel's child terminal drawer. While the Panel shows a child terminal, the drawer lies over the
 * main terminal, which keeps its size beneath it, rising from the bottom bar to just below the
 * Panel's top so the main terminal's first rows still show, fading toward it; it slides up as it
 * opens and down as it collapses. Its header reads as a Panel's: it leads with the child's Agent
 * state glyph, or the terminal icon without an Agent, and its name, then the machine it runs on
 * where that differs from the main terminal's, and ends in Collapse, which leaves the child running;
 * a right-click on the header opens the child's Sidebar row menu. A press on the main terminal's
 * rows above it collapses it too, and either gives the keyboard back to the main terminal. Below the
 * header each child the Panel keeps mounted takes the whole content area, only
 * the shown one visible, so the drawer changes child in place and every child's size is the content
 * area's. A shown child that closes takes the drawer away at once. Dragging its top edge moves it
 * up or down, as the Panel-divider keys' Up and Down do one step at a time; every drawer in the
 * window then starts at that share of its terminal area.
 */
export function WorkbenchChildTerminalDrawer({
	content,
	over,
	panelId,
	renderTerminal,
	view,
	warmChildren,
}: WorkbenchChildTerminalDrawerProps): React.ReactNode {
	const shown = content.childPresentations.find(
		(child) => child.presentationId === content.activeChildPresentationId,
	);
	// The drawer keeps showing the last child it showed while it slides down.
	const [lastShown, setLastShown] = React.useState(shown);
	if (shown !== undefined && shown !== lastShown) setLastShown(shown);
	const headed = shown ?? lastShown;
	const open = shown !== undefined;
	const closed =
		!open &&
		lastShown !== undefined &&
		!content.childPresentations.some((child) => child.presentationId === lastShown.presentationId);
	const collapse = () => {
		view.showPrimaryTerminal(panelId, 'button');
		view.requestTerminalFocus();
	};
	const focused = view.activeTab?.focusedPanelId === panelId;
	const start = view.childTerminalDrawerStart;
	const { edgeReference, endDrag, gapReference, moveDrag, rootReference, startDrag } =
		useWorkbenchChildTerminalDrawerEdge({
			open,
			panelId: panelId,
			parentScope: view.actionScope,
			resize: view.resizeChildTerminalDrawer,
			runtime: view.actionRuntime,
		});
	const title = headed === undefined ? '' : getTerminalDisplayTitle(headed);
	const agentStatus =
		headed === undefined ? undefined : view.presentationAgentStatuses.get(headed.presentationId);
	const machine =
		headed === undefined ? undefined : view.machineMarks?.terminals[headed.presentationId];
	const collapseShortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.toggleChildTerminal);
	const menuEntries =
		headed === undefined || closed ? [] : view.terminalMenuEntries(panelId, headed.presentationId);
	const header = (
		<>
			<div className={styles['titleGroup']}>
				{agentStatus === undefined ? (
					<span className={styles['kindIcon']}>
						<ProductIcon name='terminal' />
					</span>
				) : (
					<span aria-label={agentStatus.status} className={styles['agentGlyph']} role='img'>
						<AgentStateGlyph status={agentStatus} />
					</span>
				)}
				<div className={styles['title']}>{title}</div>
				{machine === undefined ? null : <WorkbenchMachineMarkText besideGlyph mark={machine} />}
			</div>
			<div className={styles['actions']}>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={view.messages.collapseChildTerminal}
								className={styles['mutedAction']}
								size='icon-xs'
								variant='ghost'
								onClick={collapse}
							/>
						}
					>
						<ProductIcon name='chevron-down' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>
						{view.messages.collapseChildTerminal}
						{collapseShortcut === undefined ? null : <Kbd>{collapseShortcut}</Kbd>}
					</TooltipContent>
				</Tooltip>
			</div>
		</>
	);

	return (
		<div
			className={styles['root']}
			data-closed={closed || undefined}
			data-open={open || undefined}
			data-over={over}
			data-slot='workbench-child-terminal-drawer'
			ref={rootReference}
			style={{
				'--ob-comp-workbench-child-terminal-drawer-block-start':
					start === null ? undefined : `${start * 100}%`,
			}}
		>
			<div className={styles['lift']}>
				{/* The main terminal's rows above the drawer: a press there collapses it, as Collapse does. */}
				<div aria-hidden='true' className={styles['gap']} onClick={collapse} ref={gapReference} />
				<div className={styles['edge']} ref={edgeReference}>
					<ViewSectionSash onDrag={moveDrag} onDragEnd={endDrag} onDragStart={startDrag} />
				</div>
				<div aria-label={title} className={styles['sheet']} role='group'>
					{menuEntries.length === 0 ? (
						<div className={styles['header']} data-focused={focused || undefined}>
							{header}
						</div>
					) : (
						<ContextMenu>
							<ContextMenuTrigger
								render={<div className={styles['header']} data-focused={focused || undefined} />}
							>
								{header}
							</ContextMenuTrigger>
							<WorkbenchActionContextMenuContent entries={menuEntries} />
						</ContextMenu>
					)}
					<div className={styles['content']}>
						{warmChildren.map((child) => (
							<div
								className={styles['slot']}
								data-visible={child.presentationId === headed?.presentationId || undefined}
								key={child.presentationId}
							>
								{renderTerminal(child, child.presentationId === content.activeChildPresentationId)}
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
