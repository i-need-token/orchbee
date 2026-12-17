import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { useMemo, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

import { FILE_DRAG } from '../../../../../../../../file-drag';
import { fileTabName } from '../../../../../../../fileTabName';
import {
	fileTabFile,
	fileTabIcon,
	fileTabPath,
	fileTabTooltip,
	isReadonlyFileTab,
	selectedFileTabs,
	splitFileTabPath,
	type FileTab as FileTabRecord,
} from '../../../../../../../model';
import { fileTabsDrag } from '../../../../../../fileTabsDrag';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostHandContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostStore,
	useFileOverlayHostWorkspaceId,
} from '../../../../contexts/file-overlay-host-store';
import { useFileOverlayPlace } from '../../hooks/useFileOverlayPlace';
import { useFileOverlayRowWheel } from '../../hooks/useFileOverlayRowWheel';
import { fileTabDescriptions } from '../../utils/fileTabDescriptions';
import { fileTabDomId } from '../../utils/fileTabDomId';
import { FileTab } from './components/file-tab/FileTab';
import { FileTabMenu } from './components/file-tab-menu/FileTabMenu';
import { useFileTabDrag } from './hooks/useFileTabDrag';
import { useFileTabFocusHandoff } from './hooks/useFileTabFocusHandoff';
import { useFileTabFocusRequest } from './hooks/useFileTabFocusRequest';
import { useFileTabMenu } from './hooks/useFileTabMenu';
import { useFileTabReveal } from './hooks/useFileTabReveal';
import { useFileTabRowHiddenEnds } from './hooks/useFileTabRowHiddenEnds';
import { useFileTabRowUnsavedLists } from './hooks/useFileTabRowUnsavedLists';
import { useGiveActiveFileTabKeys } from './hooks/useGiveActiveFileTabKeys';
import styles from './FileTabRow.module.css';

interface FileTabRowProps {
	/** How far along the tabs a line shows where dragged files would open; null while none would. */
	readonly dropEdge: number | null;
	/**
	 * Whether the row's active tab is what shows below; false where a Tab beside the row shows instead,
	 * so that no tab of the row stands out.
	 */
	readonly front?: boolean | undefined;
	/** The prefix of the tabs' element ids, by which the content panel names the active tab. */
	readonly idPrefix: string;
	/** The content panel's element id, which the active tab controls. */
	readonly panelId: string;
	/** False while picture-in-picture hides the row. */
	readonly shown: boolean;
}

/** The tab a key moves the focus to from the tab at `index`; VS Code's tabs do not wrap. */
function tabIndexForKey(key: string, index: number, count: number): number | null {
	switch (key) {
		case 'ArrowLeft':
		case 'ArrowUp':
			return Math.max(index - 1, 0);
		case 'ArrowRight':
		case 'ArrowDown':
			return Math.min(index + 1, count - 1);
		case 'Home':
			return 0;
		case 'End':
			return count - 1;
		default:
			return null;
	}
}

/**
 * The overlay's file tabs, one row as VS Code's single editor group shows them: sticky tabs first,
 * each tab as wide as its label, the row scrolling sideways when they do not fit. Its scrollbar is
 * hidden, so the row stays the height of the Tab bar; the wheel, a sideways swipe and the keys still
 * scroll it, it fades out toward an end that tabs lie hidden past, and the active tab always scrolls
 * into view. The keys move along the row and show each tab they reach, and Enter or Space gives the
 * keys to the content of the focused one. Each tab has VS Code's tab menu, and a drag along the row
 * moves a tab, or every selected one, while the others slide out of its way; one onto a terminal
 * types its file's path there. Files dragged over the row show a line between the two tabs they would
 * open between. The row's free end has VS Code's tab bar menu, and a double-click there opens a new
 * text file.
 */
