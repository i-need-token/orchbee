import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { ViewSectionSash } from '../../../../../../../../../view-section';
import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchAgentStateGlyph } from '../../../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import {
	getTerminalDisplayTitle,
	type PanelLeaf,
	type TerminalPresentation,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './WorkbenchChildTerminalDrawer.module.css';

/** Where the drawer starts below the top of the Panel's terminal area. */
const DRAWER_START = '--ob-comp-workbench-child-terminal-drawer-block-start';

interface WorkbenchChildTerminalDrawerProps {
	readonly panel: PanelLeaf;
	/** Draws one child terminal, `displayed` while the drawer is open on it. */
	readonly renderTerminal: (child: TerminalPresentation, displayed: boolean) => React.ReactNode;
	readonly view: WorkbenchPanelWorkspaceView;
	/** The child terminals kept mounted, in the Panel's order. */
	readonly warmChildren: readonly TerminalPresentation[];
}

/**
 * A Panel's child terminal drawer. While the Panel shows a child terminal, the drawer lies over the
 * main terminal, which keeps its size beneath it, rising from the bottom bar to just below the
 * Panel's top so the main terminal's first rows still show; it slides up as it opens and down as it
 * collapses. Its header names the child, with its Agent's state glyph and the machine it runs on
 * where that differs from the main terminal's, and its × collapses the drawer, leaving the child
 * running; a right-click on the header opens the child's Sidebar row menu. A press on the main
 * terminal's rows above it collapses it too, and either gives the keyboard back to the main
 * terminal. Below the header each child the Panel keeps mounted takes the whole content area, only
 * the shown one visible, so the drawer changes child in place and every child's size is the content
 * area's. A shown child that closes takes the drawer away at once. Dragging its top edge moves it
 * up or down; on release every drawer in the window starts at that share of its terminal area.
 */
export function WorkbenchChildTerminalDrawer({
	panel,
	renderTerminal,
	view,
	warmChildren,
}: WorkbenchChildTerminalDrawerProps): React.ReactNode {
	const shown = panel.childPresentations.find(
		(child) => child.presentationId === panel.activeChildPresentationId,
	);
	// The drawer keeps showing the last child it showed while it slides down.
	const [lastShown, setLastShown] = React.useState(shown);
	if (shown !== undefined && shown !== lastShown) setLastShown(shown);
	const headed = shown ?? lastShown;
	const open = shown !== undefined;
	const closed =
		!open &&
		lastShown !== undefined &&
		!panel.childPresentations.some((child) => child.presentationId === lastShown.presentationId);
	const collapse = () => {
		view.showPrimaryTerminal(panel.id, 'button');
		view.requestTerminalFocus();
	};
	const start = view.childTerminalDrawerStart;
	const rootReference = React.useRef<HTMLDivElement>(null);
	const gapReference = React.useRef<HTMLDivElement>(null);
	const edgeReference = React.useRef<HTMLDivElement>(null);
	// Where the edge was as the drag began, and whether it has moved since: a press that stays in
	// place changes nothing.
	const drag = React.useRef<{ moved: boolean; origin: number } | null>(null);
	const startDrag = () => {
		drag.current = { moved: false, origin: edgeReference.current?.offsetTop ?? 0 };
	};
	// The drag moves this drawer alone, which its own styles keep within bounds, until its release.
	const moveDrag = (offset: number) => {
		if (drag.current === null) return;
		drag.current.moved = true;
		gapReference.current?.style.setProperty(DRAWER_START, `${drag.current.origin + offset}px`);
	};
	const endDrag = () => {
		const moved = drag.current?.moved === true;
		drag.current = null;
		const edge = edgeReference.current;
		const height = rootReference.current?.clientHeight ?? 0;
		if (moved && edge !== null && height > 0)
			view.resizeChildTerminalDrawer(edge.offsetTop / height);
		gapReference.current?.style.removeProperty(DRAWER_START);
	};
	const title = headed === undefined ? '' : getTerminalDisplayTitle(headed);
	const agentStatus =
		headed === undefined ? undefined : view.presentationAgentStatuses.get(headed.presentationId);
	const machine =
		headed === undefined ? undefined : view.machineMarks?.terminals[headed.presentationId];
	const menuEntries =
		headed === undefined || closed ? [] : view.terminalMenuEntries(panel.id, headed.presentationId);
	const header = (
		<>
			<div className={styles['start']} />
			<div className={styles['titleGroup']}>
				{agentStatus === undefined ? null : (
					<Tooltip>
						<TooltipTrigger
							render={
								<span aria-label={agentStatus.status} className={styles['agentGlyph']} role='img' />
							}
						>
							<WorkbenchAgentStateGlyph status={agentStatus} />
						</TooltipTrigger>
						<TooltipContent side='bottom'>{agentStatus.status}</TooltipContent>
					</Tooltip>
				)}
				<div className={styles['title']}>{title}</div>
				{machine === undefined ? null : (
					<WorkbenchMachineMarkText besideGlyph={agentStatus !== undefined} mark={machine} />
				)}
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
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>{view.messages.collapseChildTerminal}</TooltipContent>
				</Tooltip>
			</div>
		</>
	);

	return (
		<div
			className={styles['root']}
			data-closed={closed || undefined}
			data-open={open || undefined}
			data-slot='workbench-child-terminal-drawer'
			ref={rootReference}
			style={{
				'--ob-comp-workbench-child-terminal-drawer-block-start':
					start === null ? undefined : `${start * 100}%`,
			}}
		>
			{/* The main terminal's rows above the drawer: a press there collapses it, as its × does. */}
			<div aria-hidden='true' className={styles['gap']} onClick={collapse} ref={gapReference} />
			<div className={styles['edge']} ref={edgeReference}>
				<ViewSectionSash onDrag={moveDrag} onDragEnd={endDrag} onDragStart={startDrag} />
			</div>
			<div aria-label={title} className={styles['sheet']} role='group'>
				{menuEntries.length === 0 ? (
					<div className={styles['header']}>{header}</div>
				) : (
					<ContextMenu>
						<ContextMenuTrigger render={<div className={styles['header']} />}>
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
							{renderTerminal(child, child.presentationId === panel.activeChildPresentationId)}
						</div>
					))}
				</div>
			</div>
		</div>
	);
}
