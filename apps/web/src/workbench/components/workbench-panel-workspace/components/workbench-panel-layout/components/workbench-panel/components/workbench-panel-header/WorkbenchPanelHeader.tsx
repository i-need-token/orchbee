import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	DropdownMenu,
	DropdownMenuTrigger,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../../../../../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import { AgentProviderIcon } from '../../../../../../../../../agent-provider-icon';
import { AgentStateGlyph } from '../../../../../../../../../agent-state-glyph';
import { WorkbenchFileContentIcon } from '../../../../../../../workbench-file-content-icon/WorkbenchFileContentIcon';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../../../types/workbench-other-machines';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import type { PanelContent } from '../../../../../../model/panel-layout-types';
import { panelContentTitle, type PanelLeaf } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import { PanelRestoreButton } from '../panel-restore-button/PanelRestoreButton';
import { AgentViewSwitch } from './components/agent-view-switch/AgentViewSwitch';
import { usePanelTerminalFind } from './hooks/usePanelTerminalFind';
import styles from './WorkbenchPanelHeader.module.css';

interface WorkbenchPanelHeaderProps {
	/**
	 * The switch between the conversation of the Agent in the main terminal and the terminal, next
	 * to the Panel menu; absent where the Panel shows no such Agent.
	 */
	readonly agentView?: React.ComponentProps<typeof AgentViewSwitch> | undefined;
	/** The rows of the shown file's More Actions, which start the Panel menu; null without any. */
	readonly fileMenuRows: React.ReactNode;
	/**
	 * Takes the place, before the Panel menu, where the file views draw the shown file's own title
	 * actions, as the overlay's row shows them; absent while the Panel shows a terminal.
	 */
	readonly fileTitleActions?: ((element: HTMLDivElement | null) => void) | undefined;
	/** The machine the main terminal runs on, where that differs from its Tab's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly panel: PanelLeaf;
	/**
	 * The Agent the main terminal is for while the Session reports none there, as for a new
	 * conversation's draft and the Agent that starts from it; null for any other terminal.
	 */
	readonly startingAgent: string | null;
	readonly view: WorkbenchPanelWorkspaceView;
}

/** The icon of what a Panel holds, as its Tab draws it. */
function contentKindIcon(content: PanelContent): React.ReactNode {
	switch (content.kind) {
		case 'terminal':
			return <ProductIcon name='terminal' />;
		case 'file':
			return <WorkbenchFileContentIcon content={content} />;
		case 'web':
			return <ProductIcon name='globe' />;
		case 'processes':
			return <ProductIcon name='plug' />;
	}
}

