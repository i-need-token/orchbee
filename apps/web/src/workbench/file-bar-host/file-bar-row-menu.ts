import type {
	ActionExecution,
	ActionInvocationSource,
	ActionScope,
	TypedActionRuntime,
} from '@orchbee/actions';
import { fileBarMessages, workbenchMessages, type MessageDescriptor } from '@orchbee/i18n';

import {
	FILE_BAR_VIEW_IDS,
	type FileBarLayout,
	type FileBarPosition,
	type FileBarRowMenuEntry,
	type FileBarViewId,
} from '../../file-bar';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';

/** Each view's checkbox, labelled with its name as VS Code labels a container's. */
const VIEW_LABELS: Readonly<Record<FileBarViewId, MessageDescriptor>> = {
	explorer: fileBarMessages.explorer,
	search: fileBarMessages.search,
	'source-control': fileBarMessages.sourceControl,
};

/** A view's name, as its checkbox and the floating File Bar's picture in picture say it. */
export function fileBarViewLabel(view: FileBarViewId): MessageDescriptor {
	return VIEW_LABELS[view];
}

const SHOW_VIEW_ACTION_IDS = {
	explorer: WORKBENCH_ACTION_IDS.showExplorer,
	search: WORKBENCH_ACTION_IDS.showSearch,
	'source-control': WORKBENCH_ACTION_IDS.showSourceControl,
} as const satisfies Readonly<Record<FileBarViewId, string>>;

/** The Action that shows each view, whose shortcut its checkbox shows as VS Code's does. */
export function showFileBarViewActionId(
	view: FileBarViewId,
): (typeof SHOW_VIEW_ACTION_IDS)[FileBarViewId] {
	return SHOW_VIEW_ACTION_IDS[view];
}

/** Where a File Bar menu item was chosen: the toggles row's right-click menu or its ⋯. */
export type FileBarMenuSource = Extract<ActionInvocationSource, 'context-menu' | 'menu'>;

/** The File Bar's place in a layout of its own, which it floats from and is put back into. */
interface FileBarLayoutRelocation {
	/** Whether it floats now, so the menu puts it back rather than floating it. */
	readonly floats: boolean;
	/** Floats it, or puts it back at the side it left, telling a refusal or failure itself. */
	readonly relocate: (source: FileBarMenuSource) => void;
}

