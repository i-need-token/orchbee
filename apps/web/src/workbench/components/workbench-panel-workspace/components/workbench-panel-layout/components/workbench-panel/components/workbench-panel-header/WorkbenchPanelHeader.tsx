import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	DropdownMenu,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../../../../../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import { WorkbenchAgentStateGlyph } from '../../../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../../../types/workbench-other-machines';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import {
	getTerminalDisplayTitle,
	type PanelLeaf,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import styles from './WorkbenchPanelHeader.module.css';

interface WorkbenchPanelHeaderProps {
	/** The machine the main terminal runs on, where that differs from its Tab's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly panel: PanelLeaf;
	readonly view: WorkbenchPanelWorkspaceView;
}

export function WorkbenchPanelHeader({
	machine,
	panel,
	view,
}: WorkbenchPanelHeaderProps): React.ReactNode {
	// The header names the main terminal; the child terminal drawer names the child it shows.
	const agentStatus = view.presentationAgentStatuses.get(panel.primaryPresentation.presentationId);
	// As the TUI moves a Panel whichever terminal it shows, only a lone Panel has nowhere to go.
	const canDrag = view.panelCount > 1;
	// The header closes the whole Panel. The Close key closes the terminal the Panel shows, which is
	// the Panel only while it shows its main terminal, so only then does the header name that key.
	const closeShortcut =
		panel.activeChildPresentationId === null
			? view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal)
			: undefined;
	const headerRef = React.useRef<HTMLElement>(null);
	const splitTookFocus = React.useRef(false);
	const panelMenuEntries = buildWorkbenchPanelMenuEntries({
		close: { run: (source) => view.requestClose(panel.id, source), shortcut: closeShortcut },
		panelId: panel.id,
		rename: true,
		source: 'menu',
		split: (direction) => {
			splitTookFocus.current = view.splitPanel(panel.id, direction, 'menu') !== null;
		},
		view,
	});
	// The new panel's terminal takes focus after a split, and a dialog a row opened, such as Rename,
	// takes it as the menu closes. Base UI returns focus unconditionally for a callback, so returning
	// it to this header would undo either.
	const menuFinalFocus = (): boolean => {
		const tookFocus = splitTookFocus.current;
		splitTookFocus.current = false;
		const dialog =
			headerRef.current?.ownerDocument.querySelector('[role="dialog"], [role="alertdialog"]') ??
			null;
		return !tookFocus && dialog === null;
	};

	const header = (
		<header
			className={styles['root']}
			ref={headerRef}
			data-drag-enabled={canDrag || undefined}
			data-slot='workbench-panel-header'
			onPointerDown={
				canDrag
					? (event) => {
							if (event.button !== 0) return;
							const target = event.target;
							// A menu the header opens is portalled out of it, yet its presses still bubble
							// through the header in React; none of them moves the Panel.
							if (!(target instanceof Node) || !event.currentTarget.contains(target)) return;
							if (
								target instanceof Element &&
								target.closest(
									'button, a, input, select, textarea, [role="button"], [role="menuitem"]',
								) !== null
							) {
								return;
							}
							view.startPanelDrag(panel.id, event);
						}
					: undefined
			}
		>
			<div className={styles['left']} data-slot='workbench-panel-header-leading' />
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
				<div className={styles['title']} data-slot='workbench-panel-header-title'>
					{getTerminalDisplayTitle(panel.primaryPresentation)}
				</div>
				{machine === undefined ? null : (
					<WorkbenchMachineMarkText
						besideGlyph={agentStatus !== undefined}
						mark={machine}
						// The mark opens the Panel's Change machine list.
						menu={view.panelMachineMenu(panel.id)}
					/>
				)}
			</div>
			<div className={styles['actions']} data-slot='workbench-panel-header-actions'>
				<Tooltip>
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<Button
											aria-label={view.messages.more}
											className={styles['mutedAction']}
											size='icon-xs'
											variant='ghost'
										/>
									}
								/>
							}
						>
							<ProductIcon name='ellipsis' />
						</DropdownMenuTrigger>
						<WorkbenchActionDropdownMenuContent
							entries={panelMenuEntries}
							finalFocus={menuFinalFocus}
						/>
					</DropdownMenu>
					<TooltipContent side='bottom'>{view.messages.more}</TooltipContent>
				</Tooltip>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={view.messages.close}
								className={styles['mutedAction']}
								onClick={() => view.requestClose(panel.id, 'button')}
								size='icon-xs'
								variant='ghost'
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>
						{closeShortcut === undefined
							? view.messages.close
							: `${view.messages.close} (${closeShortcut})`}
					</TooltipContent>
				</Tooltip>
			</div>
		</header>
	);

	return (
		<ContextMenu>
			<ContextMenuTrigger render={<div className={styles['contextTrigger']} />}>
				{header}
			</ContextMenuTrigger>
			<WorkbenchActionContextMenuContent entries={panelMenuEntries} finalFocus={menuFinalFocus} />
		</ContextMenu>
	);
}
