import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import * as React from 'react';

import {
	shownFileTabs,
	useUnsavedFileTabLists,
	type FileOverlayGitDecorations,
} from '../file-overlay';
import {
	ViewSectionHeader,
	type ViewSectionDisclosure,
	type ViewSectionViews,
} from '../view-section';
import {
	useVirtualTreeMenu,
	VirtualTree,
	VirtualTreeMenu,
	type VirtualTreeDragAndDrop,
	type VirtualTreeOpenEvent,
	type VirtualTreeRowLead,
	type VirtualTreeRowState,
	type VirtualTreeSurface,
} from '../virtual-tree';
import { OpenEditorRow as OpenEditorRowView } from './components/open-editor-row/OpenEditorRow';
import { OpenEditorsTools } from './components/open-editors-tools/OpenEditorsTools';
import { useOpenEditorsTabs } from './hooks/useOpenEditorsTabs';
import { useOpenEditorsUnsaved } from './hooks/useOpenEditorsUnsaved';
import type {
	OpenEditor,
	OpenEditorItem,
	OpenEditorRow,
	OpenEditorsList,
} from './model/OpenEditorsList';
import type { OpenEditorsFocus } from './types/open-editors-focus';
import type { OpenEditorsHost } from './types/open-editors-host';
import type { OpenEditorsRequest } from './types/open-editors-request';
import { OPEN_EDITOR_ROW_HEIGHT } from './utils/open-editors-size';
import styles from './OpenEditors.module.css';

interface OpenEditorsProps {
	/** What collapses the section to its header and expands it again. */
	readonly disclosure: ViewSectionDisclosure;
	/** Git's decorations of the Workspace's files; null while there are none. */
	readonly gitDecorations: FileOverlayGitDecorations | null;
	/** The shown Workspace's tabs; null outside a Workspace. */
	readonly host: OpenEditorsHost | null;
	/** The list of them; null outside a Workspace. */
	readonly list: OpenEditorsList | null;
	/** Which platform's keys the list answers to. */
	readonly platform: KeyboardShortcutPlatform;
	/** Receives what moves the keys into the section. */
	readonly ref?: React.Ref<OpenEditorsFocus> | undefined;
	/** The latest ask for the section, which takes it once; null before the first. */
	readonly request: OpenEditorsRequest | null;
	/**
	 * Gives the keys back to the current terminal, or to what covers it, as Escape does once the list
	 * has nothing to clear.
	 */
	readonly returnToTerminal: () => void;
	/** Whether the view around the section shows. */
	readonly shown: boolean;
	/** The surface the list stands on, which a row held by a reordering drag paints. */
	readonly surface: VirtualTreeSurface;
	/** The views that the header's menu shows and hides. */
	readonly views: ViewSectionViews;
}

/** The rows start with VS Code's 8px, which their content leaves, in place of an indentation. */
const NO_LEAD: VirtualTreeRowLead = { content: null, depth: 0, twistie: false };

function subscribeToNothing(): () => void {
	return () => undefined;
}

function renderLead(): VirtualTreeRowLead {
	return NO_LEAD;
}

/**
 * VS Code's Open Editors: the overlay's tabs in a list, which a click shows with the keys left in the
 * list, and a double-click or Enter keeps and gives the keys. Each row closes or unpins its tab, has
 * the menu of VS Code's list and drags to another place in it, where files dropped on it open. The
 * header counts what is unsaved, and the count shows the first.
 */
