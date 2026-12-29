import type {
	ActionExecution,
	ActionInvocationSource,
	ActionMessageDescriptor,
	ActionScope,
	TypedActionRuntime,
} from '@orchbee/actions';
import {
	fileExplorerMessages,
	fileOverlayMessages,
	fileSearchMessages,
	markdownPreviewMessages,
	webPageMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';

import type {
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
	FileOverlayTitleActions,
	FileOverlayTitleButton,
} from '../../file-overlay';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';

/** The menus' Actions that act on the tab a menu is for. */
type FileOverlayTabMenuActionId =
	| typeof WORKBENCH_ACTION_IDS.acceptFileOverlayLocalChanges
	| typeof WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.closeFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight
	| typeof WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSaved
	| typeof WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected
	| typeof WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.copyFileOverlayTabPath
	| typeof WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath
	| typeof WORKBENCH_ACTION_IDS.keepFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.openFileOverlayTabInBrowser
	| typeof WORKBENCH_ACTION_IDS.openFileOverlayTabPreview
	| typeof WORKBENCH_ACTION_IDS.pinFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.reopenFileOverlayTabWith
	| typeof WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer
	| typeof WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS
	| typeof WORKBENCH_ACTION_IDS.revertFileOverlayLocalChanges
	| typeof WORKBENCH_ACTION_IDS.revertFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.saveFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.saveFileOverlayTabAs
	| typeof WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare
	| typeof WORKBENCH_ACTION_IDS.unpinFileOverlayTab;

/** The menus' Actions that act on the whole row. */
type FileOverlayRowMenuActionId =
	| typeof WORKBENCH_ACTION_IDS.goToFile
	| typeof WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab
	| typeof WORKBENCH_ACTION_IDS.showRecentFileOverlayTabs
	| typeof WORKBENCH_ACTION_IDS.toggleFileOverlayPreviewTabs;

export type FileOverlayMenuItem =
	| {
			readonly actionId: FileOverlayTabMenuActionId;
			readonly label: MessageDescriptor;
			/** Greyed while several tabs are selected, as VS Code greys it in its menu alone. */
			readonly singleOnly?: true;
			readonly target: 'tab';
			/** Greyed, or not shown, for a tab without unsaved edits, whatever its Action is for the tab. */
			readonly unsavedOnly?: 'enabled' | 'shown';
	  }
	| {
			readonly actionId: FileOverlayRowMenuActionId;
			readonly label: MessageDescriptor;
			readonly target: 'row';
	  };

interface FileOverlayMenuGroup {
	/** VS Code's name for the group, which orders it. */
	readonly id: string;
	readonly items: readonly FileOverlayMenuItem[];
}

/** A title action shown as a button, with the icon VS Code gives it. */
type FileOverlayTitleButtonItem = FileOverlayMenuItem & { readonly icon: ProductIconName };

/**
 * VS Code's tab menu as Orchbee offers it, `MenuId.EditorTitleContext`, group by group in VS Code's
 * order and labelled with VS Code's menu titles. The compare commands of one file are from the menu of
 * VS Code's Open Editors, which do not show until they are asked for, in the group where VS Code's tab
 * menu compares two selected tabs.
 */
const FILE_TAB_MENU: readonly FileOverlayMenuGroup[] = [
	{
		id: '1_close',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.closeFileOverlayTab,
				label: fileOverlayMessages.tabMenuClose,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.closeOtherFileOverlayTabs,
				label: fileOverlayMessages.tabMenuCloseOthers,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.closeFileOverlayTabsToTheRight,
				label: fileOverlayMessages.tabMenuCloseRight,
				singleOnly: true,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
				label: fileOverlayMessages.tabMenuCloseSaved,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
				label: fileOverlayMessages.tabMenuCloseAll,
				target: 'tab',
			},
		],
	},
	{
		id: '1_close_save',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTab,
				label: fileOverlayMessages.save,
				target: 'tab',
				unsavedOnly: 'shown',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.saveFileOverlayTabAs,
				label: fileOverlayMessages.saveAs,
				singleOnly: true,
				target: 'tab',
				unsavedOnly: 'shown',
			},
		],
	},
	{
		id: '1_compare',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected,
				label: fileExplorerMessages.compareWithSelected,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs,
				label: fileExplorerMessages.compareSelected,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare,
				label: fileExplorerMessages.selectForCompare,
				target: 'tab',
			},
		],
	},
	{
		id: '1_cutcopypaste',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabPath,
				label: fileExplorerMessages.copyPath,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.copyFileOverlayTabRelativePath,
				label: fileExplorerMessages.copyRelativePath,
				target: 'tab',
			},
		],
	},
	{
		id: '1_open',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.openFileOverlayTabPreview,
				label: markdownPreviewMessages.openPreview,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.reopenFileOverlayTabWith,
				label: fileOverlayMessages.reopenWith,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.openFileOverlayTabInBrowser,
				label: webPageMessages.openInBrowser,
				singleOnly: true,
				target: 'tab',
			},
		],
	},
	{
		id: '2_files',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInOS,
				label: fileExplorerMessages.revealInOS,
				singleOnly: true,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.revealFileOverlayTabInExplorer,
				label: fileSearchMessages.revealInExplorer,
				singleOnly: true,
				target: 'tab',
			},
		],
	},
	{
		id: '3_preview',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.keepFileOverlayTab,
				label: fileOverlayMessages.tabMenuKeepOpen,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.pinFileOverlayTab,
				label: fileOverlayMessages.tabMenuPin,
				target: 'tab',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.unpinFileOverlayTab,
				label: fileOverlayMessages.tabMenuUnpin,
				target: 'tab',
			},
		],
	},
];

