import { defineMessages } from 'react-intl';

import { enUSDesktopTrayMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSDesktopTrayMessages);

export const desktopTrayMessages = defineMessages({
	agent: message(
		'desktop.tray.agent',
		'Clickable tray item that opens one Agent. {name} includes its provider and any title. {status} is its attention or failure state.',
	),
	attentionCount: message(
		'desktop.tray.attentionCount',
		'Status in the tray tooltip. {count} is the number of Agents in the tray menu waiting for attention or in error.',
	),
	noticeBody: message(
		'desktop.tray.notice.body',
		'Body of the one-time Windows notification shown when closing the window leaves Orchbee running in the notification area, whose icon holds Stop All Sessions and Quit in its right-click menu. {terminals} is the number of terminals still running.',
	),
	noticeMenuBarBody: message(
		'desktop.tray.notice.menuBarBody',
		'Body of the one-time macOS notification shown when closing the window leaves Orchbee running in the Dock, whose menu-bar icon holds Stop All Sessions and Quit. {terminals} is the number of terminals still running. Use the platform terms for the Dock and the menu bar.',
	),
	noticePanelBody: message(
		'desktop.tray.notice.panelBody',
		'Body of the one-time Linux notification shown when closing the window leaves Orchbee running in the background. Opening Orchbee again from the applications returns to the window, and its panel icon, which not every desktop shows, holds Stop All Sessions and Quit. {terminals} is the number of terminals still running.',
	),
	noticeTitle: message(
		'desktop.tray.notice.title',
		'Title of the one-time notification, on Windows, macOS and Linux. {application} is the application name, such as Orchbee or Orchbee Test.',
	),
	open: message(
		'desktop.tray.open',
		'Menu item of the Windows notification-area icon, the macOS menu-bar icon and the Linux panel icon, always offered, and of the macOS Window menu while no window shows, that shows and focuses the window, or opens one.',
	),
	quitAll: message(
		'desktop.tray.quitAll',
		'Menu item of the Windows notification-area icon, the macOS menu-bar icon, the Linux panel icon, and the macOS application menu, just above the quit, and the button a terminal shows once Orchbee cannot reconnect to it, that asks to stop every Session on this computer, ending all their terminals and Agents, and then quit Orchbee. The ellipsis marks that a confirmation follows.',
	),
	quitAllCancel: message(
		'desktop.tray.quitAll.cancel',
		'Button of the Stop All Sessions and Quit confirmation that leaves everything running; it has the focus and answers Esc.',
	),
	quitAllConfirm: message(
		'desktop.tray.quitAll.confirm',
		'Button of the Stop All Sessions and Quit confirmation that stops every Session, with all their terminals, and quits Orchbee.',
	),
	quitAllDetail: message(
		'desktop.tray.quitAll.detail',
		'Body of the Stop All Sessions and Quit confirmation. {terminals} is the number of running terminals that stop, in every Session; {agents} is how many Agents are working in them.',
	),
	quitAllFailureBusy: message(
		'desktop.tray.quitAll.failure.busy',
		'Why Stop All Sessions and Quit left a Session running: another stop of the same Session is already under way.',
	),
	quitAllFailureClose: message(
		'desktop.tray.quitAll.failure.close',
		'Button that dismisses the Stop All Sessions and Quit failure report.',
	),
	quitAllFailureNotSent: message(
		'desktop.tray.quitAll.failure.notSent',
		'Why Stop All Sessions and Quit left a Session running: Orchbee could not reach the Session, so it was not asked to stop.',
	),
	quitAllFailureRefused: message(
		'desktop.tray.quitAll.failure.refused',
		'Why Stop All Sessions and Quit left a Session running: the Session declined the stop.',
	),
	quitAllFailureSession: message(
		'desktop.tray.quitAll.failure.session',
		'One line of the Stop All Sessions and Quit failure report, when it stopped two or more Sessions, for each Session that did not stop. {session} is its display name; {reason} is one of the failure sentences.',
	),
	quitAllFailureSessionsTitle: message(
		'desktop.tray.quitAll.failure.sessionsTitle',
		'Title of the report shown in the reopened window when Stop All Sessions and Quit stopped two or more Sessions and could not stop one or more of them; the report lists each with why.',
	),
	quitAllFailureStopFailed: message(
		'desktop.tray.quitAll.failure.stopFailed',
		'Why Stop All Sessions and Quit did not quit: a Session began stopping but its stop failed.',
	),
	quitAllFailureTitle: message(
		'desktop.tray.quitAll.failure.title',
		'Title of the report shown in the reopened window when Stop All Sessions and Quit could not stop the one Session it stops.',
	),
	quitAllFailureUnconfirmed: message(
		'desktop.tray.quitAll.failure.unconfirmed',
		'Why Stop All Sessions and Quit did not quit: a Session was asked to stop, but its completion could not be confirmed in time.',
	),
	quitAllFailureUnmanaged: message(
		'desktop.tray.quitAll.failure.unmanaged',
		'Why Stop All Sessions and Quit left a Session running: this Session was not started in a way that lets this Orchbee stop it.',
	),
	quitAllStopping: message(
		'desktop.tray.quitAll.stopping',
		'First, inert line of the menu of the Windows notification-area icon, the macOS menu-bar icon or the Linux panel icon, and the tooltip status, while Stop All Sessions and Quit stops every Session.',
	),
	quitAllTitle: message(
		'desktop.tray.quitAll.title',
		'Main instruction of the Stop All Sessions and Quit confirmation dialog.',
	),
	quitKeepRunning: message(
		'desktop.tray.quitKeepRunning',
		'Last menu item of the Windows notification-area icon, the macOS menu-bar icon and the Linux panel icon, just below Stop All Sessions and Quit: Orchbee quits while its Sessions, with their terminals and Agents, keep running in the background.',
	),
	statusSession: message(
		'desktop.tray.status.session',
		'The tray tooltip status while two or more Sessions exist: {session} is the label of the Session the window shows and {status} is the Agent count text.',
	),
	tooltip: message(
		'desktop.tray.tooltip',
		'Tooltip of the Windows notification-area icon, the macOS menu-bar icon and the Linux panel icon. {application} is the application name; {status} is the status line.',
	),
});
