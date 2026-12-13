export const enUSDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# Agent needs attention} other {# Agents need attention}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# terminal keeps working.} other {# terminals keep working.}} Click the Orchbee icon at the lower right to reopen it, or right-click it to stop all Sessions and quit.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# terminal keeps working.} other {# terminals keep working.}} Click Orchbee in the Dock to reopen it, or click the Orchbee icon in the menu bar to stop all Sessions and quit.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# terminal keeps working.} other {# terminals keep working.}} Open Orchbee again to return to it, or use the Orchbee icon in the panel to stop all Sessions and quit.',
	'desktop.tray.notice.title': '{application} is still running in the background',
	'desktop.tray.open': 'Open Orchbee',
	'desktop.tray.quitAll': 'Stop All Sessions and Quit…',
	'desktop.tray.quitAll.cancel': 'Cancel',
	'desktop.tray.quitAll.confirm': 'Stop All and Quit',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {No terminals are running} one {# terminal will stop} other {# terminals will stop}}{agents, plural, =0 {.} one {, including # working Agent.} other {, including # working Agents.}} The layout and working directories are kept; screen contents and the Agents’ work in progress are not.',
	'desktop.tray.quitAll.failure.busy': 'Another stop of this Session is already under way.',
	'desktop.tray.quitAll.failure.close': 'Close',
	'desktop.tray.quitAll.failure.notSent': "Couldn't reach the Session, so it wasn't stopped.",
	'desktop.tray.quitAll.failure.refused': 'The Session declined the stop and keeps running.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': "Couldn't stop all Sessions",
	'desktop.tray.quitAll.failure.stopFailed':
		"The Session started stopping but couldn't finish, so some terminals may still be running.",
	'desktop.tray.quitAll.failure.title': "Couldn't stop the Session",
	'desktop.tray.quitAll.failure.unconfirmed': 'Not sure it finished. Check, then try again.',
	'desktop.tray.quitAll.failure.unmanaged': 'This Session can’t be stopped from Orchbee.',
	'desktop.tray.quitAll.stopping': 'Stopping all Sessions…',
	'desktop.tray.quitAll.title': 'Stop all Sessions and quit Orchbee?',
	'desktop.tray.quitKeepRunning': 'Quit Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const;

export type DesktopTrayMessageId = keyof typeof enUSDesktopTrayMessages;