/**
 * VS Code's menu of the tab row's free end as Orchbee offers it, `MenuId.EditorTabsBarContext`,
 * without the editor groups and windows Orchbee does not have.
 */
const FILE_TAB_ROW_MENU: readonly FileOverlayMenuGroup[] = [
	{
		id: '1_file',
		items: [
			{
				actionId: WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab,
				label: fileOverlayMessages.tabMenuNewTextFile,
				target: 'row',
			},
			{
				actionId: WORKBENCH_ACTION_IDS.goToFile,
				label: fileOverlayMessages.tabMenuOpenFile,
				target: 'row',
			},
		],
	},
];

/**
 * VS Code's title actions as Orchbee offers them, `MenuId.EditorTitle`: its `navigation` group by
 * VS Code's order as buttons, and its other groups in VS Code's order as More Actions. A slice that
 * adds a kind of tab adds the items VS Code shows for that kind here, each Action hidden for the
 * tabs it does not act on, unless the kind's content adds them itself because they load with it,
 * as the buttons of Source Control's diffs and multi-diffs do.
 */
const FILE_OVERLAY_TITLE_MENU: {
	readonly buttons: readonly FileOverlayTitleButtonItem[];
	readonly more: readonly FileOverlayMenuGroup[];
} = {
	buttons: [
		// The diff that resolves a save conflict, as VS Code's conflict editor offers them.
		{
			actionId: WORKBENCH_ACTION_IDS.acceptFileOverlayLocalChanges,
			icon: 'check',
			label: fileOverlayMessages.acceptLocalChanges,
			target: 'tab',
		},
		{
			actionId: WORKBENCH_ACTION_IDS.revertFileOverlayLocalChanges,
			icon: 'discard',
			label: fileOverlayMessages.revertLocalChanges,
			target: 'tab',
		},
	],
	more: [
		{
			id: '3_open',
			items: [
				{
					actionId: WORKBENCH_ACTION_IDS.showRecentFileOverlayTabs,
					label: fileOverlayMessages.tabMenuShowOpenedEditors,
					target: 'row',
				},
			],
		},
		{
			id: '5_close',
			items: [
				{
					actionId: WORKBENCH_ACTION_IDS.closeAllFileOverlayTabs,
					label: fileOverlayMessages.tabMenuCloseAll,
					target: 'tab',
				},
				{
					actionId: WORKBENCH_ACTION_IDS.closeSavedFileOverlayTabs,
					label: fileOverlayMessages.tabMenuCloseSaved,
					target: 'tab',
				},
			],
		},
		{
			id: '7_settings',
			items: [
				{
					actionId: WORKBENCH_ACTION_IDS.toggleFileOverlayPreviewTabs,
					label: fileOverlayMessages.enablePreviewEditors,
					target: 'row',
				},
			],
		},
	],
};

export interface FileOverlayMenuOptions {
	/** Formats a label with the values its Action's title reads, such as the system it names. */
	readonly formatMessage: (
		descriptor: MessageDescriptor,
		values: ActionMessageDescriptor['values'],
	) => string;
	/**
	 * The tabs that the list the menu belongs to names with its tab, which the tab's items act on as well;
	 * without them, they act on the tabs selected with it in the row.
	 */
	readonly others?: readonly string[] | undefined;
	/** Runs an item's Action and says a refusal or failure that no surface showed. */
	readonly report: (source: ActionInvocationSource, start: () => ActionExecution<unknown>) => void;
	/** Whether several tabs of the row are selected, whichever tab the menu is for. */
	readonly severalSelected: boolean;
	/** The Workbench's own scope, where the overlay's Actions resolve. */
	readonly scope: ActionScope;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	/**
	 * The tab the menu is for: the tab right-clicked, or the active tab for the title actions; null
	 * for the menu of the row's free end, which offers no tab's items.
	 */
	readonly tabId: string | null;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** Whether that tab holds unsaved edits. */
	readonly unsaved: boolean;
	/** The Workspace whose overlay shows the tab. */
	readonly workspaceId: string;
}

