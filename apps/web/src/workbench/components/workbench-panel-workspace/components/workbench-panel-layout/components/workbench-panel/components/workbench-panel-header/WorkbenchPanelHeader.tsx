import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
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
import type { WorkbenchActionMenuCommand } from '../../../../../../../../types/workbench-action-menu';
import type { PanelContent } from '../../../../../../model/panel-layout-types';
import { isTextCutShort } from '../../../../../../../../utils/isTextCutShort';
import { subscribeToNothing } from '../../../../../../../../utils/subscribeToNothing';
import { panelContentTitle, type PanelLeaf } from '../../../../../../model/panel-workspace-state';
import type { PanelConversationHeading } from '../../../../../../model/PanelConversationHeading';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { buildWorkbenchPanelMenuEntries } from '../../utils/buildWorkbenchPanelMenuEntries';
import { PanelRestoreButton } from '../panel-restore-button/PanelRestoreButton';
import { AgentViewSwitch } from './components/agent-view-switch/AgentViewSwitch';
import { ConversationBusyIcon } from '../conversation-busy-icon/ConversationBusyIcon';
import { ConversationWayButton } from './components/conversation-way-button/ConversationWayButton';
import { useNarrowerThan } from './hooks/useNarrowerThan';
import { usePanelTerminalFind } from './hooks/usePanelTerminalFind';
import { conversationMenuEntries } from './utils/conversationMenuEntries';
import { panelFileTitle } from './utils/panelFileTitle';
import styles from './WorkbenchPanelHeader.module.css';

/**
 * Below this width the header folds the ways to another conversation into its menu, as the
 * conversation's own header folded its actions below 24rem, so the title keeps room beside the
 * Conversation | Terminal switch.
 */
const NARROW_HEADER_PX = 384;
/**
 * Below this width the words of the Conversation | Terminal switch would leave the title a few
 * characters, or none, so the switch shows their icons.
 */
const COMPACT_SWITCH_PX = 320;
/**
 * Below this width what is before the header's actions holds no title beside even a shortened machine
 * name, so the machine's mark folds to its `@`.
 */
const TIGHT_TITLE_PX = 144;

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
	}
}