export function FileTabRow({
	dropEdge,
	front = true,
	idPrefix,
	panelId,
	shown,
}: FileTabRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const tabs = useFileOverlayHostStore((state) => state.tabs);
	const commands = useFileOverlayHostCommands();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	const platform = useFileOverlayHostPlatform();
	const rowReference = useRef<HTMLDivElement>(null);
	const listReference = useRef<HTMLDivElement>(null);
	// The tabs' ids in the row's order, which changes only as a tab opens, closes or moves.
	const order = JSON.stringify(tabs.tabs.map((tab) => tab.id));
	useFileOverlayRowWheel(rowReference);
	useFileTabReveal(rowReference, listReference, tabs.activeId, order);
	useFileTabRowHiddenEnds(rowReference, listReference);
	const workspaceId = useFileOverlayHostWorkspaceId();
	const place = useFileOverlayPlace();
	const descriptions = useMemo(() => fileTabDescriptions(tabs.tabs, place), [place, tabs.tabs]);
	const unsavedLists = useFileTabRowUnsavedLists(tabs);
	const giveKeys = useGiveActiveFileTabKeys(rowReference, tabs.activeId);
	/** The tabs that a drag of one holds, itself included, left to right. */
	const heldWith = (tabId: string): readonly FileTabRecord[] => {
		const held = new Set(selectedFileTabs(tabs, tabId));
		return tabs.tabs.filter((tab) => held.has(tab));
	};
	useFileTabDrag({
		carry: (tabId) => {
			const held = heldWith(tabId);
			const files = place === null ? null : fileTabsDrag(held, place.rules, workspaceId);
			const pressed = held.find(({ id }) => id === tabId);
			const [first] = files?.paths ?? [];
			if (files === null || pressed === undefined || first === undefined) return null;
			const { name } = splitFileTabPath(fileTabPath(pressed.input));
			return FILE_DRAG.carry(
				files,
				held.length === 1
					? splitFileTabPath(first).name
					: `${fileTabName(pressed, name, intl)} + ${intl.formatNumber(held.length - 1)}`,
			);
		},
		giveKeys,
		heldWith: (tabId) => heldWith(tabId).map(({ id }) => id),
		listReference,
		moveTabs: (tabIds, before) => commands.moveTabs(tabIds, before, 'pointer'),
		order,
		platform,
		rowReference,
		tabs: tabs.tabs,
	});
	const handOffFocus = useFileTabFocusHandoff(rowReference, tabs.activeId, giveKeys);
	useFileTabFocusRequest(rowReference, shown, tabs.activeId, giveKeys);
	const menu = useFileTabMenu(rowReference, listReference, tabs.tabs, giveKeys);
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		const list = listReference.current;
		if (list === null || event.nativeEvent.isComposing) return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const elements = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
		const index = elements.findIndex((element) => element === event.target);
		const tab = tabs.tabs[index];
		if (tab === undefined) return;
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			if (!event.repeat) commands.selectTab(tab.id, 'keyboard');
			return;
		}
		const nextIndex = tabIndexForKey(event.key, index, elements.length);
		if (nextIndex === null) return;
		event.preventDefault();
		const next = tabs.tabs[nextIndex];
		if (nextIndex === index || next === undefined) return;
		commands.selectTab(next.id, 'keyboard');
		elements[nextIndex]?.focus({ preventScroll: true });
	});
	// VS Code's tabs take these keys as they are released, so no repeat of one reaches the content.
	const onKeyUp = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key !== 'Enter' && event.key !== ' ') return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const tab = event.target;
		if (tabs.activeId === null || !(tab instanceof HTMLElement)) return;
		if (tab.matches('[role="tab"][data-active]')) handContentFocus(tabs.activeId, tab);
	});
	// VS Code's tabs let the others selected go as a press without their keys ends.
	const onRelease = useMemoizedFn((alone: boolean) => {
		if (alone && tabs.selected.length > 1 && tabs.activeId !== null) {
			commands.selectTab(tabs.activeId, 'pointer');
		}
		giveKeys();
	});
	// VS Code's tab bar opens a new text file on a double-click on its free end, not on a tab.
	const onDoubleClick = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		if (event.target === event.currentTarget) commands.newUntitledFile('pointer');
	});
	// The whole row takes the context menu, so its free end past the tabs has the tab bar's.
	return (
		<ContextMenu open={menu.open} onOpenChange={menu.onOpenChange}>
			<ContextMenuTrigger
				className={styles['root']}
				data-slot='file-tab-row'
				ref={rowReference}
				onDoubleClick={onDoubleClick}
			>
				<div
					aria-label={intl.formatMessage(fileOverlayMessages.tabsLabel)}
					aria-multiselectable
					className={styles['list']}
					data-drop-edge={dropEdge === null ? undefined : ''}
					ref={listReference}
					role='tablist'
					style={{
						'--ob-comp-file-overlay-tab-drop-edge': dropEdge === null ? undefined : `${dropEdge}px`,
					}}
					onKeyDown={onKeyDown}
					onKeyUp={onKeyUp}
				>
					{tabs.tabs.map((tab, index) => {
						const { input } = tab;
						const filePath = fileTabPath(input);
						const { name: fileName } = splitFileTabPath(filePath);
						const name = fileTabName(tab, fileName, intl);
						return (
							<FileTab
								active={tab.id === tabs.activeId}
								deleted={tab.deleted}
								description={descriptions[index] ?? ''}
								domId={fileTabDomId(idPrefix, index)}
								fileName={fileName}
								filePath={filePath}
								front={front}
								gitPath={fileTabFile(input)?.resource.path ?? null}
								icon={fileTabIcon(input)}
								key={tab.id}
								name={name}
								panelId={panelId}
								path={fileTabTooltip(tab, name, intl)}
								preview={tab.id === tabs.previewId}
								readonly={isReadonlyFileTab(input)}
								selected={tabs.selected.includes(tab.id)}
								sticky={index < tabs.stickyCount}
								tabId={tab.id}
								unsaved={tab.unsaved || unsavedLists.has(tab.id)}
								onLeaveWithFocus={handOffFocus}
								onRelease={onRelease}
							/>
						);
					})}
				</div>
			</ContextMenuTrigger>
			<FileTabMenu entries={menu.entries} finalFocus={menu.finalFocus} onChoose={menu.choose} />
		</ContextMenu>
	);
}