export function WorkbenchPanelHeader({
	agentView,
	fileMenuRows,
	fileTitleActions,
	machine,
	panel,
	startingAgent,
	view,
}: WorkbenchPanelHeaderProps): React.ReactNode {
	// The header names the main terminal, or the file the Panel shows; the child terminal drawer names
	// the child it shows.
	const shown = panel.content;
	const agentStatus =
		shown.kind === 'terminal'
			? view.presentationAgentStatuses.get(shown.primaryPresentation.presentationId)
			: undefined;
	const iconPrefix = React.useId().replaceAll(':', '');
	// The title leads with the main terminal's Agent: its state once the Session reports it, and
	// before that the Agent it starts, as its Tab shows it; anything else leads with its kind's icon,
	// as its Tab does while it shows it.
	let glyph: React.ReactNode;
	if (agentStatus !== undefined) {
		glyph = (
			<span aria-label={agentStatus.status} className={styles['agentGlyph']} role='img'>
				<AgentStateGlyph status={agentStatus} />
			</span>
		);
	} else if (startingAgent !== null) {
		glyph = (
			<span className={styles['agentGlyph']}>
				<AgentProviderIcon agents={[startingAgent]} gradientPrefix={iconPrefix} />
			</span>
		);
	} else {
		glyph = <span className={styles['kindIcon']}>{contentKindIcon(shown)}</span>;
	}
	// As the TUI moves a Panel whichever terminal it shows, only a lone Panel has nowhere to go
	// unless contents move between Areas of Tabs: there it drags into another Area's Panels or Tab
	// row, or out into a floating window, as a floating window's only Panel drags into the layout.
	const canDrag = view.panelCount > 1 || view.contentDrags !== undefined;
	// The header closes the whole Panel. The Close key closes what the Panel shows, which is the
	// Panel only while it shows its main terminal, its file or its page, so only then does the header
	// name that key.
	const closeShortcut =
		shown.kind !== 'terminal' || shown.activeChildPresentationId === null
			? view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.closeActiveTerminal)
			: undefined;
	const headerRef = React.useRef<HTMLElement>(null);
	// Whether a row handed the keys on: a split to its new Panel's terminal, Find to the find it opened.
	const rowTookFocus = React.useRef(false);
	// Find looks in the terminal the Panel shows: the child its drawer is open on, else the main
	// terminal, unless a conversation stands in that one's place.
	let findPresentationId: string | null = null;
	if (shown.kind === 'terminal') {
		findPresentationId =
			shown.activeChildPresentationId ??
			(agentView?.shown === 'conversation' ? null : shown.primaryPresentation.presentationId);
	}
	const terminalFind = usePanelTerminalFind({
		onOpened: () => {
			rowTookFocus.current = true;
		},
		presentationId: findPresentationId,
		view,
	});
	const panelMenuEntries = buildWorkbenchPanelMenuEntries({
		agentStartPresentationId: findPresentationId,
		close: { run: (source) => view.requestClose(panel.id, source), shortcut: closeShortcut },
		find: terminalFind.entry,
		panelId: panel.id,
		rename: true,
		source: 'menu',
		split: (direction) => {
			rowTookFocus.current = view.splitPanel(panel.id, direction, 'menu') !== null;
		},
		view,
	});
	// The new panel's terminal takes focus after a split, the terminal's find after Find, and a dialog
	// a row opened, such as Rename, takes it as the menu closes. Base UI returns focus unconditionally
	// for a callback, so returning it to this header would undo any of them.
	const menuFinalFocus = (): boolean => {
		const tookFocus = rowTookFocus.current;
		rowTookFocus.current = false;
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
			data-focused={view.activeTab?.focusedPanelId === panel.id || undefined}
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
							view.startPanelDrag(panel.id, event, glyph);
						}
					: undefined
			}
		>
			<div className={styles['titleGroup']}>
				{glyph}
				<div className={styles['title']} data-slot='workbench-panel-header-title'>
					{panelContentTitle(shown)}
				</div>
				{machine === undefined ? null : <WorkbenchMachineMarkText besideGlyph mark={machine} />}
			</div>
			<div className={styles['actions']} data-slot='workbench-panel-header-actions'>
				{agentView === undefined ? null : (
					<AgentViewSwitch shown={agentView.shown} onShow={agentView.onShow} />
				)}
				{fileTitleActions === undefined ? null : (
					<div
						className={styles['fileActions']}
						data-slot='workbench-panel-header-content-actions'
						ref={fileTitleActions}
					/>
				)}
				<PanelRestoreButton panelId={panel.id} tooltipSide='bottom' view={view} />
				<Tooltip>
					<DropdownMenu
						onOpenChange={terminalFind.dropdownMenu.onOpenChange}
						onOpenChangeComplete={terminalFind.dropdownMenu.onOpenChangeComplete}
					>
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
							leading={fileMenuRows}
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
						{view.messages.close}
						{closeShortcut === undefined ? null : <Kbd>{closeShortcut}</Kbd>}
					</TooltipContent>
				</Tooltip>
			</div>
		</header>
	);

	return (
		<ContextMenu
			onOpenChange={terminalFind.contextMenu.onOpenChange}
			onOpenChangeComplete={terminalFind.contextMenu.onOpenChangeComplete}
		>
			<ContextMenuTrigger render={<div className={styles['contextTrigger']} />}>
				{header}
			</ContextMenuTrigger>
			<WorkbenchActionContextMenuContent entries={panelMenuEntries} finalFocus={menuFinalFocus} />
		</ContextMenu>
	);
}
