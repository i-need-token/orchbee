import type { DesktopTrayMessageId } from '../en-US';

export const deDEDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# Agent benötigt Aufmerksamkeit} other {# Agenten benötigen Aufmerksamkeit}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# Terminal läuft weiter.} other {# Terminals laufen weiter.}} Klicken Sie unten rechts auf das Orchbee-Symbol, um es wieder zu öffnen, oder klicken Sie mit der rechten Maustaste darauf, um alle Sitzungen zu stoppen und Orchbee zu beenden.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# Terminal läuft weiter.} other {# Terminals laufen weiter.}} Klicken Sie im Dock auf Orchbee, um es wieder zu öffnen, oder klicken Sie auf das Orchbee-Symbol in der Menüleiste, um alle Sitzungen zu stoppen und Orchbee zu beenden.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# Terminal läuft weiter.} other {# Terminals laufen weiter.}} Öffnen Sie Orchbee erneut, um dorthin zurückzukehren, oder verwenden Sie das Orchbee-Symbol im Panel, um alle Sitzungen zu stoppen und Orchbee zu beenden.',
	'desktop.tray.notice.title': '{application} läuft im Hintergrund weiter',
	'desktop.tray.open': 'Orchbee öffnen',
	'desktop.tray.quitAll': 'Alle Sitzungen stoppen und beenden…',
	'desktop.tray.quitAll.cancel': 'Abbrechen',
	'desktop.tray.quitAll.confirm': 'Alle stoppen und beenden',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {Es laufen keine Terminals} one {# Terminal wird gestoppt} other {# Terminals werden gestoppt}}{agents, plural, =0 {.} one {, darunter # arbeitender Agent.} other {, darunter # arbeitende Agenten.}} Layout und Arbeitsverzeichnisse bleiben erhalten, Bildschirminhalte und die laufende Arbeit der Agenten nicht.',
	'desktop.tray.quitAll.failure.busy': 'Diese Sitzung wird bereits gestoppt.',
	'desktop.tray.quitAll.failure.close': 'Schließen',
	'desktop.tray.quitAll.failure.notSent':
		'Die Sitzung war nicht erreichbar und wurde daher nicht gestoppt.',
	'desktop.tray.quitAll.failure.refused': 'Die Sitzung hat das Stoppen abgelehnt und läuft weiter.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'Nicht alle Sitzungen konnten gestoppt werden',
	'desktop.tray.quitAll.failure.stopFailed':
		'Die Sitzung hat mit dem Stoppen begonnen, konnte es aber nicht abschließen. Einige Terminals laufen möglicherweise noch.',
	'desktop.tray.quitAll.failure.title': 'Die Sitzung konnte nicht gestoppt werden',
	'desktop.tray.quitAll.failure.unconfirmed':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'desktop.tray.quitAll.failure.unmanaged': 'Diese Sitzung kann nicht aus Orchbee gestoppt werden.',
	'desktop.tray.quitAll.stopping': 'Alle Sitzungen werden gestoppt…',
	'desktop.tray.quitAll.title': 'Alle Sitzungen stoppen und Orchbee beenden?',
	'desktop.tray.quitKeepRunning': 'Orchbee beenden',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
