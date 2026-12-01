import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import { useMemo, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';

import type { FileTabInput } from '../../../../../../../file-tab-inputs';
import { fileTabName } from '../../../../../../../fileTabName';
import {
	fileTabLabels,
	fileTabPath,
	isFileTabChangeList,
	splitFileTabPath,
} from '../../../../../../../model';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostHandContentFocus,
	useFileOverlayHostPlatform,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { fileTabDomId } from '../../utils/fileTabDomId';
import { FileTab } from './components/file-tab/FileTab';
import { FileTabMenu } from './components/file-tab-menu/FileTabMenu';
import { useFileTabDrag } from './hooks/useFileTabDrag';
import { useFileTabFocusHandoff } from './hooks/useFileTabFocusHandoff';
import { useFileTabFocusRequest } from './hooks/useFileTabFocusRequest';
import { useFileTabMenu } from './hooks/useFileTabMenu';
import { useFileTabReveal } from './hooks/useFileTabReveal';
import { useFileTabRowWheel } from './hooks/useFileTabRowWheel';
import styles from './FileTabRow.module.css';

interface FileTabRowProps {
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

/** The icon a tab shows for what it is; null for its file's own. */
function tabIcon(input: FileTabInput): 'diff-multiple' | 'preview' | 'search' | null {
	if (isFileTabChangeList(input)) return 'diff-multiple';
	switch (input.kind) {
		case 'markdown-preview':
			return 'preview';
		case 'search-editor':
		case 'search-file':
			return 'search';
		default:
			return null;
	}
}

/** Whether a tab's name already tells it from every file's, so that it takes no part in telling files apart. */
function isNamedApart(input: FileTabInput): boolean {
	return (
		input.kind === 'markdown-preview' ||
		input.kind === 'search-editor' ||
		input.kind === 'search-file'
	);
}

/**
 * The overlay's file tabs, one row as VS Code's single editor group shows them: sticky tabs first,
 * each tab as wide as its label, the row scrolling sideways when they do not fit. Its scrollbar is
 * hidden, so the row stays the height of the Tab bar; the wheel, a sideways swipe and the keys still
 * scroll it, and the active tab always scrolls into view. The keys move along the row and show each
 * tab they reach, and Enter or Space gives the keys to the content of the focused one. Each tab has
 * VS Code's tab menu, and a drag along the row moves a tab while the others slide out of its way. The row's free end has VS
 * Code's tab bar menu, and a double-click there opens a new text file.
 */
export function FileTabRow({ idPrefix, panelId, shown }: FileTabRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const tabs = useFileOverlayHostStore((state) => state.tabs);
	const commands = useFileOverlayHostCommands();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	const platform = useFileOverlayHostPlatform();
	const rowReference = useRef<HTMLDivElement>(null);
	const listReference = useRef<HTMLDivElement>(null);
	const paths = useMemo(() => tabs.tabs.map((tab) => fileTabPath(tab.input)), [tabs.tabs]);
	const labels = useMemo(
		() =>
			fileTabLabels(
				tabs.tabs.map(({ input }, index) => (isNamedApart(input) ? '' : (paths[index] ?? ''))),
			),
		[paths, tabs.tabs],
	);
	// The tabs' ids in the row's order, which changes only as a tab opens, closes or moves.
	const order = JSON.stringify(tabs.tabs.map((tab) => tab.id));
	useFileTabRowWheel(rowReference);
	useFileTabReveal(rowReference, listReference, tabs.activeId, order);
	useFileTabDrag({
		handContentFocus,
		listReference,
		moveTab: (tabId, index) => commands.moveTab(tabId, index, 'pointer'),
		order,
		platform,
		rowReference,
		tabs: tabs.tabs,
	});
	const handOffFocus = useFileTabFocusHandoff(rowReference, tabs.activeId);
	useFileTabFocusRequest(rowReference, shown, tabs.activeId);
	const menu = useFileTabMenu(rowReference, listReference, tabs.tabs);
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
					className={styles['list']}
					ref={listReference}
					role='tablist'
					onKeyDown={onKeyDown}
					onKeyUp={onKeyUp}
				>
					{tabs.tabs.map((tab, index) => {
						const { input } = tab;
						const path = paths[index] ?? '';
						const { name: fileName } = splitFileTabPath(path);
						const name = fileTabName(input, fileName, intl);
						return (
							<FileTab
								active={tab.id === tabs.activeId}
								deleted={tab.deleted}
								description={isFileTabChangeList(input) ? '' : (labels[index]?.description ?? '')}
								domId={fileTabDomId(idPrefix, index)}
								fileName={fileName}
								icon={tabIcon(input)}
								key={tab.id}
								name={name}
								panelId={panelId}
								path={path === '' ? name : path}
								preview={tab.id === tabs.previewId}
								sticky={index < tabs.stickyCount}
								tabId={tab.id}
								unsaved={tab.unsaved}
								onLeaveWithFocus={handOffFocus}
							/>
						);
					})}
				</div>
			</ContextMenuTrigger>
			<FileTabMenu entries={menu.entries} finalFocus={menu.finalFocus} onChoose={menu.choose} />
		</ContextMenu>
	);
}
