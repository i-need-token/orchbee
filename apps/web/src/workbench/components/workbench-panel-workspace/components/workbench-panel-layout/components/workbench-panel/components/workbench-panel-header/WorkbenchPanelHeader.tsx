import { useOrchbeeIntl } from '@orchbee/i18n';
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
import type { WorkbenchActionMenuCommand } from '../../../../../../../../types/workbench-action-menu';
import type { WorkbenchMachineMark } from '../../../../../../../../types/workbench-other-machines';
import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import type { PanelContent } from '../../../../../../model/panel-layout-types';
import { panelContentTitle, type PanelLeaf } from '../../../../../../model/panel-workspace-state';
import type { PanelConversationHeading } from '../../../../../../model/PanelConversationHeading';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { useCompactViewSwitch } from '../../hooks/useCompactViewSwitch';
import { useHeaderMenuFocus } from '../../hooks/useHeaderMenuFocus';
import { useNarrowerThan } from '../../hooks/useNarrowerThan';
import { usePanelMenuView } from '../../hooks/usePanelMenuView';
import { useShownHeading } from '../../hooks/useShownHeading';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import { conversationMenuEntries } from '../../utils/conversationMenuEntries';
import { terminalConversationTitle } from '../../utils/terminalConversationTitle';
import { AgentViewSwitch } from '../agent-view-switch/AgentViewSwitch';
import { ConversationBusyIcon } from '../conversation-busy-icon/ConversationBusyIcon';
import { ConversationWays } from '../conversation-ways/ConversationWays';
import { PanelRestoreButton } from '../panel-restore-button/PanelRestoreButton';
import { PanelFileTitle } from './components/panel-file-title/PanelFileTitle';
import { usePanelTerminalFind } from './hooks/usePanelTerminalFind';
import styles from './WorkbenchPanelHeader.module.css';

/**
 * Below this width the header folds the ways to another conversation into its menu, as the
 * conversation's own header folded its actions below 24rem, so the title keeps room beside the
 * Conversation | Terminal switch.
 */
const NARROW_HEADER_PX = 384;
/**
 * Below this width what is before the header's actions holds no title beside even a shortened machine
 * name, so the machine's mark folds to its `@`.
 */
const TIGHT_TITLE_PX = 144;

const NO_ROWS: readonly WorkbenchActionMenuCommand[] = [];

interface WorkbenchPanelHeaderProps {
	/**
	 * The switch between the conversation of the Agent in the main terminal and the terminal, next
	 * to the Panel menu; absent where the Panel shows no such Agent.
	 */
	readonly agentView?: Omit<React.ComponentProps<typeof AgentViewSwitch>, 'compact'> | undefined;
	/** The rows of the shown file's More Actions, which start the Panel menu; null without any. */
	readonly fileMenuRows: React.ReactNode;
	/**
	 * What names the conversation the Panel shows and the ways from it, as its view tells them; absent
	 * while the Panel shows no conversation.
	 */
	readonly conversation?: PanelConversationHeading | undefined;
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
	 * conversation's draft, the Agent that starts from it, and one that exited while its conversation
	 * shows; null for any other terminal.
	 */
	readonly unreportedAgent: string | null;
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
		case 'usage':
			return <ProductIcon name='graph' />;
	}
}

