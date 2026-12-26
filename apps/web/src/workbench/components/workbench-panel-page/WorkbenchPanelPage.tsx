import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import {
	webPageAddress,
	type PanelWebContent,
	type PanelWebProfile,
} from '../workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchActionMenuEntry } from '../../types/workbench-action-menu';
import type { WorkbenchMachineMark } from '../../types/workbench-other-machines';
import type {
	WorkbenchWebPageHost,
	WorkbenchWebPageSlotRegistration,
} from '../../types/workbench-web-pages';
import { matchWebPageKey } from '../../web-pages/web-page-shortcuts';
import {
	WebPageAddressBar,
	type WebPageMenuLeaving,
	type WebPagePanelMenu,
} from './components/web-page-address-bar/WebPageAddressBar';
import { WebPageDialog } from './components/web-page-dialog/WebPageDialog';
import { WebPageDownloads } from './components/web-page-downloads/WebPageDownloads';
import { WebPageFindBar } from './components/web-page-find-bar/WebPageFindBar';
import { WebPagePermissionBar } from './components/web-page-permission-bar/WebPagePermissionBar';
import { WebPagePick } from './components/web-page-pick/WebPagePick';
import { WebPagePopupHeader } from './components/web-page-popup-header/WebPagePopupHeader';
import { WebPageProfileMenu } from './components/web-page-profile-menu/WebPageProfileMenu';
import { WebPageSandboxWarning } from './components/web-page-sandbox-warning/WebPageSandboxWarning';
import { WebPageStateCard } from './components/web-page-state-card/WebPageStateCard';
import { WebPageStill } from './components/web-page-still/WebPageStill';
import { describeWebPageSite } from './describeWebPageSite';
import styles from './WorkbenchPanelPage.module.css';

interface WorkbenchPanelPageProps {
	/** Whether the page takes the keyboard, as the focused Panel's content of the shown Tab does. */
	readonly autoFocus: boolean;
	/** What the address bar shows between Pick Element and `⋯`, as the Peek's buttons. */
	readonly buttons?: React.ReactNode;
	readonly content: Pick<PanelWebContent, 'contentId' | 'machine' | 'title' | 'url'>;
	/** Whether the Panel draws over its body, as its drop zone and Move to menu do. */
	readonly covered: boolean;
	/** What the address bar shows after `⋯`, as the Peek's Close button. */
	readonly end?: React.ReactNode;
	readonly host: WorkbenchWebPageHost;
	/** The page's Change machine, where the Session changes its machine. */
	readonly machineMenu: WorkbenchActionMenuEntry | undefined;
	/** The machine mark of the page's address bar; absent where it names no machine. */
	readonly mark: WorkbenchMachineMark | undefined;
	/** What the page's place offers while it has no address yet. */
	readonly offer?: React.ReactNode;
	/** Closes the page, as its card's Close button does. */
	readonly onClose: () => void;
	/** The page took the keyboard, as a press in it does, which reaches no element of the window. */
	readonly onFocused: () => void;
	/** The rows of the Panel that holds the page, which its `⋯` ends with; absent for the Peek's. */
	readonly panelMenu?: WebPagePanelMenu | undefined;
	/** The page's profile, which its Profile button shows; absent for a page that has no button. */
	readonly profile: PanelWebProfile | undefined;
	/** Whether the Panel shows its Tab, which a Tab being replaced does not. */
	readonly shown: boolean;
	/** What the address bar shows before Back, as the page's grip. */
	readonly start?: React.ReactNode;
	/** Whether the address bar is a Panel's title bar. */
	readonly titleBar?: boolean;
}

interface FindState {
	readonly matchCase: boolean;
	readonly open: boolean;
	/** Counts the requests that take the person into the find field. */
	readonly request: number;
	readonly text: string;
}

const CLOSED_FIND: FindState = { matchCase: false, open: false, request: 0, text: '' };

