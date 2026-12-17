import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import { useEffect, useLayoutEffect, useReducer, useState, type ReactNode } from 'react';

import { TitleActionButton, type FrameKeysArea } from '../../../../../../../../floating-frame';
import { FILE_OVERLAY_MARKDOWN_ACTION_IDS } from '../../../../../../../file-overlay-actions';
import type { FileView } from '../../../../../../../file-previews';
import type {
	FileOverlayMenuCommand,
	FileOverlayTitleButton,
	FileOverlayTitleMenuEntry,
} from '../../../../../../file-overlay-contract';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostEditor,
	useFileOverlayHostStore,
} from '../../../../contexts/file-overlay-host-store';
import { useFileOverlayFrameStore } from '../../contexts/file-overlay-frame-store';
import { FileOverlayTitleMenu } from '../file-overlay-title-menu/FileOverlayTitleMenu';
import { FileOverlayTitleMenuRows } from '../file-overlay-title-menu-rows/FileOverlayTitleMenuRows';
import { FileOverlayViewSwitch } from './components/file-overlay-view-switch/FileOverlayViewSwitch';

/** How many buttons' room the choice between a file's preview and its code takes in words. */
const WORDED_VIEWS = 5;

const VIEWS: readonly { readonly message: MessageDescriptor; readonly view: FileView }[] = [
	{ message: fileOverlayMessages.viewPreview, view: 'preview' },
	{ message: fileOverlayMessages.viewCode, view: 'code' },
];

interface FileTabTitleActionsProps {
	/**
	 * The menu of the place the actions stand in, which takes the rows of More Actions; they get a menu
	 * of their own when absent.
	 */
	readonly hostMenu?:
		| {
				/** Gives the keys to the view the actions act on, as a chosen row is about to run. */
				readonly focusView: () => void;
				/** Hands the rows over; null while there are none. */
				readonly offer: (rows: ReactNode) => void;
		  }
		| undefined;
	/** Where a press leaves the keys; the overlay's frame the actions are in when absent. */
	readonly keysArea?: FrameKeysArea | undefined;
	/** How many buttons their place has room for; absent, it has room for them all. */
	readonly most?: number | undefined;
	/**
	 * Whether More Actions also holds the overlay's own groups, such as Close All, which act on the
	 * row's tabs and so stay in the overlay's row.
	 */
	readonly rowGroups: boolean;
	/** The size of the row they stand in: the overlay's own, or a Panel's smaller title bar. */
	readonly size: 'icon-sm' | 'icon-xs';
	/** The tab whose actions they are; the active tab when absent. */
	readonly tabId?: string | undefined;
}

/**
 * A tab's title actions, as VS Code's editor title has them: those VS Code shows as buttons, the
 * ones its content adds first, then More Actions with the rest, while there are any, as the Actions
 * say each time they change. What the content adds comes from the frame store of the view that
 * shows it. Between the two stands the choice of a file's preview or its code, which the buttons that
 * come and go with either leave in its place. What finds no room there is in More Actions' first rows:
 * the buttons from the last one on, then that choice, which gives up its words before. Where the place
 * they stand in has a menu of its own, More Actions' rows join it.
 */
