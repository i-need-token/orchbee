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
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../../../../../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import { WorkbenchAgentStateGlyph } from '../../../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchChildTerminalButton } from '../../../../../../../workbench-child-terminal-button/WorkbenchChildTerminalButton';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../../../types/workbench-other-machines';
import {
	getTerminalDisplayTitle,
	type PanelTerminalContent,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { isTextCutShort } from '../../../../../../../../utils/isTextCutShort';
import { usePanelBottomBarWidth } from './hooks/usePanelBottomBarWidth';
import { layoutPanelBottomBar, type PanelBottomBarAddControl } from './utils/layoutPanelBottomBar';
import styles from './WorkbenchPanelBottomBar.module.css';

interface WorkbenchPanelBottomBarProps {
	readonly content: PanelTerminalContent;
	readonly panelId: string;
	readonly view: WorkbenchPanelWorkspaceView;
}

interface BottomBarTerminal {
	/** The machine it runs on, where that differs from its main terminal's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly presentationId: TerminalPresentationId;
	readonly title: string;
}

/** The terminal's name with its machine's mark, where it has one, as a text-only place writes it. */
function markedTitle(terminal: BottomBarTerminal): string {
	return terminal.machine === undefined
		? terminal.title
		: `${terminal.title} @${terminal.machine.name}`;
}

/**
 * A Panel's bottom bar while it holds a child terminal: each child terminal's item in canonical
 * order, then +. The main terminal has no item: it is what the Panel shows while its drawer is
 * collapsed. An item shows its terminal's state glyph, or the terminal icon where it runs no Agent,
 * its name, and the machine it runs on where that differs from its main terminal's; an item too
 * narrow for its name, or one that cuts it short, shows both in its tooltip. The item of the child
 * the drawer shows is selected, and none is while the drawer is collapsed. A click opens the drawer
 * on that child, or swaps the open drawer to it, and a click on the selected item collapses the
 * drawer; the keyboard follows to the terminal shown. A right-click opens the menu of the Sidebar
 * row the item stands for, or Close alone for a child terminal without an Agent. Where the Server
 * closes one child terminal, an item's close button closes it, asking first when it runs something;
 * as in a Tab strip, every item wide enough shows it, and the selected item keeps it longest. The
 * items share the bar's width and never scroll, as `layoutPanelBottomBar` lays them out. + starts a
 * child terminal with the default launch profile and ⌄ after it offers the New Tab menu's choices.
 */
export function WorkbenchPanelBottomBar({
	content,
	panelId,
	view,
}: WorkbenchPanelBottomBarProps): React.ReactNode {
	const rootReference = React.useRef<HTMLDivElement>(null);
	// The item whose tooltip shows; only an item that hides or cuts its name short shows one.
	const [tooltipShown, setTooltipShown] = React.useState<TerminalPresentationId | null>(null);
	// The bar's content width: what its items, +N and + share.
	const barWidth = usePanelBottomBarWidth(rootReference);
	const marks = view.machineMarks?.terminals;
	const terminals: readonly BottomBarTerminal[] = content.childPresentations.map((child) => ({
		machine: marks?.[child.presentationId],
		presentationId: child.presentationId,
		title: getTerminalDisplayTitle(child),
	}));
	const shownId = content.activeChildPresentationId;
	const shownIndex = terminals.findIndex((terminal) => terminal.presentationId === shownId);
	const shownPosition = shownIndex === -1 ? null : shownIndex;
	const creation = view.childTerminalCreation(panelId);
	let addControl: PanelBottomBarAddControl = 'none';
	if (creation !== undefined) addControl = creation.catalog === undefined ? 'button' : 'split';
	const layout = layoutPanelBottomBar(barWidth, terminals.length, shownPosition, addControl);
	const { closable, named, shownClosable } = layout;
	const show = (terminal: BottomBarTerminal) => {
		if (terminal.presentationId === shownId) view.showPrimaryTerminal(panelId, 'button');
		else view.activateChildTerminal(panelId, terminal.presentationId, 'button');
	};
	// The keyboard goes to the terminal the Panel shows after a click: the child the drawer opened
	// on, or the main terminal once it collapsed.
	const showAndFocus = (terminal: BottomBarTerminal) => {
		show(terminal);
		view.requestTerminalFocus();
	};
	const glyph = (terminal: BottomBarTerminal) => {
		const status = view.presentationAgentStatuses.get(terminal.presentationId);
		return status === undefined ? (
			<ProductIcon name='terminal' />
		) : (
			<WorkbenchAgentStateGlyph status={status} />
		);
	};
	const describe = (terminal: BottomBarTerminal) => {
		const status = view.presentationAgentStatuses.get(terminal.presentationId);
		return status === undefined
			? markedTitle(terminal)
			: `${markedTitle(terminal)}, ${status.status}`;
	};
	const hidden = layout.hidden.flatMap((position) => terminals[position] ?? []);

	const item = (terminal: BottomBarTerminal) => {
		const selected = terminal.presentationId === shownId;
		const menuEntries = view.terminalMenuEntries(panelId, terminal.presentationId);
		const button = (
			<button
				aria-label={describe(terminal)}
				aria-pressed={selected}
				className={styles['item']}
				data-child-terminal={terminal.presentationId}
				data-selected={selected || undefined}
				type='button'
				onClick={() => showAndFocus(terminal)}
			/>
		);
		const itemContent = (
			<>
				<span className={styles['glyph']}>{glyph(terminal)}</span>
				{named ? (
					<span className={styles['label']}>
						<span className={styles['name']}>{terminal.title}</span>
						{terminal.machine === undefined ? null : (
							<WorkbenchMachineMarkText besideGlyph mark={terminal.machine} />
						)}
					</span>
				) : null}
			</>
		);
		const trigger =
			menuEntries.length === 0 ? (
				<TooltipTrigger render={button}>{itemContent}</TooltipTrigger>
			) : (
				<ContextMenu>
					<ContextMenuTrigger render={<TooltipTrigger render={button} />}>
						{itemContent}
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent entries={menuEntries} />
				</ContextMenu>
			);
		const itemTooltip = (
			<Tooltip
				open={tooltipShown === terminal.presentationId}
				onOpenChange={(open) => {
					const shown =
						open &&
						(!named ||
							isTextCutShort(
								rootReference.current?.querySelector(
									`[data-child-terminal="${CSS.escape(terminal.presentationId)}"]`,
								),
							));
					setTooltipShown((current) => {
						if (shown) return terminal.presentationId;
						return current === terminal.presentationId ? null : current;
					});
				}}
			>
				{trigger}
				<TooltipContent side='top'>{markedTitle(terminal)}</TooltipContent>
			</Tooltip>
		);
		if (!(selected ? shownClosable : closable) || !view.canCloseChildTerminal)
			return <React.Fragment key={terminal.presentationId}>{itemTooltip}</React.Fragment>;
		const closeLabel = view.messages.closeChildTerminal(terminal.title);
		return (
			<span
				className={styles['cell']}
				data-selected={selected || undefined}
				key={terminal.presentationId}
			>
				{itemTooltip}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={closeLabel}
								className={styles['close']}
								size='icon-xs'
								variant='ghost'
								onClick={(event) => {
									event.stopPropagation();
									view.closeChildTerminal(panelId, terminal.presentationId);
								}}
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='top'>{closeLabel}</TooltipContent>
				</Tooltip>
			</span>
		);
	};

	return (
		<div
			aria-label={view.messages.childPresentationsLabel}
			className={styles['root']}
			data-slot='workbench-panel-bottom-bar'
			ref={rootReference}
			role='toolbar'
			style={{ '--ob-comp-workbench-panel-bottom-bar-item-inline-size': `${layout.itemWidth}px` }}
		>
			<div className={styles['items']}>
				{layout.shown.map((position) => {
					const terminal = terminals[position];
					return terminal === undefined ? null : item(terminal);
				})}
				{hidden.length === 0 ? null : (
					<Tooltip>
						<DropdownMenu>
							<DropdownMenuTrigger
								render={
									<TooltipTrigger
										render={
											<button
												aria-label={view.messages.overflowLabel(hidden.length)}
												className={styles['item']}
												data-overflow=''
												type='button'
											/>
										}
									/>
								}
							>
								<span className={styles['overflow']}>{view.messages.overflow(hidden.length)}</span>
							</DropdownMenuTrigger>
							<WorkbenchActionDropdownMenuContent
								align='start'
								entries={hidden.map((terminal) => ({
									icon: 'terminal',
									id: terminal.presentationId,
									kind: 'command',
									label: markedTitle(terminal),
									leadingMark: <span className={styles['menuGlyph']}>{glyph(terminal)}</span>,
									onSelect: () => showAndFocus(terminal),
								}))}
								finalFocus={false}
								side='bottom'
							/>
						</DropdownMenu>
						<TooltipContent side='top'>{view.messages.overflowLabel(hidden.length)}</TooltipContent>
					</Tooltip>
				)}
			</div>
			{creation === undefined ? null : <WorkbenchChildTerminalButton creation={creation} />}
		</div>
	);
}