/** The buttons beside a page that go once pressed, with the dialog, line or popup they answer. */
const ANSWERS = [
	'[data-slot="web-page-dialog"] button',
	'[data-slot="web-page-downloads"] button',
	'[data-slot="web-page-permission-bar"] button',
	'[data-slot="web-page-popup-header"] button',
	'[data-slot="web-page-sandbox-warning"] button',
].join(', ');

/**
 * The body of a Panel that shows a web page Desktop runs: its address bar, its find bar while open,
 * what it asks the person and what it downloads, over the place Desktop lays the page in. Where the
 * page does not show itself, the place shows what it shows instead: its card, the header of its
 * popup, its still while something of the window covers it, or its title and address until the
 * still arrives; a page without an address shows what it can open. A JavaScript dialog of the page shows over its still, which Desktop shows meanwhile.
 */
export function WorkbenchPanelPage({
	autoFocus,
	buttons,
	content,
	covered,
	end,
	host,
	machineMenu,
	mark,
	offer,
	onClose,
	onFocused: onPageFocused,
	panelMenu,
	profile,
	shown,
	start,
	titleBar = false,
}: WorkbenchPanelPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { contentId } = content;
	const { pages } = host;
	const state = React.useSyncExternalStore(
		pages.subscribe,
		() => pages.getSnapshot().pages.get(contentId) ?? null,
	);
	const still = React.useSyncExternalStore(
		pages.subscribe,
		() => pages.getSnapshot().stills.get(contentId) ?? null,
	);
	const isCovered = React.useSyncExternalStore(host.subscribeCovered, () =>
		host.isCovered(contentId),
	);
	const stand = React.useSyncExternalStore(host.subscribeCovered, () => host.standsAt(contentId));
	const [root, setRoot] = React.useState<HTMLDivElement | null>(null);
	const [slot, setSlot] = React.useState<HTMLDivElement | null>(null);
	const stageReference = React.useRef<HTMLDivElement>(null);
	const [popupHeader, setPopupHeader] = React.useState<HTMLDivElement | null>(null);
	const [find, setFind] = React.useState(CLOSED_FIND);
	const [addressRequest, setAddressRequest] = React.useState(0);
	const [profileMenuOpen, setProfileMenuOpen] = React.useState(false);
	const registration = React.useRef<WorkbenchWebPageSlotRegistration | null>(null);
	const url = state?.url ?? content.url;
	// The machine names a site only for a page whose `localhost` is not this computer's.
	const machine = content.machine === 'local' ? undefined : mark?.name;

	const onCommand = useMemoizedFn((command: 'find' | 'focus-address') => {
		if (command === 'focus-address') {
			setAddressRequest((request) => request + 1);
			return;
		}
		// Find opens with what it last looked for, which it looks for again.
		if (!find.open && find.text !== '') {
			pages.find(contentId, {
				forward: true,
				matchCase: find.matchCase,
				next: false,
				text: find.text,
			});
		}
		setFind((before) => ({ ...before, open: true, request: before.request + 1 }));
	});
	const onFocused = useMemoizedFn(() => onPageFocused());
	// A blank page leaves the keyboard to its address field.
	const blank = url === null;
	const onKeysGiven = useMemoizedFn(() => {
		if (blank) setAddressRequest((request) => request + 1);
		else if (root !== null) host.focus(contentId, root);
	});
	React.useEffect(() => {
		const next = host.register(contentId, { onCommand, onFocused, onKeysGiven });
		registration.current = next;
		return () => {
			next.dispose();
			if (registration.current === next) registration.current = null;
		};
	}, [contentId, host, onCommand, onFocused, onKeysGiven]);
	React.useEffect(() => {
		registration.current?.place(
			shown && slot !== null ? { covered, element: slot, popupHeader } : null,
		);
	}, [contentId, covered, host, popupHeader, shown, slot]);
	// The keys may go elsewhere while the page still waits for them, as they go to the Agent a picked
	// element is sent to; the page then leaves them there.
	React.useEffect(() => {
		if (!autoFocus || blank || root === null) return undefined;
		if (root.contains(root.ownerDocument.activeElement)) return undefined;
		return host.focus(contentId, root);
	}, [autoFocus, blank, contentId, host, root]);

	const popup = state?.popup ?? null;
	// A popup shows its own card below its header; the page's card shows over its whole place.
	const card = popup === null ? (state?.card ?? null) : popup.card;
	const showsPage = state !== null && card === null;
	// The page's place takes the window's focus from its card, at a press that loads the page again and
	// when the card leaves, and the page takes the keyboard from its place once it shows there, as a
	// browser's page keeps it through its error page. A person who went elsewhere took it off the place.
	// A Panel that closes has lost its place before its card leaves, so it takes no focus then.
	const holdFocus = useMemoizedFn(() => {
		const stage = stageReference.current;
		if (stage?.contains(stage.ownerDocument.activeElement) === true) {
			stage.focus({ preventScroll: true });
		}
	});
	const passFocusOn = useMemoizedFn(() => {
		const stage = stageReference.current;
		if (!showsPage || root === null || stage === null) return;
		if (stage.ownerDocument.activeElement !== stage) return;
		stage.blur();
		host.focus(contentId, root);
	});
	React.useEffect(passFocusOn, [passFocusOn, showsPage]);

	// The page's keys work from its bars too, as a browser's do from its toolbar; the window's listener
	// leaves them to the page there.
	const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
		if (event.defaultPrevented || event.nativeEvent.isComposing) return;
		const command = matchWebPageKey(event.nativeEvent, host.platform);
		if (command === null) return;
		if (command === 'close') host.closeByKey(contentId);
		else if (command === 'find' || command === 'focus-address') onCommand(command);
		else if (!host.commands.run(command, contentId, 'keyboard')) return;
		event.preventDefault();
		event.stopPropagation();
	};

	// A press beside the page leaves it the keyboard unless something there takes it, as one on any
	// Panel's title bar leaves it to what the Panel shows. A button that answers lets go of it first:
	// it goes once pressed, and the keyboard would go with it.
	const onClick = (event: React.MouseEvent<HTMLDivElement>): void => {
		const { target } = event;
		if (root === null || !(target instanceof Element) || !root.contains(target)) return;
		const { activeElement } = root.ownerDocument;
		if (target.closest(ANSWERS) !== null) {
			if (activeElement instanceof HTMLElement) activeElement.blur();
		} else if (root.contains(activeElement)) return;
		host.focus(contentId, root);
	};

	// Desktop lays nothing over a page without an address, whose place is the window's own to fill.
	const offers = blank && showsPage && popup === null;
	const shownStill = card === null ? still : null;
	const placeholder = isCovered && card === null && still === null && !offers;
	// A still under picture-in-picture looks like the page, so what reaches for the page there brings it
	// back, and a press gives it the keyboard as one in the page would.
	const makeRoom = useMemoizedFn(() => host.makeRoom(contentId));
	const pressStill = useMemoizedFn(() => {
		makeRoom();
		if (root !== null) host.focus(contentId, root);
	});
	const stillView =
		shownStill === null && !placeholder ? null : (
			<WebPageStill
				address={url === null ? '' : webPageAddress(url)}
				contentId={contentId}
				pages={pages}
				stand={stand}
				still={shownStill}
				title={(state?.title ?? content.title).trim()}
				onPress={pressStill}
				onWheel={makeRoom}
			/>
		);
	// Without a popup the place below its header is the whole one, where a dialog then stays the same
	// one as the still arrives under it.
	const stillBelowHeader = popup === null || shownStill === null || shownStill.popupId !== null;
	const dialog = state?.dialog ?? null;
	// What shows on top, which a dialog is of: the popup, else the page.
	const pageTitle = (popup?.title ?? state?.title ?? content.title).trim();
	const pageAddress = popup !== null || url === null ? '' : webPageAddress(url);
	// Over the still, wherever it is drawn; a new dialog starts afresh.
	const dialogView =
		dialog === null ? null : (
			<WebPageDialog
				dialog={dialog}
				key={dialog.dialogId}
				page={
					pageTitle || pageAddress || intl.formatMessage(webPageMessages.leaveUnnamed, { count: 1 })
				}
				site={dialog.origin === null ? null : describeWebPageSite(intl, dialog.origin, machine)}
				onAnswer={(accept) => pages.answerDialog(contentId, dialog.dialogId, accept)}
			/>
		);
	const { profiles } = host;
	const profileMenu =
		profiles === undefined || profile === undefined
			? null
			: (leaving: WebPageMenuLeaving) => (
					<WebPageProfileMenu
						contentId={contentId}
						leaving={leaving}
						open={profileMenuOpen}
						profile={profile}
						profiles={profiles}
						onOpenChange={setProfileMenuOpen}
					/>
				);
	return (
		<div
			className={styles['root']}
			data-slot='workbench-panel-page'
			ref={setRoot}
			onClick={onClick}
			onKeyDown={onKeyDown}
		>
			<WebPageAddressBar
				autoFocus={autoFocus && blank}
				buttons={
					<>
						<WebPagePick
							contentId={contentId}
							enabled={state !== null && card === null && popup === null}
							host={host}
							picking={state?.picking === true}
							shown={shown}
						/>
						{buttons}
					</>
				}
				contentId={contentId}
				contentUrl={content.url}
				end={end}
				focusRequest={addressRequest}
				host={host}
				mark={mark}
				machineMenu={machineMenu}
				panelMenu={panelMenu}
				profileMenu={profileMenu}
				start={start}
				state={state}
				titleBar={titleBar}
				onFind={() => onCommand('find')}
				onProfileMenu={profileMenu === null ? undefined : () => setProfileMenuOpen(true)}
			/>
			{host.sandboxWarning ? (
				<WebPageSandboxWarning onDismiss={host.dismissSandboxWarning} />
			) : null}
			{find.open ? (
				<WebPageFindBar
					contentId={contentId}
					focusRequest={find.request}
					matchCase={find.matchCase}
					pages={pages}
					platform={host.platform}
					text={find.text}
					onClose={() => setFind((before) => ({ ...before, open: false }))}
					onMatchCaseChange={(matchCase) => setFind((before) => ({ ...before, matchCase }))}
					onTextChange={(text) => setFind((before) => ({ ...before, text }))}
				/>
			) : null}
			{state === null || state.permissionPrompts.length === 0 ? null : (
				<WebPagePermissionBar
					contentId={contentId}
					machine={machine}
					pages={pages}
					prompts={state.permissionPrompts}
				/>
			)}
			{state === null || state.downloads.length === 0 ? null : (
				<WebPageDownloads downloads={state.downloads} pages={pages} system={host.system} />
			)}
			<div className={styles['slot']} data-slot='workbench-panel-page-slot' ref={setSlot}>
				{popup === null ? null : (
					<WebPagePopupHeader
						headerRef={setPopupHeader}
						popup={popup}
						site={popup.origin === null ? '' : describeWebPageSite(intl, popup.origin, machine)}
						onClose={() => pages.closePopup(contentId, popup.popupId)}
					/>
				)}
				{/* A dialog that opened over the card gives the focus back here, where the page may show by
				    then. */}
				<div className={styles['stage']} ref={stageReference} tabIndex={-1} onFocus={passFocusOn}>
					{card === null ? null : (
						<WebPageStateCard
							card={card}
							contentId={contentId}
							holdFocus={holdFocus}
							host={host}
							machine={machine}
							machineId={content.machine}
							machineMenu={machineMenu}
							popup={popup !== null}
							url={url}
							onClosePage={onClose}
						/>
					)}
					{offers ? offer : null}
					{stillBelowHeader ? stillView : null}
					{stillBelowHeader ? dialogView : null}
				</div>
				{stillBelowHeader ? null : stillView}
				{stillBelowHeader ? null : dialogView}
			</div>
		</div>
	);
}