export function FileTabTitleActions({
	hostMenu,
	keysArea,
	most,
	rowGroups,
	size,
	tabId,
}: FileTabTitleActionsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const { actionRuntime, shortcutLabelForAction } = useFileOverlayHostEditor();
	const [, actionsChanged] = useReducer((count: number) => count + 1, 0);
	useEffect(() => {
		const subscription = actionRuntime.subscribe(actionsChanged);
		// The Actions may have changed between the render and this subscription.
		actionsChanged();
		return () => subscription.dispose();
	}, [actionRuntime]);
	// Any change to the tabs can change which of the Actions are offered.
	const tabs = useFileOverlayHostStore((state) => state.tabs);
	const shownId = tabId ?? tabs.activeId;
	const actions = shownId === null ? null : commands.titleActions(shownId);
	const contentButtons = useFileOverlayFrameStore((state) => state.contentButtons);
	const contentMenus = useFileOverlayFrameStore((state) => state.contentMenus);
	const buttons = [
		...contentButtons.flatMap((added) => added.buttons),
		...(actions?.buttons ?? []),
	];
	const views = useFileOverlayFrameStore((state) => state.contentViews);
	const viewsShortcut = shortcutLabelForAction(FILE_OVERLAY_MARKDOWN_ACTION_IDS.togglePreview);
	const room = most ?? Number.POSITIVE_INFINITY;
	const buttonRoom = views === null ? room : Math.max(0, room - WORDED_VIEWS);
	// A button that takes another's place, as Expand All Diffs takes Collapse All Diffs', is the same
	// element, so it keeps the keys, as VS Code's toolbar gives them back to the same place.
	const places: ReactNode[] = [];
	for (const [place, button] of buttons.slice(0, buttonRoom).entries()) {
		places.push(
			<TitleActionButton
				disabled={button.disabled}
				icon={button.icon}
				key={place}
				keysArea={keysArea}
				label={button.label}
				pressed={button.checked}
				shortcut={button.shortcut}
				size={size}
				onPress={button.run}
			/>,
		);
		if (button.menu !== undefined) {
			const { entries, label } = button.menu;
			places.push(
				<FileOverlayTitleMenu
					entries={entries}
					icon='chevron-down'
					key={`${String(place)}-menu`}
					keysArea={keysArea}
					kind='dropdown'
					label={label}
					size={size}
				/>,
			);
		}
	}
	const moreActions = useMemoizedFn((): readonly FileOverlayTitleMenuEntry[] =>
		titleMenuGroups([
			views === null || room > 0
				? []
				: VIEWS.map(({ message, view }) => ({
						checked: views.shown === view,
						disabled: false,
						id: `file-view-${view}`,
						kind: 'command' as const,
						label: intl.formatMessage(message),
						run: () => {
							if (views.shown !== view) views.toggle();
						},
						shortcut: views.shown === view ? undefined : viewsShortcut,
					})),
			buttons.slice(buttonRoom).flatMap(titleButtonRows),
			...contentMenus.map(({ items }) => items()),
			shownId === null || !rowGroups ? [] : commands.titleActions(shownId).more,
		]),
	);
	// A Panel's file whose content adds no row that stands now, as a saved file's, has no More
	// Actions.
	const offersMore = actions !== null && moreActions().length > 0;
	const offer = hostMenu?.offer;
	const choose = useMemoizedFn((entry: FileOverlayMenuCommand) => {
		hostMenu?.focusView();
		entry.run();
	});
	useLayoutEffect(() => {
		if (offer === undefined || !offersMore) return undefined;
		offer(<OfferedRows entries={moreActions} onChoose={choose} />);
		return () => offer(null);
	}, [choose, moreActions, offer, offersMore]);
	return (
		<>
			{places}
			{views === null || room === 0 ? null : (
				<FileOverlayViewSwitch
					keysArea={keysArea}
					shortcut={viewsShortcut}
					shown={views.shown}
					size={size}
					worded={room >= WORDED_VIEWS}
					onToggle={views.toggle}
				/>
			)}
			{offersMore && offer === undefined ? (
				<FileOverlayTitleMenu
					entries={moreActions}
					icon='ellipsis'
					keysArea={keysArea}
					kind='more-actions'
					label={intl.formatMessage(fileOverlayMessages.moreActions)}
					size={size}
				/>
			) : null}
		</>
	);
}

/** More Actions' rows in the menu of another place, read as it opens and kept while it closes. */
function OfferedRows({
	entries,
	onChoose,
}: {
	readonly entries: () => readonly FileOverlayTitleMenuEntry[];
	readonly onChoose: (entry: FileOverlayMenuCommand) => void;
}): ReactNode {
	const [rows] = useState(entries);
	return <FileOverlayTitleMenuRows entries={rows} inset onChoose={onChoose} />;
}

/** A title button as rows of a menu: itself, then the dropdown of a split one. */
function titleButtonRows(button: FileOverlayTitleButton): readonly FileOverlayTitleMenuEntry[] {
	const { menu } = button;
	return menu === undefined
		? [button]
		: [
				button,
				{ entries: menu.entries(), id: `${button.id}-menu`, kind: 'submenu', label: menu.label },
			];
}

/** Groups of a title menu's rows, with VS Code's line between each two. */
function titleMenuGroups(
	groups: readonly (readonly FileOverlayTitleMenuEntry[])[],
): readonly FileOverlayTitleMenuEntry[] {
	return groups
		.filter((group) => group.length > 0)
		.flatMap((group, index): readonly FileOverlayTitleMenuEntry[] =>
			index === 0
				? group
				: [{ id: `group-separator-${String(index)}`, kind: 'separator' }, ...group],
		);
}
