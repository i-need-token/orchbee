import type { AgentConversationNavigationMessageId } from '../en-US';

export const deDEAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action} ({reason})',
	'agentConversationNavigation.announce.error': 'Fehler: {text}',
	'agentConversationNavigation.announce.turnEnded': 'Der Durchlauf ist beendet',
	'agentConversationNavigation.backToPlace': 'Zurück zur vorherigen Stelle',
	'agentConversationNavigation.conversation.continue': 'Diese Unterhaltung fortsetzen',
	'agentConversationNavigation.conversation.continueFailed':
		'Diese Unterhaltung wurde nicht fortgesetzt',
	'agentConversationNavigation.conversation.copyFailed':
		'Diese Unterhaltung konnte nicht kopiert werden',
	'agentConversationNavigation.conversation.earlier': 'Frühere Unterhaltung öffnen',
	'agentConversationNavigation.conversation.gone': 'Sie wurde möglicherweise gelöscht',
	'agentConversationNavigation.conversation.new': 'Neue Unterhaltung',
	'agentConversationNavigation.conversation.newFailed': 'Keine neue Unterhaltung gestartet',
	'agentConversationNavigation.conversation.openAgain': '{agent} erneut öffnen',
	'agentConversationNavigation.conversation.openAgainFailed': '{agent} wurde nicht geöffnet',
	'agentConversationNavigation.conversation.previous': 'Zur vorherigen Unterhaltung zurückkehren',
	'agentConversationNavigation.conversation.previousFailed':
		'Zur vorherigen Unterhaltung konnte nicht zurückgekehrt werden',
	'agentConversationNavigation.conversation.resumeFailed': 'Die Unterhaltung wurde nicht geöffnet',
	'agentConversationNavigation.earlier.all': 'Alle anzeigen',
	'agentConversationNavigation.earlier.current': 'Aktuell',
	'agentConversationNavigation.earlier.failed':
		'Frühere Unterhaltungen konnten nicht aufgelistet werden',
	'agentConversationNavigation.earlier.group.month': 'Letzte 30 Tage',
	'agentConversationNavigation.earlier.group.older': 'Älter',
	'agentConversationNavigation.earlier.group.today': 'Heute',
	'agentConversationNavigation.earlier.group.week': 'Letzte 7 Tage',
	'agentConversationNavigation.earlier.group.yesterday': 'Gestern',
	'agentConversationNavigation.earlier.inTab': 'In neuem Tab öffnen',
	'agentConversationNavigation.earlier.inTab.command':
		'Ein Befehl läuft noch, daher öffnet sich die Unterhaltung in einem neuen Tab',
	'agentConversationNavigation.earlier.inTab.queue':
		'Nachrichten warten noch, daher öffnet sich die Unterhaltung in einem neuen Tab',
	'agentConversationNavigation.earlier.inTab.starting':
		'{agent} startet noch, daher öffnet sich die Unterhaltung in einem neuen Tab',
	'agentConversationNavigation.earlier.inTab.subagents':
		'Subagenten arbeiten noch, daher öffnet sich die Unterhaltung in einem neuen Tab',
	'agentConversationNavigation.earlier.inTab.turn':
		'Der Durchlauf läuft noch, daher öffnet sich die Unterhaltung in einem neuen Tab',
	'agentConversationNavigation.earlier.label': 'Frühere Unterhaltungen',
	'agentConversationNavigation.earlier.lastActive': 'Zuletzt aktiv {ago} ({time})',
	'agentConversationNavigation.earlier.loading': 'Frühere Unterhaltungen werden aufgelistet…',
	'agentConversationNavigation.earlier.manage': 'Unterhaltungen verwalten…',
	'agentConversationNavigation.earlier.manageFailed':
		'Die Liste der Unterhaltungen konnte nicht geöffnet werden',
	'agentConversationNavigation.earlier.menu': 'Frühere Unterhaltung öffnen…',
	'agentConversationNavigation.earlier.noMatch': 'Keine passenden Unterhaltungen',
	'agentConversationNavigation.earlier.none': 'Keine früheren Unterhaltungen in diesem Ordner',
	'agentConversationNavigation.earlier.older': 'Ältere Unterhaltungen werden nicht aufgeführt',
	'agentConversationNavigation.earlier.open': 'Geöffnet',
	'agentConversationNavigation.earlier.openOutside': 'Außerhalb von Orchbee geöffnet',
	'agentConversationNavigation.earlier.search': 'Unterhaltungen durchsuchen',
	'agentConversationNavigation.earlier.untitled': 'Unbenannte Unterhaltung',
	'agentConversationNavigation.earlier.you': 'Sie: {text}',
	'agentConversationNavigation.elsewhere.copy': 'In Kopie fortsetzen',
	'agentConversationNavigation.elsewhere.outside':
		'Diese Unterhaltung ist auch außerhalb von Orchbee geöffnet. {agent} dort erfährt nicht, was Sie hier senden.',
	'agentConversationNavigation.elsewhere.show': 'Zu diesem Tab wechseln',
	'agentConversationNavigation.elsewhere.tab':
		'Diese Unterhaltung ist auch in einem anderen Tab geöffnet. {agent} dort erfährt nicht, was Sie hier senden.',
	'agentConversationNavigation.file.copyPath': 'Pfad kopieren',
	'agentConversationNavigation.file.open': 'Öffnen',
	'agentConversationNavigation.file.reveal': 'In Dateileiste anzeigen',
	'agentConversationNavigation.find': 'Suchen',
	'agentConversationNavigation.find.close': 'Schließen',
	'agentConversationNavigation.find.label': 'In Unterhaltung suchen',
	'agentConversationNavigation.find.next': 'Nächste Übereinstimmung',
	'agentConversationNavigation.find.none': 'Keine Ergebnisse',
	'agentConversationNavigation.find.outputs': 'Auch Ausgaben und Überlegungen durchsuchen',
	'agentConversationNavigation.find.position': '{index} von {total}',
	'agentConversationNavigation.find.previous': 'Vorherige Übereinstimmung',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {Wird gesucht…} one {bisher #…} other {bisher #…}}',
	'agentConversationNavigation.message.next': 'Ihre nächste Nachricht',
	'agentConversationNavigation.message.previous': 'Ihre vorherige Nachricht',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'Pull Request',
	'agentConversationNavigation.start.title': 'Was soll {agent} in {folder} tun?',
	'agentConversationNavigation.start.titleNoFolder': 'Was soll {agent} tun?',
	'agentConversationNavigation.start.worktreeOf': 'einem neuen Worktree von {folder}',
	'agentConversationNavigation.statusLine': 'Statuszeile',
	'agentConversationNavigation.statusLine.copy': 'Kopieren',
	'agentConversationNavigation.statusLine.hide': 'Statuszeile ausblenden',
	'agentConversationNavigation.step.running': 'Läuft',
	'agentConversationNavigation.switch.afterCommand':
		'Ein Wechsel der Unterhaltung ist erst möglich, wenn der laufende Befehl beendet ist',
	'agentConversationNavigation.switch.afterQueue':
		'Ein Wechsel der Unterhaltung ist erst möglich, wenn die Nachrichten in der Warteschlange gesendet sind',
	'agentConversationNavigation.switch.afterSubagents':
		'Ein Wechsel der Unterhaltung ist erst möglich, wenn die Subagenten fertig sind',
	'agentConversationNavigation.switch.afterTurn':
		'Ein Wechsel der Unterhaltung ist erst möglich, wenn dieser Durchlauf beendet ist',
	'agentConversationNavigation.switch.alreadyNew': 'Diese Unterhaltung ist bereits neu',
	'agentConversationNavigation.switch.underWay': 'Unterhaltung wird gewechselt…',
	'agentConversationNavigation.unopened.busy':
		'Orchbee ist beschäftigt. Öffnen Sie die Unterhaltung gleich noch einmal',
	'agentConversationNavigation.unopened.failed':
		'Orchbee konnte {agent} in diesem Ordner nicht starten. Prüfen Sie, ob der Ordner noch vorhanden ist, und öffnen Sie dann die Unterhaltung erneut',
	'agentConversationNavigation.unopened.notSent':
		'Orchbee hat die Verbindung verloren. Öffnen Sie die Unterhaltung erneut, sobald sie wieder besteht',
	'agentConversationNavigation.unopened.terminalTooOld':
		'Im Hintergrund läuft noch ein älteres Orchbee, daher konnte {agent} nicht gestartet werden. Starten Sie Orchbee neu und öffnen Sie dann die Unterhaltung erneut',
	'agentConversationNavigation.unopened.unavailable':
		'Orchbee kann {agent} gerade nicht starten. Öffnen Sie die Unterhaltung gleich noch einmal',
	'agentConversationNavigation.unopened.unknown':
		'Orchbee hat beim Starten von {agent} die Verbindung verloren. Falls {agent} nicht startet, öffnen Sie die Unterhaltung erneut',
	'agentConversationNavigation.unopened.unsupportedShell':
		'{agent} kann nicht mit Ihrem Standardstartprofil gestartet werden. Wählen Sie unter {place} bei einem Profil für PowerShell, zsh, bash oder fish 3.1+ „{button}“ und öffnen Sie dann die Unterhaltung erneut',
} as const satisfies Readonly<Partial<Record<AgentConversationNavigationMessageId, string>>>;