export function OpenEditors({
	disclosure,
	gitDecorations,
	host,
	list,
	platform,
	ref,
	request,
	returnToTerminal,
	shown,
	surface,
	views,
}: OpenEditorsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const rootReference = React.useRef<HTMLElement>(null);
	const treeReference = React.useRef<HTMLDivElement>(null);
	const { collapsed } = disclosure;
	const listShown = shown && !collapsed;
	React.useLayoutEffect(() => (listShown ? list?.follow() : undefined), [list, listShown]);
	const changes = host?.changes ?? null;
	const place = React.useSyncExternalStore(
		changes?.subscribe ?? subscribeToNothing,
		() => changes?.place() ?? null,
	);
	const unsaved = useOpenEditorsUnsaved(host);
	const unsavedLists = useUnsavedFileTabLists(useOpenEditorsTabs(host), changes);
	const focus = useMemoizedFn(() => {
		(treeReference.current ?? rootReference.current)?.focus({ preventScroll: true });
	});
	React.useImperativeHandle(ref, () => ({ focus }), [focus]);
	React.useEffect(() => {
		if (!listShown || request === null || !request.pending()) return;
		request.take();
		focus();
	}, [focus, listShown, request]);
	const open = useMemoizedFn(
		({
			middleClick,
			pinned,
			preserveFocus,
			row: { element },
			sideBySide,
		}: VirtualTreeOpenEvent<string, OpenEditorItem>) => {
			if (host === null || list === null || element.kind !== 'editor') return;
			if (middleClick) {
				// VS Code keeps a sticky tab from a middle click by default.
				if (!element.sticky) host.close({ others: [], tabId: element.key }, 'pointer');
				return;
			}
			// Where VS Code opens a second group, the only one shows the tab for good with the keys.
			list.open(() =>
				host.open(element.key, {
					focus: sideBySide || !preserveFocus,
					pinned: sideBySide || pinned,
				}),
			);
		},
	);
	const act = useMemoizedFn(({ key, sticky }: OpenEditor) => {
		const tree = treeReference.current;
		if (host === null || list === null || tree === null) return;
		const target = list.targetOf(key, tree.ownerDocument.activeElement === tree);
		if (sticky) host.unpin(target, 'button');
		else host.close(target, 'button');
	});
	const showFirstUnsaved = useMemoizedFn(() => {
		const { tabs = [] } = host?.state.getState().tabs ?? {};
		const first = tabs.find((tab) => tab.unsaved || unsavedLists.has(tab.id));
		if (first !== undefined) host?.open(first.id, { focus: true, pinned: true });
	});
	const listedTabs = useMemoizedFn((): unknown => {
		const target = list?.keyTarget() ?? null;
		return target === null ? undefined : host?.keyInput(target);
	});
	const menu = useVirtualTreeMenu<string, OpenEditorItem>(treeReference, ({ row }) =>
		host === null || list === null || row === null ? [] : host.menu(list.menuTargets(row.key)),
	);
	const keys = host?.keys;
	const renderRow = React.useMemo(
		() =>
			({ element }: OpenEditorRow, { focused, hovered }: VirtualTreeRowState): React.ReactNode =>
				element.kind === 'root' || keys === undefined ? null : (
					<OpenEditorRowView
						decorations={gitDecorations}
						editor={element}
						focused={focused}
						hovered={hovered}
						keys={keys}
						place={place}
						unsaved={element.tab.unsaved || unsavedLists.has(element.key)}
						onAct={act}
					/>
				),
		[act, gitDecorations, keys, place, unsavedLists],
	);
	const dragAndDrop = React.useMemo(():
		| VirtualTreeDragAndDrop<string, OpenEditorItem>
		| undefined => {
		if (host === null) return undefined;
		const { frameDrop } = host;
		return {
			drag: (rows) => host.carry(rows.map(({ key }) => key)),
			drop: (drag, target, side) => {
				const tabs = shownFileTabs(host.state.getState().tabs);
				const at = tabs.findIndex(({ id }) => id === target?.key);
				// Off the rows VS Code's list takes files in the first place.
				const before = tabs[side === 'after' && at >= 0 ? at + 1 : Math.max(at, 0)];
				frameDrop?.open(drag, before?.id ?? null);
			},
			over: (drag) => (frameDrop?.accepts(drag) === true ? { between: true } : null),
			takes: (drag) => frameDrop?.accepts(drag) === true,
			reorder: (rows, before) =>
				host.move(
					rows.map(({ key }) => key),
					before?.key ?? null,
				),
		};
	}, [host]);
	// VS Code's Escape clears the list's selection and focus first, and the list takes the key while it
	// does; then the key gives the keys back to the terminal.
	const onKeyDown = useMemoizedFn((event: React.KeyboardEvent<HTMLElement>) => {
		if (
			event.key !== 'Escape' ||
			event.defaultPrevented ||
			event.nativeEvent.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey ||
			(event.target !== treeReference.current && event.target !== event.currentTarget)
		) {
			return;
		}
		event.preventDefault();
		returnToTerminal();
	});
	const title = intl.formatMessage(fileBarMessages.openEditors);
	return (
		<section
			className={styles['root']}
			data-slot='open-editors'
			data-view-section=''
			onKeyDown={onKeyDown}
			ref={rootReference}
			tabIndex={-1}
		>
			<ViewSectionHeader
				badge={
					unsaved === 0
						? undefined
						: {
								hint: intl.formatMessage(fileBarMessages.openEditorsOpenUnsaved),
								label: intl.formatMessage(fileBarMessages.openEditorsUnsaved, { count: unsaved }),
								press: {
									label: intl.formatMessage(fileBarMessages.openEditorsUnsavedButton, {
										count: unsaved,
									}),
									run: showFirstUnsaved,
								},
							}
				}
				disclosure={disclosure}
				label={intl.formatMessage(fileBarMessages.openEditorsSection)}
				title={title}
				views={views}
			>
				<OpenEditorsTools host={host} />
			</ViewSectionHeader>
			{collapsed || list === null ? null : (
				<div className={styles['body']}>
					<VirtualTreeMenu menu={menu}>
						<VirtualTree
							dragAndDrop={dragAndDrop}
							keyboardScope={{ listedTabs, widget: 'open-editors' }}
							label={title}
							maxStickyRows={0}
							model={list.tree}
							platform={platform}
							renderLead={renderLead}
							renderRow={renderRow}
							rowHeight={OPEN_EDITOR_ROW_HEIGHT}
							surface={surface}
							treeReference={treeReference}
							onContextMenu={menu.onTreeContextMenu}
							onOpen={open}
						/>
					</VirtualTreeMenu>
				</div>
			)}
		</section>
	);
}
