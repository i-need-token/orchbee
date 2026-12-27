import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	ContextMenu,
	ContextMenuTrigger,
	DropdownMenu,
	DropdownMenuTrigger,
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	ViewProgress,
	type ProductIconName,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../../../types/workbench-action-menu';
import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import type {
	WorkbenchWebPageCommand,
	WorkbenchWebPageHost,
	WorkbenchWebPageState,
} from '../../../../types/workbench-web-pages';
import {
	resolveWebPageAddressInput,
	writeWebPageAddressInput,
} from '../../../../web-pages/web-page-address-input';
import { webPageKeyLabel } from '../../../../web-pages/web-page-shortcuts';
import { WorkbenchActionContextMenuContent } from '../../../workbench-action-context-menu-content/WorkbenchActionContextMenuContent';
import { WorkbenchActionDropdownMenuContent } from '../../../workbench-action-dropdown-menu-content/WorkbenchActionDropdownMenuContent';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { webPageMachineMenu } from '../../webPageMachineMenu';
import { useNarrowAddressBar } from './hooks/useNarrowAddressBar';
import styles from './WebPageAddressBar.module.css';

/** The commands the bar's own buttons run, by the name each button has. */
const BUTTON_LABELS = {
	back: webPageMessages.goBack,
	forward: webPageMessages.goForward,
	reload: webPageMessages.reload,
	stop: webPageMessages.stop,
} as const;

/** What the Panel that holds a page adds to the page's `⋯`. */
export interface WebPagePanelMenu {
	readonly entries: readonly WorkbenchActionMenuEntry[];
	/** Whether the row just chosen gave the keyboard to something, asked once as the menu closes. */
	readonly tookKeys: () => boolean;
}

/** How a menu the address field's end opens leaves the keyboard, as every menu of the bar does. */
export interface WebPageMenuLeaving {
	/** What takes the keyboard as the menu closes: `true` its button, `false` something else has it. */
	readonly finalFocus: () => HTMLElement | boolean;
	/** The pointer pressed the menu's button. */
	readonly onPointerDown: () => void;
}

interface WebPageAddressBarProps {
	/** Whether the address field takes the keyboard, as it does for a blank page that would. */
	readonly autoFocus: boolean;
	/** What the bar shows between the address field and `⋯`. */
	readonly buttons?: React.ReactNode;
	readonly contentId: string;
	/** The address the page opens at; none for a blank page. */
	readonly contentUrl: string | null;
	/** What the bar shows after `⋯`, at its end. */
	readonly end?: React.ReactNode;
	/** Counts the requests that take the person into the address field, as a page key's. */
	readonly focusRequest: number;
	readonly host: WorkbenchWebPageHost;
	/** The page's Change machine, where the Session changes its machine. */
	readonly machineMenu: WorkbenchActionMenuEntry | undefined;
	readonly mark: WorkbenchMachineMark | undefined;
	readonly onFind: () => void;
	/** Opens the page's Profile menu, as `⋯`'s Profile row does; absent where the Session has none. */
	readonly onProfileMenu: (() => void) | undefined;
	/** The rows of the page's Panel, which end `⋯`. */
	readonly panelMenu: WebPagePanelMenu | undefined;
	/** The page's Profile button with its menu, at the field's end after its machine. */
	readonly profileMenu: ((leaving: WebPageMenuLeaving) => React.ReactElement) | null;
	/** What the bar shows before Back, at its start. */
	readonly start?: React.ReactNode;
	readonly state: WorkbenchWebPageState | null;
	/** Whether the bar is a Panel's title bar, as tall as every Panel's and level with them. */
	readonly titleBar: boolean;
}

interface OpenedAddress {
	/** What the page said of itself last when it was opened. */
	readonly state: WorkbenchWebPageState | null;
	readonly url: string;
}

