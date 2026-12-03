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
	getDisplayedTerminal,
	getTerminalDisplayTitle,
	type PanelLeaf,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import styles from './WorkbenchPanelHeader.module.css';

interface WorkbenchPanelHeaderProps {
	/** The machine the shown terminal runs on, where that differs from its Tab's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly panel: PanelLeaf;
	readonly view: WorkbenchPanelWorkspaceView;
}

export function WorkbenchPanelHeader({
	machine,
	panel,
	view,
}: WorkbenchPanelHeaderProps): React.ReactNode {
	const displayedTerminal = getDisplayedTerminal(panel);
	const agentStatus = view.presentationAgentStatuses.get(displayedTerminal.presentationId);
	const isChildTerminalActive = panel.activeChildPresentationId !== null;
	// As the TUI moves a Panel whichever terminal it shows, only a lone Panel has nowhere to go.
	const canDrag = view.panelCount > 1;
	const closeShortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal);
	const headerRef = React.useRef<HTMLElement>(null);
	const splitTookFocus = React.useRef(false);
	const panelMenuEntries = buildWorkbenchPanelMenuEntries({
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
					{isChildTerminalActive
						? view.messages.shownChildTitle(
								getTerminalDisplayTitle(panel.primaryPresentation),
								getTerminalDisplayTitle(displayedTerminal),
							)
						: getTerminalDisplayTitle(panel.primaryPresentation)}
				</div>
				{machine === undefined ? null : (
					<WorkbenchMachineMarkText
						besideGlyph={agentStatus !== undefined}
						mark={machine}
						// The main terminal's mark opens the Panel's Change machine list; a shown child
						// terminal's only names its machine, as in the TUI.
						menu={isChildTerminalActive ? undefined : view.panelMachineMenu(panel.id)}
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
								onClick={() => view.closeActiveTerminal(panel.id, 'button')}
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
