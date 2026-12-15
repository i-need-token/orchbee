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

import { runningPointerDrags } from '../../../../../../../../../pointer-drag';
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
	type PanelFileContent,
	type PanelLeaf,
} from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuEntry,
} from '../../../../../../../../types/workbench-action-menu';
import { usePanelRowWidth } from '../../hooks/usePanelRowWidth';
import { ContentMoveMenu } from '../content-move-menu/ContentMoveMenu';
import { layoutPanelContentTabs } from './utils/layoutPanelContentTabs';
import styles from './WorkbenchPanelContentTabs.module.css';

interface WorkbenchPanelContentTabsProps {
	/**
	 * Where a dragged content would join among the contents, which the tab boundary there marks;
	 * null while no drag would.
	 */
	readonly dropIndex: number | null;
	/** The content whose keyboard Move to menu opens below its tab, if any. */
	readonly moveMenuContentId: string | null;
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
	dropIndex,
	moveMenuContentId,
	panel,
	view,
}: WorkbenchPanelContentTabsProps): React.ReactNode {
	const rowReference = React.useRef<HTMLDivElement>(null);
	// The tab whose tooltip shows; only a tab that cuts its name short shows one, and none while a
	// drag runs, as VS Code's tabs hide theirs as a drag starts: a dragged tab keeps the pointer, so
	// nothing else would close its tooltip before the drop.
	const [tooltipShown, setTooltipShown] = React.useState<string | null>(null);
	const drags = runningPointerDrags(document);
	const dragRuns = React.useSyncExternalStore(drags.subscribe, drags.runs, drags.runs);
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
	// A drop before a shown tab marks its start; one after the last shown tab marks that tab's end.
	const lastShown = tabs[layout.shown.at(-1) ?? -1]?.id ?? null;
	const dropBefore =
		dropIndex === null || !layout.shown.includes(dropIndex) ? null : (tabs[dropIndex]?.id ?? null);
	const dropAfter = dropIndex === null || dropBefore !== null ? null : lastShown;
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
	/**
	 * A tab's right-click menu: Move to first, then a terminal's Sidebar row menu, or a file's Reveal in
	 * File Bar and its Close, which ends the menu as each Close does.
	 */
	const contentMenuEntries = (
		tab: ContentTab,
	): readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] => {
		const moveGroups = view.contentMoveGroups?.(panel.id, tab.id, 'context-menu');
		const head: readonly WorkbenchActionMenuEntry[] =
			moveGroups === undefined
				? []
				: [
						{
							groups: moveGroups,
							icon: 'arrow-swap',
							id: 'move-content',
							kind: 'submenu',
							label: view.messages.contentMove,
						},
					];
		const close: readonly WorkbenchActionMenuEntry[] = view.canCloseContent
			? [
					{
						destructive: true,
						icon: 'close',
						id: 'close-content',
						kind: 'command',
						label: view.messages.closeContent(tab.title),
						onSelect: () => view.closeContent(panel.id, tab.id),
					},
				]
			: [];
		const fileEntries = (
			content: PanelFileContent,
		): readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] => {
			const reveal = view.revealFileContent;
			if (reveal === undefined) return close;
			const revealEntry: WorkbenchActionMenuEntry = {
				icon: 'files',
				id: 'reveal-content-in-file-bar',
				kind: 'command',
				label: view.messages.revealContentInFileBar,
				onSelect: () => reveal(content),
			};
			return close.length === 0
				? [revealEntry]
				: [revealEntry, { id: 'reveal-content-separator', kind: 'separator' }, ...close];
		};
		const rest: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[] =
			tab.content.kind === 'terminal'
				? view.terminalMenuEntries(panel.id, tab.content.primaryPresentation.presentationId)
				: fileEntries(tab.content);
		return head.length === 0 || rest.length === 0
			? [...head, ...rest]
			: [...head, { id: 'move-content-separator', kind: 'separator' }, ...rest];
	};
	// The keyboard goes to the content shown after a click, as a bottom bar item's click does.
	const showAndFocus = (tab: ContentTab) => {
		view.showContent(panel.id, tab.id, 'button');
		view.requestTerminalFocus();
	};

	const item = (tab: ContentTab) => {
		const selected = tab.id === panel.shownContentId;
		const menuEntries = contentMenuEntries(tab);
		const button = (
			<button
				aria-label={describe(tab)}
				aria-pressed={selected}
				className={styles['tab']}
				data-content-tab={tab.id}
				data-selected={selected || undefined}
				type='button'
				onClick={() => showAndFocus(tab)}
				onPointerDown={(event) => view.contentDrags?.press(event, panel.id, tab.id, tab.title)}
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
		// A file with unsaved edits shows a dot where its close button stands, as VS Code's tab
		// does.
		const unsaved = tab.content.kind === 'file' && view.unsavedContents.has(tab.id);
		const unsavedDot = <ProductIcon name='unsaved' />;
		return (
			<span
				className={styles['cell']}
				data-closable={closable || unsaved || undefined}
				data-drop-after={dropAfter === tab.id || undefined}
				data-drop-before={dropBefore === tab.id || undefined}
				data-selected={selected || undefined}
				data-unsaved={unsaved || undefined}
				key={tab.id}
			>
				<Tooltip
					disabled={dragRuns}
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
				{tab.id === moveMenuContentId ? (
					<ContentMoveMenu at='tab' contentId={tab.id} panelId={panel.id} view={view} />
				) : null}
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
							{unsaved ? (
								<>
									<span className={styles['restGlyph']}>{unsavedDot}</span>
									<span className={styles['hoverGlyph']}>
										<ProductIcon name='close' />
									</span>
								</>
							) : (
								<ProductIcon name='close' />
							)}
						</TooltipTrigger>
						<TooltipContent side='bottom'>{closeLabel}</TooltipContent>
					</Tooltip>
				) : null}
				{!closable && unsaved ? (
					<span aria-hidden='true' className={styles['unsaved']}>
						{unsavedDot}
					</span>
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