interface FileBarAreaMenuOptions {
	readonly formatMessage: (descriptor: MessageDescriptor) => string;
	/** The File Bar's side now, which names the move the menu offers. */
	readonly position: FileBarPosition;
	/** Its place in the Workspace's layout; null where the layout gives it no place of its own. */
	readonly relocation: FileBarLayoutRelocation | null;
	/** Runs an item's Action and says a refusal or failure that no surface showed. */
	readonly report: (source: ActionInvocationSource, start: () => ActionExecution<unknown>) => void;
	/** The Workbench's own scope, where the File Bar's Actions resolve. */
	readonly scope: ActionScope;
	readonly shortcutLabelForAction: (actionId: string) => string | undefined;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

interface FileBarRowMenuOptions extends FileBarAreaMenuOptions {
	/** The layout as the menu opens, whose hidden toggles the checkboxes show. */
	readonly layout: FileBarLayout;
	/** A checkbox for each section of the active view, or none. */
	readonly sections: readonly FileBarRowMenuEntry[];
	/** Shows or hides a view's toggle, as VS Code's checkboxes pin and unpin a container. */
	readonly setToggleShown: (view: FileBarViewId, shown: boolean) => void;
}

/** An item that runs a File Bar Action, while the Action is offered. */
function commandOf(
	actionId:
		| typeof WORKBENCH_ACTION_IDS.toggleFileBar
		| typeof WORKBENCH_ACTION_IDS.toggleFileBarPosition,
	label: MessageDescriptor,
	source: FileBarMenuSource,
	{ formatMessage, report, scope, shortcutLabelForAction, typedRuntime }: FileBarAreaMenuOptions,
): FileBarRowMenuEntry | null {
	const invocation = { scope, source } as const;
	const resolved = typedRuntime.resolveAction(actionId, undefined, invocation);
	if (resolved === null || resolved.availability.kind === 'hidden') return null;
	return {
		disabled: resolved.availability.kind === 'disabled',
		id: actionId,
		kind: 'command',
		label: formatMessage(label),
		run: () => report(source, () => typedRuntime.execute(actionId, undefined, invocation)),
		shortcut: shortcutLabelForAction(actionId),
	};
}

/** Floats the File Bar, or puts a floating one back at the side of the layout it left. */
function relocationOf(
	source: FileBarMenuSource,
	{ formatMessage, relocation }: FileBarAreaMenuOptions,
): FileBarRowMenuEntry | null {
	if (relocation === null) return null;
	const { floats, relocate } = relocation;
	return {
		disabled: false,
		id: floats ? 'put-back-file-bar' : 'float-file-bar',
		kind: 'command',
		label: formatMessage(floats ? workbenchMessages.floatingWindowPutBack : fileBarMessages.float),
		run: () => relocate(source),
		shortcut: undefined,
	};
}

/**
 * The File Bar's Area menu: Float File Bar, or Put back in layout while it floats; Move File Bar Left
 * or Right while it docks, which toggles the side as VS Code's does; and Hide File Bar.
 */
export function buildFileBarAreaMenu(
	options: FileBarAreaMenuOptions,
	source: FileBarMenuSource,
): readonly FileBarRowMenuEntry[] {
	const floats = options.relocation?.floats === true;
	return [
		relocationOf(source, options),
		floats
			? null
			: commandOf(
					WORKBENCH_ACTION_IDS.toggleFileBarPosition,
					options.position === 'right' ? fileBarMessages.moveLeft : fileBarMessages.moveRight,
					source,
					options,
				),
		commandOf(WORKBENCH_ACTION_IDS.toggleFileBar, fileBarMessages.hideFileBar, source, options),
	].filter((entry) => entry !== null);
}

/**
 * The toggles row's menu as it opens. First what VS Code's menu of a Side Bar's title starts with: a
 * checkbox for each view of the active container, the sections here. Then VS Code's activity bar menu
 * with File Bar wording: a checkbox for each view, checked while its toggle shows and greyed for the
 * last one shown; then the File Bar's Area menu. Each item shows its Action's shortcut, as VS Code's
 * menu shows each action's keybinding.
 */
export function buildFileBarRowMenu(
	options: FileBarRowMenuOptions,
): readonly FileBarRowMenuEntry[] {
	const { formatMessage, layout, sections, setToggleShown, shortcutLabelForAction } = options;
	const shownCount = FILE_BAR_VIEW_IDS.filter(
		(view) => !layout.hiddenToggles.includes(view),
	).length;
	const toggles = FILE_BAR_VIEW_IDS.map((view): FileBarRowMenuEntry => {
		const checked = !layout.hiddenToggles.includes(view);
		return {
			checked,
			disabled: checked && shownCount === 1,
			id: view,
			kind: 'toggle',
			label: formatMessage(VIEW_LABELS[view]),
			run: () => setToggleShown(view, !checked),
			shortcut: shortcutLabelForAction(showFileBarViewActionId(view)),
		};
	});
	const commands = buildFileBarAreaMenu(options, 'context-menu');
	const groups = [
		{ entries: sections, id: 'file-bar-sections' },
		{ entries: toggles, id: 'file-bar-views' },
		{ entries: commands, id: 'file-bar-place' },
	].filter(({ entries }) => entries.length > 0);
	return groups.flatMap(({ entries, id }, index): readonly FileBarRowMenuEntry[] =>
		index === 0 ? entries : [{ id, kind: 'separator' }, ...entries],
	);
}
