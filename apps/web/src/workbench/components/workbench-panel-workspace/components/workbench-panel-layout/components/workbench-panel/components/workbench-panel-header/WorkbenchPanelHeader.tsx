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
	panelShownContent,
	type PanelLeaf,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import styles from './WorkbenchPanelHeader.module.css';

interface WorkbenchPanelHeaderProps {
	/**
	 * The tabs of a Panel that holds several contents, which take the title's place; the Panel menu
	 * stays at the end, and closing the whole Panel is one of its rows.
	 */
	readonly contentTabs?: React.ReactNode;
	/**
	 * Takes the place, before the Panel menu, where the file views draw the shown file's own title
	 * actions, as the overlay's row shows them; absent while the Panel shows a terminal.
	 */
	readonly fileTitleActions?: ((element: HTMLDivElement | null) => void) | undefined;
	/** The machine the main terminal runs on, where that differs from its Tab's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly panel: PanelLeaf;
	readonly view: WorkbenchPanelWorkspaceView;
}

export function WorkbenchPanelHeader({
	contentTabs,
	fileTitleActions,
	machine,
	panel,
	view,
}: WorkbenchPanelHeaderProps): React.ReactNode {
	// The header names the main terminal, or the file the Panel shows; the child terminal drawer names
	// the child it shows.
	const shown = panelShownContent(panel);
	const agentStatus =
		shown.kind === 'terminal'
			? view.presentationAgentStatuses.get(shown.primaryPresentation.presentationId)
			: undefined;
	// As the TUI moves a Panel whichever terminal it shows, only a lone Panel has nowhere to go
	// unless contents move between Areas of Tabs: there it drags into another Area's Panels or Tab
	// row, or out into a floating window, as a floating window's only Panel drags into the layout.
	const canDrag = view.panelCount > 1 || view.contentDrags !== undefined;
	// The header closes the whole Panel. The Close key closes the content the Panel shows, which is
	// the Panel only while it shows its only content's main terminal or file, so only then does the
	// header name that key.
	const closeShortcut =
		panel.contents.length === 1 &&
		(shown.kind === 'file' || shown.activeChildPresentationId === null)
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
			data-contents={contentTabs === undefined ? undefined : ''}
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
			{contentTabs ?? (
				<>
					<div className={styles['left']} data-slot='workbench-panel-header-leading' />
					<div className={styles['titleGroup']}>
						{agentStatus === undefined ? null : (
							<span aria-label={agentStatus.status} className={styles['agentGlyph']} role='img'>
								<WorkbenchAgentStateGlyph status={agentStatus} />
							</span>
						)}
						<div className={styles['title']} data-slot='workbench-panel-header-title'>
							{shown.kind === 'terminal'
								? getTerminalDisplayTitle(shown.primaryPresentation)
								: shown.label}
						</div>
						{machine === undefined ? null : (
							<WorkbenchMachineMarkText besideGlyph={agentStatus !== undefined} mark={machine} />
						)}
					</div>
				</>
			)}
			<div className={styles['actions']} data-slot='workbench-panel-header-actions'>
				{fileTitleActions === undefined ? null : (
					<div
						className={styles['fileActions']}
						data-slot='workbench-panel-header-content-actions'
						ref={fileTitleActions}
					/>
				)}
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
				{contentTabs === undefined ? (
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
				) : null}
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