/**
 * A page's address bar, as a browser's toolbar: back, forward, and reload or stop while it loads,
 * the address it shows, which the person edits and opens with Enter, its machine, profile and zoom,
 * and the page's other commands under `⋯`, then its Panel's, which a right-click on the bar opens at
 * the pointer. A bar too narrow for all of it folds Back and Forward into `⋯`. A line runs along its
 * bottom while the page loads. Where the Session changes the page's machine, the machine's mark opens
 * the page's Change machine list, as `⋯` offers it after the address's own rows, and its Profile row
 * opens the Profile button's menu. While the page's debug connection is open, a mark before its machine
 * says so and opens a menu that closes it, as `⋯` offers after Developer Tools.
 */
export function WebPageAddressBar({
	autoFocus,
	buttons,
	contentId,
	contentUrl,
	end,
	focusRequest,
	host,
	machineMenu: machineEntry,
	mark,
	onFind,
	onProfileMenu,
	panelMenu,
	profileMenu,
	start,
	state,
	titleBar,
}: WebPageAddressBarProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { commands, pages, platform } = host;
	const bar = React.useRef<HTMLDivElement>(null);
	const narrow = useNarrowAddressBar(bar);
	const input = React.useRef<HTMLInputElement>(null);
	const menuTrigger = React.useRef<HTMLButtonElement>(null);
	/** Find's row gives the keyboard to the find bar, where the menu's closing leaves it. */
	const findChosen = React.useRef(false);
	/** Profile's row opens the Profile menu once this one has closed, which then has the keyboard. */
	const profileChosen = React.useRef(false);
	/** Whether the pointer opened the bar's open menu, rather than a key. */
	const menuPressed = React.useRef(false);
	/** Closing the debug connection from its mark leaves the keyboard on `⋯`, as the mark then goes. */
	const debugConnectionClosed = React.useRef(false);
	/** A press that focuses the field selects the whole address once released, as a browser's does. */
	const selectsOnRelease = React.useRef(false);
	/** What the person typed and has not opened or dropped; null shows the page's address. */
	const [draft, setDraft] = React.useState<string | null>(null);
	/** The address the person opened last, which stands until the page says anew where it is. */
	const [opened, setOpened] = React.useState<OpenedAddress | null>(null);
	/** Whether the person is in the field, which then holds the whole address to edit or copy. */
	const [editing, setEditing] = React.useState(false);
	const [invalid, setInvalid] = React.useState(false);
	const shownUrl =
		(opened !== null && opened.state === state ? opened.url : state?.url) ?? contentUrl ?? '';
	const loading = state?.loading === true;
	const zoomPercent = state?.zoomPercent ?? 100;
	React.useEffect(() => {
		if (focusRequest === 0) return;
		input.current?.focus();
		input.current?.select();
	}, [focusRequest]);
	React.useLayoutEffect(() => {
		if (editing) input.current?.select();
	}, [editing]);
	React.useEffect(() => {
		if (autoFocus) input.current?.focus();
	}, [autoFocus]);

	/**
	 * Gives the keyboard to the page, or to the field of a blank one. A press on the bar leaves it there,
	 * as one on any Panel's title bar leaves it to what the Panel shows; a key's leaves it on the button.
	 */
	const giveKeys = (): void => {
		if (shownUrl === '') {
			input.current?.focus();
			return;
		}
		// The control that had it lets go, so that nothing of the window counts as having it.
		const active = document.activeElement;
		if (active instanceof HTMLElement && bar.current?.contains(active)) active.blur();
		pages.focus(contentId);
	};
	const runFromButton = (command: WorkbenchWebPageCommand, event: React.MouseEvent): void => {
		commands.run(command, contentId, 'button');
		// A key's click has no detail.
		if (event.detail > 0) giveKeys();
	};

	const hintId = React.useId();
	const commandButton = (
		command: keyof typeof BUTTON_LABELS,
		icon: ProductIconName,
		enabled: boolean,
	): React.ReactNode => {
		const name = intl.formatMessage(BUTTON_LABELS[command]);
		const shortcut = webPageKeyLabel(command, platform);
		return (
			<Tooltip key={command}>
				<TooltipTrigger
					render={
						<Button
							aria-label={name}
							className={styles['command']}
							disabled={!enabled}
							size='icon-xs'
							variant='ghost'
							onClick={(event) => runFromButton(command, event)}
						/>
					}
				>
					<ProductIcon name={icon} />
				</TooltipTrigger>
				{/* Above the bar, since what covers the page makes it a still. */}
				<TooltipContent side='top'>
					{name}
					{shortcut === null ? null : <Kbd>{shortcut}</Kbd>}
				</TooltipContent>
			</Tooltip>
		);
	};

	const open = (): void => {
		const resolved = resolveWebPageAddressInput(draft ?? shownUrl);
		if (resolved.kind === 'empty') return;
		if (resolved.kind === 'invalid') {
			setInvalid(true);
			return;
		}
		setDraft(null);
		setInvalid(false);
		setOpened({ state, url: resolved.url });
		pages.navigate(contentId, { kind: 'open', url: resolved.url });
		input.current?.blur();
		pages.focus(contentId);
	};
	const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
		const plain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
		if (!plain || event.nativeEvent.isComposing) return;
		if (event.key === 'Enter') {
			event.preventDefault();
			open();
		} else if (event.key === 'Escape' && state !== null) {
			// Escape drops what was typed and gives the keyboard back to the page.
			event.preventDefault();
			setDraft(null);
			setInvalid(false);
			giveKeys();
		}
	};

	const machineMenu = webPageMachineMenu(machineEntry);
	const rowsOf = (names: readonly WorkbenchWebPageCommand[]): WorkbenchActionMenuCommand[] =>
		names.map((command) => commands.row(command, contentId, 'menu')).filter((row) => row !== null);
	const menuEntries = (): readonly WorkbenchActionMenuEntry[] => {
		const zoom = rowsOf(['zoom-in', 'zoom-out', 'actual-size']);
		const parts: readonly (readonly WorkbenchActionMenuEntry[])[] = [
			narrow ? rowsOf(['back', 'forward']) : [],
			[
				...commands.addressRows(contentId, 'menu'),
				...(machineEntry === undefined ? [] : [machineEntry]),
				...(onProfileMenu === undefined
					? []
					: [
							{
								icon: 'account',
								id: 'profile',
								kind: 'command',
								label: intl.formatMessage(webPageMessages.profileMenu),
								onSelect: () => {
									profileChosen.current = true;
								},
							} as const,
						]),
			],
			[
				{
					disabled: state === null,
					icon: 'search',
					id: 'find',
					kind: 'command',
					label: intl.formatMessage(webPageMessages.find),
					onSelect: () => {
						findChosen.current = true;
						onFind();
					},
					shortcut: webPageKeyLabel('find', platform) ?? undefined,
				},
				...(zoom.length === 0
					? []
					: [
							{
								groups: [{ commands: zoom, id: 'zoom-steps' }],
								icon: 'zoom-in',
								id: 'zoom',
								kind: 'submenu',
								label: intl.formatMessage(webPageMessages.zoom),
							} as const,
						]),
				...rowsOf(['devtools', 'close-debug-connection']),
			],
			panelMenu?.entries ?? [],
		];
		return parts
			.filter((part) => part.length > 0)
			.flatMap((part, index) =>
				index === 0 ? part : [{ id: `part-${index}`, kind: 'separator' } as const, ...part],
			);
	};

	const notePress = (): void => {
		menuPressed.current = true;
	};
	/**
	 * As a menu of the bar closes: gives the keyboard to the page where the pointer opened the menu, as
	 * a press on the bar's buttons does, and to `button`, else to the menu's own, where a key did.
	 */
	const leaveToPage = (button: HTMLElement | null = null): HTMLElement | boolean => {
		const pressed = menuPressed.current;
		menuPressed.current = false;
		// A dialog a row opened, as one that asks before the page closes, has it already.
		if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return false;
		if (!pressed) return button ?? true;
		giveKeys();
		return false;
	};
	/** As `⋯` closes: gives the keyboard to what the chosen row left it to. */
	const leaveMenu = (): HTMLElement | boolean => {
		// The Profile menu takes the keyboard from here, whenever this one lets go of it.
		if (profileChosen.current || panelMenu?.tookKeys() === true) return false;
		if (findChosen.current) {
			findChosen.current = false;
			return false;
		}
		return leaveToPage(menuTrigger.current);
	};
	const menuOpens = (shown: boolean): void => {
		if (shown) profileChosen.current = false;
	};
	const menuClosed = (shown: boolean): void => {
		if (!shown && profileChosen.current) onProfileMenu?.();
	};

	// The debug connection's mark, while it is open, which opens a menu that closes it.
	const closeDebugConnection =
		state?.debugConnection === true
			? commands.row('close-debug-connection', contentId, 'menu')
			: null;
	let debugConnectionItem: React.ReactNode = null;
	if (closeDebugConnection !== null) {
		const debugConnection = intl.formatMessage(webPageMessages.debugConnection);
		debugConnectionItem = (
			<DropdownMenu
				onOpenChange={(shown) => {
					if (shown) debugConnectionClosed.current = false;
				}}
			>
				<Tooltip>
					<DropdownMenuTrigger
						render={
							<TooltipTrigger
								render={
									<InputGroupButton
										aria-label={debugConnection}
										size='icon-xs'
										onPointerDown={notePress}
									/>
								}
							/>
						}
					>
						<ProductIcon name='plug' />
					</DropdownMenuTrigger>
					<TooltipContent side='top'>{debugConnection}</TooltipContent>
				</Tooltip>
				<WorkbenchActionDropdownMenuContent
					align='end'
					entries={[
						{
							...closeDebugConnection,
							onSelect: (event) => {
								debugConnectionClosed.current = true;
								closeDebugConnection.onSelect(event);
							},
						},
					]}
					finalFocus={() => leaveToPage(debugConnectionClosed.current ? menuTrigger.current : null)}
				/>
			</DropdownMenu>
		);
	}

	// The machine's mark, which opens the page's Change machine where the Session changes it.
	let markItem: React.ReactNode = null;
	if (mark !== undefined && machineMenu === null) {
		markItem = <WorkbenchMachineMarkText lineEnd mark={mark} />;
	} else if (mark !== undefined && machineMenu !== null) {
		markItem = (
			<DropdownMenu onOpenChange={(shown) => machineMenu.onOpenChange?.(shown)}>
				<Tooltip>
					<DropdownMenuTrigger
						render={
							<TooltipTrigger render={<InputGroupButton size='xs' onPointerDown={notePress} />} />
						}
					>
						<WorkbenchMachineMarkText lineEnd mark={mark} />
					</DropdownMenuTrigger>
					<TooltipContent side='top'>{machineMenu.label}</TooltipContent>
				</Tooltip>
				<WorkbenchActionDropdownMenuContent
					align='end'
					entries={machineMenu.entries}
					finalFocus={() => leaveToPage()}
				/>
			</DropdownMenu>
		);
	}
	const actualSize = intl.formatMessage(webPageMessages.actualSize);
	const actualSizeShortcut = webPageKeyLabel('actual-size', platform);
	const moreActions = intl.formatMessage(webPageMessages.moreActions);
	const addressHint = intl.formatMessage(webPageMessages.addressHint);
	const root = (
		<div
			className={styles['root']}
			data-slot='web-page-address-bar'
			data-title-bar={titleBar || undefined}
			ref={bar}
			onContextMenu={notePress}
		>
			{start}
			{narrow ? null : commandButton('back', 'arrow-left', state?.canGoBack === true)}
			{narrow ? null : commandButton('forward', 'arrow-right', state?.canGoForward === true)}
			{loading
				? commandButton('stop', 'close', true)
				: commandButton('reload', 'refresh', state !== null)}
			{/* In a Panel's title bar the field is as tall as the bar's buttons, so that it keeps the room
			    they keep to the sheet's edge above and to the bar's line below. */}
			<InputGroup className={styles['field']} size={titleBar ? 'xs' : 'sm'}>
				<InputGroupInput
					aria-describedby={invalid ? hintId : undefined}
					aria-invalid={invalid || undefined}
					aria-label={intl.formatMessage(webPageMessages.address)}
					autoComplete='off'
					className={styles['address']}
					placeholder={addressHint}
					ref={input}
					spellCheck={false}
					value={draft ?? (editing ? shownUrl : writeWebPageAddressInput(shownUrl))}
					onBlur={() => {
						setEditing(false);
						if (draft === shownUrl) setDraft(null);
					}}
					// A right-click on the text is about the text, not the page.
					onContextMenu={(event) => event.stopPropagation()}
					onChange={(event) => {
						setDraft(event.currentTarget.value);
						setInvalid(false);
					}}
					onFocus={() => setEditing(true)}
					onKeyDown={onKeyDown}
					onMouseUp={(event) => {
						if (!selectsOnRelease.current) return;
						selectsOnRelease.current = false;
						const field = event.currentTarget;
						if (field.selectionStart !== field.selectionEnd) return;
						event.preventDefault();
						field.select();
					}}
					onPointerDown={(event) => {
						selectsOnRelease.current =
							event.currentTarget.ownerDocument.activeElement !== event.currentTarget;
					}}
				/>
				{!invalid &&
				debugConnectionItem === null &&
				mark === undefined &&
				profileMenu === null &&
				zoomPercent === 100 ? null : (
					<InputGroupAddon align='inline-end' className={styles['end']}>
						{invalid ? (
							<span className={styles['hint']} id={hintId}>
								{addressHint}
							</span>
						) : null}
						{debugConnectionItem}
						{markItem}
						{profileMenu?.({ finalFocus: () => leaveToPage(), onPointerDown: notePress })}
						{zoomPercent === 100 ? null : (
							<Tooltip>
								<TooltipTrigger
									render={
										<InputGroupButton
											aria-label={actualSize}
											size='xs'
											onClick={(event) => runFromButton('actual-size', event)}
										/>
									}
								>
									{intl.formatNumber(zoomPercent / 100, { style: 'percent' })}
								</TooltipTrigger>
								<TooltipContent side='top'>
									{actualSize}
									{actualSizeShortcut === null ? null : <Kbd>{actualSizeShortcut}</Kbd>}
								</TooltipContent>
							</Tooltip>
						)}
					</InputGroupAddon>
				)}
			</InputGroup>
			{buttons}
			<DropdownMenu onOpenChange={menuOpens} onOpenChangeComplete={menuClosed}>
				<Tooltip>
					<DropdownMenuTrigger
						render={
							<TooltipTrigger
								render={
									<Button
										aria-label={moreActions}
										className={styles['command']}
										ref={menuTrigger}
										size='icon-xs'
										variant='ghost'
										onPointerDown={notePress}
									/>
								}
							/>
						}
					>
						<ProductIcon name='ellipsis' />
					</DropdownMenuTrigger>
					<TooltipContent side='top'>{moreActions}</TooltipContent>
				</Tooltip>
				<WorkbenchActionDropdownMenuContent
					align='end'
					entries={menuEntries()}
					finalFocus={leaveMenu}
				/>
			</DropdownMenu>
			{end}
			{loading ? (
				<div className={styles['progress']}>
					<ViewProgress label={intl.formatMessage(webPageMessages.loading)} />
				</div>
			) : null}
		</div>
	);
	return (
		<ContextMenu onOpenChange={menuOpens} onOpenChangeComplete={menuClosed}>
			<ContextMenuTrigger render={root} />
			<WorkbenchActionContextMenuContent entries={menuEntries()} finalFocus={leaveMenu} />
		</ContextMenu>
	);
}