/**
 * An item as its menu offers it now, greyed where its Action is disabled, as VS Code shows an item
 * whose precondition fails, and checked or not where the Action toggles; null while its Action is
 * hidden or not registered. A tab's item acts on the tabs its list names with its own, or on those
 * selected with it, where its Action acts on several.
 */
function commandOf(
	item: FileOverlayMenuItem,
	source: ActionInvocationSource,
	{
		formatMessage,
		others,
		report,
		scope,
		severalSelected,
		shortcutLabelForAction,
		tabId,
		typedRuntime,
		unsaved,
		workspaceId,
	}: FileOverlayMenuOptions,
): FileOverlayMenuCommand | null {
	const invocation = { scope, source };
	let offer: {
		readonly checked: boolean | undefined;
		readonly disabled: boolean;
		readonly run: () => void;
		readonly values: ActionMessageDescriptor['values'];
	} | null = null;
	if (item.target === 'tab') {
		if (tabId === null || (item.unsavedOnly === 'shown' && !unsaved)) return null;
		const input =
			others === undefined
				? { tabId, withSelected: true, workspaceId }
				: { list: 'pointer' as const, others, tabId, workspaceId };
		const resolved = typedRuntime.resolveAction(item.actionId, input, invocation);
		if (item.unsavedOnly === 'enabled' && !unsaved) {
			offer = { checked: undefined, disabled: true, run: () => undefined, values: undefined };
		} else if (resolved !== null && resolved.availability.kind !== 'hidden') {
			offer = {
				checked: resolved.availability.checked,
				disabled:
					resolved.availability.kind === 'disabled' ||
					(item.singleOnly === true && severalSelected),
				run: () => report(source, () => typedRuntime.execute(item.actionId, input, invocation)),
				values: resolved.descriptor.title.values,
			};
		}
	} else {
		const resolved = typedRuntime.resolveAction(item.actionId, undefined, invocation);
		if (resolved !== null && resolved.availability.kind !== 'hidden') {
			offer = {
				checked: resolved.availability.checked,
				disabled: resolved.availability.kind === 'disabled',
				run: () => report(source, () => typedRuntime.execute(item.actionId, undefined, invocation)),
				values: resolved.descriptor.title.values,
			};
		}
	}
	return offer === null
		? null
		: {
				checked: offer.checked,
				disabled: offer.disabled,
				id: item.actionId,
				kind: 'command',
				label: formatMessage(item.label, offer.values),
				run: offer.run,
				shortcut: shortcutLabelForAction(item.actionId),
			};
}

/** A group's items as its menu offers them now. */
export function fileOverlayMenuCommands(
	items: readonly FileOverlayMenuItem[],
	source: ActionInvocationSource,
	options: FileOverlayMenuOptions,
): readonly FileOverlayMenuCommand[] {
	return items.flatMap((item) => commandOf(item, source, options) ?? []);
}

/** A menu's offered items, group by group, with a line between groups. */
function menuEntries(
	groups: readonly FileOverlayMenuGroup[],
	source: ActionInvocationSource,
	options: FileOverlayMenuOptions,
): readonly FileOverlayMenuEntry[] {
	const entries: FileOverlayMenuEntry[] = [];
	for (const group of groups) {
		const commands = fileOverlayMenuCommands(group.items, source, options);
		if (commands.length === 0) continue;
		if (entries.length > 0) entries.push({ id: group.id, kind: 'separator' });
		entries.push(...commands);
	}
	return entries;
}

/**
 * One tab's menu as it opens: each item VS Code's tab menu shows for that tab. The menu does not show
 * its tab, so its items act on that tab without moving to it.
 */
export function buildFileTabMenuEntries(
	options: FileOverlayMenuOptions,
): readonly FileOverlayMenuEntry[] {
	return menuEntries(FILE_TAB_MENU, 'context-menu', options);
}

/** The menu of the tab row's free end as it opens: each item VS Code's menu of its tab bar shows. */
export function buildFileTabRowMenuEntries(
	options: FileOverlayMenuOptions,
): readonly FileOverlayMenuEntry[] {
	return menuEntries(FILE_TAB_ROW_MENU, 'context-menu', options);
}

/** The title actions VS Code shows for the active tab. */
export function buildFileOverlayTitleActions(
	options: FileOverlayMenuOptions,
): FileOverlayTitleActions {
	return {
		buttons: FILE_OVERLAY_TITLE_MENU.buttons.flatMap((item): FileOverlayTitleButton[] => {
			const command = commandOf(item, 'button', options);
			return command === null ? [] : [{ ...command, icon: item.icon }];
		}),
		more: menuEntries(FILE_OVERLAY_TITLE_MENU.more, 'menu', options),
	};
}