export function WorkbenchPanelHeader({
	agentView,
	fileMenuRows,
	conversation,
	fileTitleActions,
	machine,
	panel,
	unreportedAgent,
	view,
}: WorkbenchPanelHeaderProps): React.ReactNode {
	// The header names the main terminal, or the file the Panel shows; the child terminal drawer names
	// the child it shows.
	const shown = panel.content;
	const intl = useOrchbeeIntl();
	const heading = useShownHeading(conversation);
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
	} else if (unreportedAgent !== null) {
		glyph = (
			<span className={styles['agentGlyph']}>
				<AgentProviderIcon agents={[unreportedAgent]} gradientPrefix={iconPrefix} />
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
	const titleRef = React.useRef<HTMLDivElement>(null);
	const foldsMachine = useNarrowerThan(titleRef, TIGHT_TITLE_PX, machine !== undefined);
	const menuFocus = useHeaderMenuFocus(headerRef, conversation);
	// The list of earlier conversations that a row of a menu asked for opens at the menu's button once
	// the menu has gone, whose last keys would otherwise close it.
	const menuButton = React.useRef<HTMLButtonElement>(null);
	const listAfterMenu = React.useRef(false);
	const menuView = usePanelMenuView(panel.id, view);
	// The rows of the shown file are read as a menu opens: what they offer changes without this header.
	const [fileRows, setFileRows] = React.useState(NO_ROWS);
	const menuOpens = (open: boolean): void => {
		if (!open) return;
		listAfterMenu.current = false;
		if (shown.kind === 'terminal') menuView.menuOpens();
		setFileRows((shown.kind === 'file' ? view.fileTitles?.rows(shown) : undefined) ?? NO_ROWS);
	};
	const menuClosed = (open: boolean): void => {
		if (open || !listAfterMenu.current) return;
		listAfterMenu.current = false;
		if (menuButton.current !== null) conversation?.current()?.earlier?.open(menuButton.current);
	};
	// Before its Agent's conversation has a title, the Panel keeps its own name, as a draft's. A
	// subagent's conversation shows the way back to the main one instead.
	const trail = heading?.trail ?? null;
	const conversationTitle =
		shown.kind === 'terminal'
			? terminalConversationTitle(shown.primaryPresentation, heading)
			: null;
	const title = conversationTitle ?? panelContentTitle(shown);
	// A conversation's title is in the person's own words, which may run either way.
	const titleDirection = conversationTitle === null ? undefined : 'auto';
	// The ways to another conversation fold into the menu where the header leaves them no room, and on
	// a touch screen, whose icons no tooltip names.
	const narrow = useNarrowerThan(headerRef, NARROW_HEADER_PX, heading !== null);
	const foldsWays = heading !== null && (heading.touch || narrow);
	const compactSwitch = useCompactViewSwitch(headerRef, agentView !== undefined);
	// Find looks in the terminal the Panel shows: the child its drawer is open on, else the main
	// terminal, unless a conversation stands in that one's place.
	let findPresentationId: string | null = null;
	if (shown.kind === 'terminal') {
		findPresentationId =
			shown.activeChildPresentationId ??
			(agentView?.shown === 'conversation' ? null : shown.primaryPresentation.presentationId);
	}
	const terminalFind = usePanelTerminalFind({
		onOpened: () => menuFocus.leavesKeys('kept'),
		presentationId: findPresentationId,
		view,
	});
	const panelMenuEntries = buildWorkbenchPanelMenuEntries({
		agentStartPresentationId: findPresentationId,
		close: { run: (source) => view.requestClose(panel.id, source), shortcut: closeShortcut },
		fileRows,
		find: terminalFind.entry,
		panelId: panel.id,
		rename: true,
		source: 'menu',
		split: (direction) => {
			menuFocus.leavesKeys(view.splitPanel(panel.id, direction, 'menu') === null ? null : 'kept');
		},
		view: menuView.view,
	});
	const menuEntries =
		heading === null
			? panelMenuEntries
			: [
					...conversationMenuEntries({
						foldedWays: foldsWays
							? {
									busyMark: <ConversationBusyIcon menuLeading />,
									openEarlier: () => {
										listAfterMenu.current = true;
									},
								}
							: null,
						heading,
						intl,
						leavesKeys: menuFocus.leavesKeys,
					}),
					...panelMenuEntries,
				];

	let machineMark: React.ReactNode = null;
	if (machine !== undefined && foldsMachine) {
		const name = `@${machine.name}`;
		machineMark = (
			<Tooltip>
				<TooltipTrigger
					render={<span aria-label={name} className={styles['foldedMachine']} role='img' />}
				>
					<WorkbenchMachineMarkText besideGlyph folds mark={machine} />
				</TooltipTrigger>
				<TooltipContent side='bottom'>{name}</TooltipContent>
			</Tooltip>
		);
	} else if (machine !== undefined) {
		machineMark = <WorkbenchMachineMarkText besideGlyph mark={machine} />;
	}

	const fileTitle = shown.kind === 'file' ? (view.fileTitles?.titleOf(shown) ?? null) : null;
	let titleText: React.ReactNode;
	if (trail !== null) {
		titleText = (
			<div className={styles['trail']} data-slot='workbench-panel-header-title'>
				{trail}
			</div>
		);
	} else if (fileTitle === null) {
		titleText = (
			<div
				className={styles['title']}
				data-slot='workbench-panel-header-title'
				dir={titleDirection}
			>
				{title}
			</div>
		);
	} else titleText = <PanelFileTitle folder={fileTitle.folder} name={fileTitle.name} />;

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
			<div ref={titleRef} className={styles['titleGroup']}>
				{glyph}
				{titleText}
				{machineMark}
			</div>
			<div className={styles['actions']} data-slot='workbench-panel-header-actions'>
				{foldsWays ? null : <ConversationWays heading={heading} />}
				{agentView === undefined ? null : (
					<AgentViewSwitch
						compact={compactSwitch}
						shown={agentView.shown}
						onShow={agentView.onShow}
					/>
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
						onOpenChange={(open) => {
							menuOpens(open);
							terminalFind.dropdownMenu.onOpenChange(open);
						}}
						onOpenChangeComplete={(open) => {
							terminalFind.dropdownMenu.onOpenChangeComplete(open);
							menuClosed(open);
						}}
					>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<Button
											ref={menuButton}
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
							entries={menuEntries}
							finalFocus={menuFocus.finalFocus}
							leading={fileMenuRows}
						/>
					</DropdownMenu>
					<TooltipContent side='bottom'>{view.messages.more}</TooltipContent>
				</Tooltip>
				{/* A lone Panel's would repeat its Tab's, which stands above it and closes the same. */}
				{view.panelCount < 2 ? null : (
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
				)}
			</div>
		</header>
	);

	return (
		<ContextMenu
			onOpenChange={(open) => {
				menuOpens(open);
				terminalFind.contextMenu.onOpenChange(open);
			}}
			onOpenChangeComplete={(open) => {
				terminalFind.contextMenu.onOpenChangeComplete(open);
				menuClosed(open);
			}}
		>
			<ContextMenuTrigger render={<div className={styles['contextTrigger']} />}>
				{header}
			</ContextMenuTrigger>
			<WorkbenchActionContextMenuContent entries={menuEntries} finalFocus={menuFocus.finalFocus} />
		</ContextMenu>
	);
}
