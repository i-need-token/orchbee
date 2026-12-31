import {
	processesPageMessages,
	terminalSettingsMessages,
	usagePageMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import * as React from 'react';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../types/workbench-action-menu';
import { subscribeToNothing } from '../utils/subscribeToNothing';
import type { WorkbenchClientUpdateView } from './useWorkbenchClientUpdate';

/** Orchbee's account on X, where it says what is new. */
const ORCHBEE_X_URL = 'https://x.com/ineedtoken';
const NO_OFFER = (): null => null;

type OpenPage = (source: 'button' | 'keyboard') => void;

interface UseWorkbenchMoreMenuOptions {
	/** Does what a row is for once the menu has closed and given the keyboard back. */
	readonly afterMenu: (act: () => void) => void;
	/** Opens an address in the person's browser; absent where the window has none. */
	readonly openExternal: ((url: string) => void) | undefined;
	/** Opens Ports & Processes; absent where the Session lists none. */
	readonly openProcessesPage: OpenPage | undefined;
	/** Opens the page of what the version changed; absent where the host has none. */
	readonly openReleaseNotes: (() => void) | undefined;
	readonly openRepository: () => void;
	readonly openSettings: (() => void) | undefined;
	readonly openShortcuts: (() => void) | undefined;
	/** Opens the usage page; absent where the Session has none. */
	readonly openUsagePage: OpenPage | undefined;
	/** False while the window shows no Workspace to open a page in. */
	readonly pagesAvailable: boolean;
	readonly processesPageShortcutLabel: string | undefined;
	readonly settingsLabel: string;
	readonly settingsShortcutLabel: string | undefined;
	readonly shortcutsShortcutLabel: string | undefined;
	readonly update: WorkbenchClientUpdateView | undefined;
	readonly usagePageShortcutLabel: string | undefined;
}

/**
 * The menu of the gear at the rail's foot: the ways to what belongs to the whole window and is not
 * wanted all the time, so that the rail itself keeps to what a person goes to again and again and to
 * what changes by itself. Settings stands last, where the pointer already is. While only the mark at
 * the gear says that a newer version is out, the first row brings it.
 */
export function useWorkbenchMoreMenu({
	afterMenu,
	openExternal,
	openProcessesPage,
	openReleaseNotes,
	openRepository,
	openSettings,
	openShortcuts,
	openUsagePage,
	pagesAvailable,
	processesPageShortcutLabel,
	settingsLabel,
	settingsShortcutLabel,
	shortcutsShortcutLabel,
	update,
	usagePageShortcutLabel,
}: UseWorkbenchMoreMenuOptions): readonly WorkbenchActionMenuEntry[] {
	const intl = useOrchbeeIntl();
	const marked = update?.shows === 'mark' ? update : undefined;
	const readOffer = marked?.source.getSnapshot ?? NO_OFFER;
	const newVersion =
		React.useSyncExternalStore(marked?.source.subscribe ?? subscribeToNothing, readOffer, readOffer)
			?.version ?? null;
	const onUpdate = marked?.onUpdate;
	return React.useMemo((): readonly WorkbenchActionMenuEntry[] => {
		const row = (
			command: Omit<WorkbenchActionMenuCommand, 'kind' | 'onSelect'>,
			act: (() => void) | undefined,
		): readonly WorkbenchActionMenuCommand[] =>
			act === undefined ? [] : [{ ...command, kind: 'command', onSelect: () => afterMenu(act) }];
		const page = (
			command: Pick<WorkbenchActionMenuCommand, 'icon' | 'id' | 'label' | 'shortcut'>,
			open: OpenPage | undefined,
		): readonly WorkbenchActionMenuCommand[] =>
			open === undefined
				? []
				: [
						{
							...command,
							disabled: !pagesAvailable,
							kind: 'command',
							onSelect: ({ detail }) => afterMenu(() => open(detail === 0 ? 'keyboard' : 'button')),
						},
					];
		const outside = (
			name: string,
		): Pick<WorkbenchActionMenuCommand, 'accessibleLabel' | 'external' | 'label'> => ({
			accessibleLabel: intl.formatMessage(workbenchMessages.railMoreInBrowser, { name }),
			external: true,
			label: name,
		});
		const groups = [
			newVersion === null
				? []
				: row(
						{
							icon: 'arrow-up',
							id: 'update',
							label: intl.formatMessage(workbenchMessages.updateName, { version: newVersion }),
						},
						onUpdate,
					),
			[
				...page(
					{
						icon: 'graph',
						id: 'usage',
						label: intl.formatMessage(usagePageMessages.title),
						shortcut: usagePageShortcutLabel,
					},
					openUsagePage,
				),
				...page(
					{
						icon: 'plug',
						id: 'processes',
						label: intl.formatMessage(processesPageMessages.title),
						shortcut: processesPageShortcutLabel,
					},
					openProcessesPage,
				),
			],
			openExternal === undefined
				? []
				: [
						...row(
							{
								...outside(intl.formatMessage(terminalSettingsMessages.pageAboutGithubLabel)),
								icon: 'github',
								id: 'github',
							},
							openRepository,
						),
						...row(
							{ ...outside(intl.formatMessage(workbenchMessages.railMoreX)), icon: 'x', id: 'x' },
							() => openExternal(ORCHBEE_X_URL),
						),
					],
			[
				...row(
					{
						icon: 'book',
						id: 'whats-new',
						label: intl.formatMessage(workbenchMessages.railMoreWhatsNew),
					},
					openReleaseNotes,
				),
				...row(
					{
						icon: 'keyboard',
						id: 'shortcuts',
						label: intl.formatMessage(workbenchMessages.railMoreShortcuts),
						shortcut: shortcutsShortcutLabel,
					},
					openShortcuts,
				),
				...row(
					{
						icon: 'settings',
						id: 'settings',
						label: settingsLabel,
						shortcut: settingsShortcutLabel,
					},
					openSettings,
				),
			],
		];
		return groups
			.filter((commands) => commands.length > 0)
			.flatMap((commands, index): readonly WorkbenchActionMenuEntry[] => [
				...(index === 0 ? [] : [{ id: `separator-${index}`, kind: 'separator' } as const]),
				...commands,
			]);
	}, [
		afterMenu,
		intl,
		newVersion,
		onUpdate,
		openExternal,
		openProcessesPage,
		openReleaseNotes,
		openRepository,
		openSettings,
		openShortcuts,
		openUsagePage,
		pagesAvailable,
		processesPageShortcutLabel,
		settingsLabel,
		settingsShortcutLabel,
		shortcutsShortcutLabel,
		usagePageShortcutLabel,
	]);
}
