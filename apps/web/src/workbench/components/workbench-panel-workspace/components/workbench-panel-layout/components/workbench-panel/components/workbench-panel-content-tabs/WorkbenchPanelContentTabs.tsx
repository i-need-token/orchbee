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
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import { WorkbenchActionContextMenuContent } from '../../../../../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../../../../../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import { WorkbenchAgentStateGlyph } from '../../../../../../../workbench-agent-state-glyph/WorkbenchAgentStateGlyph';
import { WorkbenchMachineMarkText } from '../../../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { WorkbenchMachineMark } from '../../../../../../../../types/workbench-other-machines';
import { isTextCutShort } from '../../../../../../../../utils/isTextCutShort';
import {
	panelContentId,
	panelContentTitle,
	type PanelContent,
	type PanelLeaf,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import { usePanelRowWidth } from '../../hooks/usePanelRowWidth';
import { layoutPanelContentTabs } from './utils/layoutPanelContentTabs';
import styles from './WorkbenchPanelContentTabs.module.css';

interface WorkbenchPanelContentTabsProps {
	readonly panel: PanelLeaf;
	readonly view: WorkbenchPanelWorkspaceView;
}

interface ContentTab {
	readonly content: PanelContent;
	readonly id: string;
	/** The machine a terminal runs on, where that differs from its Tab's. */
	readonly machine: WorkbenchMachineMark | undefined;
	readonly title: string;
}

/** The content's name with its machine's mark, where it has one, as a text-only place writes it. */
function markedTitle(tab: ContentTab): string {
	return tab.machine === undefined ? tab.title : `${tab.title} @${tab.machine.name}`;
}

/**
 * A Panel's title bar while it holds several contents: one tab per content in the Panel's order. A
 * tab shows its terminal's state glyph, the terminal icon where it runs no Agent, or the file's icon,
 * then its name and the machine a terminal runs on where that differs from its Tab's; a tab that
 * cuts its name short shows both in its tooltip. The tab of the content this window shows is
 * selected. A click shows that content and gives it the keyboard. A right-click on a terminal's tab
 * opens the menu of the Sidebar row it stands for. Where the authority closes one content, a tab's
 * close button closes it, asking first when it runs something; the button shows on the shown tab and
 * under the pointer. The tabs share the row's width and never scroll: names shorten first, then the
 * trailing tabs leave the row for a button that lists all contents, as `layoutPanelContentTabs` lays
 * them out. The row has no +: new contents come from the Area's + menu, Search and the Panel menu.
 */
export function WorkbenchPanelContentTabs({
	panel,
	view,
}: WorkbenchPanelContentTabsProps): React.ReactNode {
	const rowReference = React.useRef<HTMLDivElement>(null);
	// The tab whose tooltip shows; only a tab that cuts its name short shows one.
	const [tooltipShown, setTooltipShown] = React.useState<string | null>(null);
	const rowWidth = usePanelRowWidth(rowReference);
	const tabs: readonly ContentTab[] = panel.contents.map((content) => ({
		content,
		id: panelContentId(content),
		machine:
			content.kind === 'terminal'
				? view.machineMarks?.shown[content.primaryPresentation.presentationId]
				: undefined,
		title: panelContentTitle(content),
	}));
	const shownPosition = Math.max(
		tabs.findIndex((tab) => tab.id === panel.shownContentId),
		0,
	);
	const layout = layoutPanelContentTabs(rowWidth, tabs.length, shownPosition);
	const agentStatus = (tab: ContentTab) =>
		tab.content.kind === 'terminal'
			? view.presentationAgentStatuses.get(tab.content.primaryPresentation.presentationId)
			: undefined;
	const glyph = (tab: ContentTab) => {
		if (tab.content.kind === 'file') {
			return <FileIcon name={tab.content.label} path={tab.content.path ?? tab.content.label} />;
		}
		const status = agentStatus(tab);
		return status === undefined ? (
			<ProductIcon name='terminal' />
		) : (
			<WorkbenchAgentStateGlyph status={status} />
		);
	};
	const describe = (tab: ContentTab) => {
		const status = agentStatus(tab);
		return status === undefined ? markedTitle(tab) : `${markedTitle(tab)}, ${status.status}`;
	};
	// The keyboard goes to the content shown after a click, as a bottom bar item's click does.
	const showAndFocus = (tab: ContentTab) => {
		view.showContent(panel.id, tab.id, 'button');
		view.requestTerminalFocus();
	};

	const item = (tab: ContentTab) => {
		const selected = tab.id === panel.shownContentId;
		const menuEntries =
			tab.content.kind === 'terminal'
				? view.terminalMenuEntries(panel.id, tab.content.primaryPresentation.presentationId)
				: [];
		const button = (
			<button
				aria-label={describe(tab)}
				aria-pressed={selected}
				className={styles['tab']}
				data-content-tab={tab.id}
				data-selected={selected || undefined}
				type='button'
				onClick={() => showAndFocus(tab)}
			/>
		);
		const tabContent = (
			<>
				<span className={styles['glyph']}>{glyph(tab)}</span>
				<span className={styles['label']}>
					<span className={styles['name']}>{tab.title}</span>
					{tab.machine === undefined ? null : (
						<WorkbenchMachineMarkText besideGlyph mark={tab.machine} />
					)}
				</span>
			</>
		);
		const trigger =
			menuEntries.length === 0 ? (
				<TooltipTrigger render={button}>{tabContent}</TooltipTrigger>
			) : (
				<ContextMenu>
					<ContextMenuTrigger render={<TooltipTrigger render={button} />}>
						{tabContent}
					</ContextMenuTrigger>
					<WorkbenchActionContextMenuContent entries={menuEntries} />
				</ContextMenu>
			);
		const closable = view.canCloseContent && (selected ? layout.shownClosable : layout.closable);
		const closeLabel = view.messages.closeContent(tab.title);
		return (
			<span
				className={styles['cell']}
				data-closable={closable || undefined}
				data-selected={selected || undefined}
				key={tab.id}
			>
				<Tooltip
					open={tooltipShown === tab.id}
					onOpenChange={(open) => {
						const shown =
							open &&
							isTextCutShort(
								rowReference.current?.querySelector(`[data-content-tab="${CSS.escape(tab.id)}"]`),
							);
						setTooltipShown((current) => {
							if (shown) return tab.id;
							return current === tab.id ? null : current;
						});
					}}
				>
					{trigger}
					<TooltipContent side='bottom'>{markedTitle(tab)}</TooltipContent>
				</Tooltip>
				{closable ? (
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
										view.closeContent(panel.id, tab.id);
									}}
								/>
							}
						>
							<ProductIcon name='close' />
						</TooltipTrigger>
						<TooltipContent side='bottom'>{closeLabel}</TooltipContent>
					</Tooltip>
				) : null}
			</span>
		);
	};

	const hiddenCount = layout.hidden.length;
	return (
		<div
			aria-label={view.messages.contentsLabel}
			className={styles['root']}
			data-slot='workbench-panel-content-tabs'
			ref={rowReference}
			role='toolbar'
			style={{ '--ob-comp-workbench-panel-content-tab-inline-size': `${layout.itemWidth}px` }}
		>
			{layout.shown.map((position) => {
				const tab = tabs[position];
				return tab === undefined ? null : item(tab);
			})}
			{hiddenCount === 0 ? null : (
				<Tooltip>
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<button
											aria-label={view.messages.contentsOverflowLabel(hiddenCount)}
											className={styles['overflow']}
											type='button'
										/>
									}
								/>
							}
						>
							{view.messages.contentsOverflow(hiddenCount)}
						</DropdownMenuTrigger>
						<WorkbenchActionDropdownMenuContent
							align='end'
							entries={tabs.map((tab) => ({
								icon: tab.content.kind === 'file' ? 'file' : 'terminal',
								id: tab.id,
								kind: 'command',
								label: markedTitle(tab),
								leadingMark: <span className={styles['menuGlyph']}>{glyph(tab)}</span>,
								onSelect: () => showAndFocus(tab),
							}))}
							finalFocus={false}
							side='bottom'
						/>
					</DropdownMenu>
					<TooltipContent side='bottom'>
						{view.messages.contentsOverflowLabel(hiddenCount)}
					</TooltipContent>
				</Tooltip>
			)}
		</div>
	);
}