/** What a Panel without a conversation reads where one's heading would be. */
function noHeading(): null {
	return null;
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
	const heading = React.useSyncExternalStore(
		conversation?.subscribe ?? subscribeToNothing,
		conversation?.current ?? noHeading,
		conversation?.current ?? noHeading,
	);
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
	const fileTitleRef = React.useRef<HTMLDivElement>(null);
	const [filePathShown, setFilePathShown] = React.useState(false);
	const foldsMachine = useNarrowerThan(titleRef, TIGHT_TITLE_PX, machine !== undefined);
	// Where a chosen row of the menu leaves the keys once it closes: in the conversation, or `kept` by
	// what it opened, a split's new terminal, the terminal's find or the list of earlier conversations;
	// null for where they were.
	const keysAfterMenu = React.useRef<'conversation' | 'kept' | null>(null);
	// The list of earlier conversations that a row of a menu asked for opens at the menu's button once
	// the menu has gone, whose last keys would otherwise close it.
	const menuButton = React.useRef<HTMLButtonElement>(null);
	const listAfterMenu = React.useRef(false);
	// What a menu offers of the file is read as the menu opens, since the views of files change without
	// this header.
	const [fileRows, setFileRows] = React.useState<readonly WorkbenchActionMenuCommand[]>([]);
	const menuOpens = (open: boolean): void => {
		if (!open) return;
		listAfterMenu.current = false;
		setFileRows(shown.kind === 'file' ? (view.fileTitles?.pathRows(shown) ?? []) : []);
	};
	const menuClosed = (open: boolean): void => {
		if (open || !listAfterMenu.current) return;
		listAfterMenu.current = false;
		if (menuButton.current !== null) conversation?.current()?.earlier?.open(menuButton.current);
	};
	// Unless the person named the Panel, the title of the conversation its Agent holds names it in both
	// modes, as it names its Tab; while the conversation shows, the one the Session sent last of it, or
	// that this window reads from it, stands in where the Session sends none, and stays in this window.
	// Before any, the Panel keeps its own name, as a draft's. A subagent's conversation shows the way
	// back to the main one instead.
	const trail = heading?.trail ?? null;
	const terminal = shown.kind === 'terminal' ? shown.primaryPresentation : null;
	const conversationTitle =
		terminal === null || terminal.customTitle !== undefined
			? null
			: (terminal.conversationTitle ?? terminal.shownConversation?.title ?? heading?.title ?? null);
	const title = conversationTitle ?? panelContentTitle(shown);
	// A conversation's title is in the person's own words, which may run either way.
	const titleDirection = conversationTitle === null ? undefined : 'auto';
	// The ways to another conversation fold into the menu where the header leaves them no room, and on
	// a touch screen, whose icons no tooltip names.
	const narrow = useNarrowerThan(headerRef, NARROW_HEADER_PX, heading !== null);
	const foldsWays = heading !== null && (heading.touch || narrow);
	const compactSwitch = useNarrowerThan(headerRef, COMPACT_SWITCH_PX, agentView !== undefined);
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
			keysAfterMenu.current = 'kept';
		},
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
			keysAfterMenu.current = view.splitPanel(panel.id, direction, 'menu') === null ? null : 'kept';
		},
		view,
	});
	const menuEntries =
		heading === null
			? panelMenuEntries
			: [
					...conversationMenuEntries({
						busyMark: <ConversationBusyIcon menuLeading />,
						foldsWays,
						heading,
						intl,
						leavesKeys: (where) => {
							keysAfterMenu.current = where;
						},
						openEarlier: () => {
							listAfterMenu.current = true;
						},
					}),
					...panelMenuEntries,
				];
	let ways: React.ReactNode = null;
	if (heading !== null && !foldsWays && (heading.fresh !== null || heading.earlier !== null)) {
		const { earlier, fresh } = heading;
		ways = (
			<div className={styles['ways']}>
				{fresh === null ? null : (
					<ConversationWayButton
						icon='add'
						label={intl.formatMessage(agentConversationNavigationMessages.newConversation)}
						way={fresh}
						onPress={() => fresh.take()}
					/>
				)}
				{earlier === null ? null : (
					<ConversationWayButton
						icon='history'
						label={intl.formatMessage(agentConversationNavigationMessages.earlierConversation)}
						openAt={earlier.openAt}
						way={earlier}
						onPress={earlier.toggle}
					/>
				)}
			</div>
		);
	}
	// The new panel's terminal takes focus after a split, the terminal's or the conversation's find
	// after Find, and a dialog a row opened, such as Rename, takes it as the menu closes. Base UI
	// returns focus unconditionally for a callback, so returning it to this header would undo any of
	// them. A row that leads into the conversation leaves the keys there, as the page around the open
	// menu takes none.
	const menuFinalFocus = (): boolean | HTMLElement => {
		const after = keysAfterMenu.current;
		keysAfterMenu.current = null;
		const dialog =
			headerRef.current?.ownerDocument.querySelector('[role="dialog"], [role="alertdialog"]') ??
			null;
		if (dialog !== null || after === 'kept') return false;
		if (after === 'conversation') return conversation?.current()?.keysHolder() ?? false;
		return true;
	};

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

	let titleMark: React.ReactNode;
	if (trail !== null) {
		titleMark = (
			<div className={styles['trail']} data-slot='workbench-panel-header-title'>
				{trail}
			</div>
		);
	} else if (shown.kind === 'file' && shown.path !== null) {
		const placed = panelFileTitle(shown, view.fileTitles?.folder ?? null);
		titleMark = (
			<Tooltip
				open={filePathShown}
				onOpenChange={(open) => setFilePathShown(open && isTextCutShort(fileTitleRef.current))}
			>
				<TooltipTrigger
					render={
						<div
							className={styles['fileTitle']}
							data-slot='workbench-panel-header-title'
							ref={fileTitleRef}
						/>
					}
				>
					{placed === null ? null : <span className={styles['fileFolder']}>{placed.folder}</span>}
					<span className={styles['fileName']}>{placed?.name ?? title}</span>
				</TooltipTrigger>
				<TooltipContent side='bottom'>{shown.path}</TooltipContent>
			</Tooltip>
		);
	} else {
		titleMark = (
			<div
				className={styles['title']}
				data-slot='workbench-panel-header-title'
				dir={titleDirection}
			>
				{title}
			</div>
		);
	}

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
				{titleMark}
				{machineMark}
			</div>
			<div className={styles['actions']} data-slot='workbench-panel-header-actions'>
				{ways}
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
			<WorkbenchActionContextMenuContent entries={menuEntries} finalFocus={menuFinalFocus} />
		</ContextMenu>
	);
}
