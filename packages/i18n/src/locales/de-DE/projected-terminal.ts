import type { ProjectedTerminalMessageId } from '../en-US';

export const deDEProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Terminal leeren',
	'terminal.projected.action.copy': 'Kopieren',
	'terminal.projected.action.copyLink': 'Link oder Pfad kopieren',
	'terminal.projected.action.findNext': 'Nächste Übereinstimmung suchen',
	'terminal.projected.action.findOpen': 'Im Terminal suchen',
	'terminal.projected.action.findPrevious': 'Vorherige Übereinstimmung suchen',
	'terminal.projected.action.hintsOpen': 'Schnellauswahl',
	'terminal.projected.action.insertPaths': 'Pfade einfügen',
	'terminal.projected.action.insertText': 'Text einfügen',
	'terminal.projected.action.openLink': 'Link oder Datei öffnen',
	'terminal.projected.action.paste': 'Einfügen',
	'terminal.projected.action.promptNext': 'Zur nächsten Shell-Eingabeaufforderung scrollen',
	'terminal.projected.action.promptPrevious': 'Zur vorherigen Shell-Eingabeaufforderung scrollen',
	'terminal.projected.action.reset': 'Terminal zurücksetzen',
	'terminal.projected.action.scrollLineDown': 'Eine Zeile nach unten scrollen',
	'terminal.projected.action.scrollLineUp': 'Eine Zeile nach oben scrollen',
	'terminal.projected.action.scrollPageDown': 'Eine Seite nach unten scrollen',
	'terminal.projected.action.scrollPageUp': 'Eine Seite nach oben scrollen',
	'terminal.projected.action.scrollToBottom': 'Zum Ende scrollen',
	'terminal.projected.action.scrollToTop': 'Zum Anfang scrollen',
	'terminal.projected.action.selectAll': 'Alles auswählen',
	'terminal.projected.action.takeControl': 'Hier tippen',
	'terminal.projected.action.quotaResumeDecline': 'Nach Kontingent-Reset nicht fortsetzen',
	'terminal.projected.action.quotaResumeRequest': 'Nach Kontingent-Reset fortsetzen',
	'terminal.projected.unavailable.disconnected': 'Terminal getrennt',
	'terminal.projected.unavailable.noSelection': 'Zuerst Text auswählen',
	'terminal.projected.accessibility.deleted': 'Gelöscht: {text}',
	'terminal.projected.accessibility.row': 'Terminalzeile {row}: {text}',
	'terminal.projected.accessibility.screenCursor':
		'Terminalbildschirm, Cursor in Zeile {row}, Spalte {column}',
	'terminal.projected.accessibility.selection': 'Ausgewählter Text: {text}',
	'terminal.projected.connectionFailure': 'Die Terminalverbindung ist fehlgeschlagen.',
	'terminal.projected.connectionRecovering': 'Verbindung wird wiederhergestellt…',
	'terminal.projected.disconnected': 'Getrennt',
	'terminal.projected.exited': 'Terminal beendet',
	'terminal.projected.connectionRetry': 'Wiederholen',
	'terminal.projected.machine.disconnected': 'Maschine getrennt',
	'terminal.projected.machine.disconnectedDescription':
		'Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet. Um die Maschine zu verbinden, wählen Sie auf ihrer Seite unter „Einstellungen › Maschinen“ die Option „Verbinden“, oder führen Sie „orchbee machine connect“ aus.',
	'terminal.projected.machine.givenUpDescription':
		'Orchbee hat aufgehört, die Verbindung zur Maschine dieses Terminals wiederherzustellen, und kann ihre Terminals nicht erreichen. Ein neues Terminal auf der Maschine versucht es erneut.',
	'terminal.projected.machine.heldBySession': 'Warten auf eine andere Sitzung',
	'terminal.projected.machine.heldBySessionDescription':
		'Die Sitzung „{session}“ läuft noch mit Orchbee {version} und hält die Maschinenverbindungen. Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet. Sobald diese Sitzung aktualisiert ist, verbinden sich die Maschinen automatisch hierher. Durch einen Wechsel zu ihr wird sie aktualisiert.',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'Eine andere Sitzung läuft noch mit Orchbee {version} und hält die Maschinenverbindungen. Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet. Sobald diese Sitzung aktualisiert ist, verbinden sich die Maschinen automatisch hierher. Durch einen Wechsel zu einer älteren Sitzung wird diese aktualisiert.',
	'terminal.projected.machine.hubElevated': 'Durch Orchbee als Administrator blockiert',
	'terminal.projected.machine.hubElevatedDescription':
		'Ein Orchbee, das auf diesem Computer als Administrator läuft, etwa eines, das über SSH oder in einem Administratorterminal geöffnet wurde, hält die Maschinenverbindungen, daher kann die Maschine dieses Terminals keine Verbindung wiederherstellen. Schließen Sie dieses Orchbee, dann verbindet sich die Maschine automatisch neu. Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet.',
	'terminal.projected.machine.localNeedsUpdate': 'Dieser Computer benötigt ein Update',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'Orchbee auf der Maschine dieses Terminals ist neuer als auf diesem Computer. Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet. Um diesen Computer zu aktualisieren, öffnen Sie „Einstellungen › Info › Updates“.',
	'terminal.projected.machine.needsUpdate': 'Maschine benötigt ein Update',
	'terminal.projected.machine.needsUpdateDescription':
		'Orchbee auf der Maschine dieses Terminals ist älter als auf diesem Computer. Programme laufen dort weiter, Ihre Eingaben werden jedoch nicht gesendet. Um die Maschine zu aktualisieren, wählen Sie auf ihrer Seite unter „Einstellungen › Maschinen“ die Option „Aktualisieren“, oder führen Sie „orchbee machine connect --install“ aus.',
	'terminal.projected.machine.reconnectingDescription':
		'Orchbee hat den Kontakt zur Maschine dieses Terminals verloren und stellt die Verbindung wieder her. Programme laufen dort weiter, Ihre Eingaben werden bis dahin nicht gesendet.',
	'terminal.projected.machine.removed': 'Maschine entfernt',
	'terminal.projected.machine.stopped': 'Von {machine} gestoppt',
	'terminal.projected.machine.stoppedDescription':
		'{machine} hat diese Terminals zurückgenommen, und die Programme darin wurden beendet. Ein neues Terminal auf {machine} nimmt die Maschine wieder in Anspruch.',
	'terminal.projected.machine.stoppedUnnamed': 'Von seiner Maschine gestoppt',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'Die zugehörige Maschine hat diese Terminals zurückgenommen, und die Programme darin wurden beendet. Ein neues Terminal auf dieser Maschine nimmt sie wieder in Anspruch.',
	'terminal.projected.machine.switchToSession': 'Zu {session} wechseln',
	'terminal.projected.machine.update': 'Aktualisieren',
	'terminal.projected.machine.updateThisComputer': 'Diesen Computer aktualisieren',
	'terminal.projected.machine.updating': 'Maschine wird aktualisiert…',
	'terminal.projected.machine.updatingDescription':
		'Orchbee aktualisiert die Maschine dieses Terminals auf die Version dieses Computers. Programme laufen dort weiter, Ihre Eingaben werden bis dahin nicht gesendet.',
	'terminal.projected.runtime.givenUp': 'Keine Verbindung möglich',
	'terminal.projected.runtime.givenUpDescription':
		'Programme laufen weiter, aber Orchbee kann sie nicht erreichen und versucht es weiter. „Alle Sitzungen stoppen und beenden“ stoppt sie; beim nächsten Start wird Ihr Layout wieder geöffnet.',
	'terminal.projected.runtime.reconnectingDescription':
		'Orchbee hat den Kontakt zu seinen Terminals verloren und stellt die Verbindung wieder her. Programme laufen weiter, Ihre Eingaben werden bis dahin nicht gesendet.',
	'terminal.projected.control.busy':
		'Hier konnte nicht getippt werden: Die Fenster von Orchbee zeigen zu viele Terminals gleichzeitig an. Zeigen Sie weniger an und versuchen Sie es dann erneut.',
	'terminal.projected.control.outcomeUnknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'terminal.projected.control.refused':
		'Die Eingabe konnte nicht auf dieses Fenster umgeschaltet werden.',
	'terminal.projected.control.take': 'Hier tippen',
	'terminal.projected.control.taking': 'Wird umgeschaltet…',
	'terminal.projected.control.viewOnly': 'Nur ansehen',
	'terminal.projected.control.viewOnlyCropped': 'Nur ansehen · Nur ein Teil wird angezeigt',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Ihre Eingaben an dieses Terminal senden. Bis dahin wird nur der Bereich um den Cursor angezeigt; scrollen Sie nach oben, um den Rest zu lesen.',
	'terminal.projected.control.viewOnlyReason': 'Ihre Eingaben an dieses Terminal senden.',
	'terminal.projected.quotaResume.accept': 'Fortsetzen',
	'terminal.projected.quotaResume.decline': 'Nicht fortsetzen',
	'terminal.projected.quotaResume.dismiss': 'Ausblenden',
	'terminal.projected.quotaResume.due':
		'Geht jetzt weiter · {sends, select, prompt {sendet: {prompt}} other {sendet Ihren Entwurf}}',
	'terminal.projected.quotaResume.failed': 'Konnte nicht fortgesetzt werden',
	'terminal.projected.quotaResume.held':
		'Geht weiter, wenn Sie fertig sind · {sends, select, prompt {sendet: {prompt}} other {sendet Ihren Entwurf}}',
	'terminal.projected.quotaResume.inUse': 'Nicht fortgesetzt: Das Terminal war in Benutzung',
	'terminal.projected.quotaResume.notChanged': 'Die Änderung konnte nicht übernommen werden.',
	'terminal.projected.quotaResume.now': 'Jetzt fortsetzen',
	'terminal.projected.quotaResume.offered': 'Nach Reset fortsetzen ({time})?',
	'terminal.projected.quotaResume.waiting':
		'Geht weiter: {time} · {sends, select, prompt {sendet: {prompt}} other {sendet Ihren Entwurf}}',
	'terminal.projected.failure.control':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'terminal.projected.failure.input': 'Die Eingabe konnte nicht gesendet werden.',
	'terminal.projected.failure.request': 'Die Terminalaktion konnte nicht abgeschlossen werden.',
	'terminal.projected.failure.resize': 'Die Größe des Terminals konnte nicht geändert werden.',
	'terminal.projected.failure.selection': 'Die Auswahl konnte nicht aktualisiert werden.',
	'terminal.projected.runtimeFailure': 'Terminalfehler',
	'terminal.projected.copy.failed': 'Die Auswahl konnte nicht kopiert werden.',
	'terminal.projected.clipboard.writeFailed':
		'Der Text konnte nicht in die Zwischenablage kopiert werden.',
	'terminal.projected.commandCompleted.body':
		'Befehl nach {duration, number} Sekunden mit Exitcode {exitCode, number} abgeschlossen.',
	'terminal.projected.commandCompleted.title': 'Terminalbefehl abgeschlossen',
	'terminal.projected.find.close': 'Suche schließen',
	'terminal.projected.find.idle': 'Gespeicherte Terminalausgabe durchsuchen.',
	'terminal.projected.find.invalidRegex': 'Geben Sie einen gültigen regulären Ausdruck ein.',
	'terminal.projected.find.label': 'Im Terminal suchen',
	'terminal.projected.find.matchCase': 'Groß-/Kleinschreibung beachten',
	'terminal.projected.find.next': 'Nächste Übereinstimmung',
	'terminal.projected.find.noResults': 'Keine Übereinstimmungen',
	'terminal.projected.find.placeholder': 'Suchen',
	'terminal.projected.find.previous': 'Vorherige Übereinstimmung',
	'terminal.projected.find.result': '{current, number} von {total, number} Übereinstimmungen',
	'terminal.projected.find.resultLimit':
		'Die ersten {total, number} Übereinstimmungen werden angezeigt.',
	'terminal.projected.find.searching': 'Gespeicherte Terminalausgabe wird durchsucht…',
	'terminal.projected.find.timeout': 'Die Suche wurde nach Erreichen des Zeitlimits beendet.',
	'terminal.projected.find.unavailable': 'Die Terminalausgabe konnte nicht durchsucht werden.',
	'terminal.projected.find.useRegex': 'Regulären Ausdruck verwenden',
	'terminal.projected.find.wholeWord': 'Nur ganzes Wort suchen',
	'terminal.projected.history.evicted':
		'Frühere Terminalausgabe wurde aus dem gespeicherten Verlauf entfernt.',
	'terminal.projected.history.range':
		'Terminalzeilen {start} bis {end} von {total} werden angezeigt.',
	'terminal.projected.history.unavailable':
		'Für diese Verbindung ist kein gespeicherter Terminalverlauf verfügbar.',
	'terminal.projected.hints.active':
		'{count, plural, one {Ein Terminal-Hinweis ist aktiv.} other {# Terminal-Hinweise sind aktiv.}} Geben Sie eine Beschriftung ein, oder drücken Sie Esc zum Abbrechen.',
	'terminal.projected.hints.failed': 'Das ausgewählte Ziel konnte nicht verwendet werden.',
	'terminal.projected.hints.loading': 'Terminal-Hinweise werden gesucht…',
	'terminal.projected.hints.noMatches': 'Im Terminal sind keine unterstützten Ziele sichtbar.',
	'terminal.projected.hints.stale':
		'Das Ziel konnte nicht ausgewählt werden: Die Ausgabe hat sich geändert.',
	'terminal.projected.hints.unavailable':
		'In der sichtbaren Ausgabe konnte nicht nach Zielen gesucht werden.',
	'terminal.projected.input': 'Terminaleingabe',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Pfeil nach unten',
	'terminal.projected.mobile.arrowLeft': 'Pfeil nach links',
	'terminal.projected.mobile.arrowRight': 'Pfeil nach rechts',
	'terminal.projected.mobile.arrowUp': 'Pfeil nach oben',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Mobile Terminalsteuerung',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Tastatur ausblenden',
	'terminal.projected.mobile.keyboard.show': 'Tastatur einblenden',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Fortschritt der Terminalaufgabe',
	'terminal.projected.link.actions': 'Linkaktionen',
	'terminal.projected.link.blocked':
		'Der Link konnte nicht geöffnet werden: Links dieser Art sind blockiert.',
	'terminal.projected.link.copied': 'Kopiert',
	'terminal.projected.link.copy': 'Link kopieren',
	'terminal.projected.link.copyEmail': 'E-Mail-Adresse kopieren',
	'terminal.projected.link.copyFailed': 'Der Link konnte nicht kopiert werden.',
	'terminal.projected.link.copyPath': 'Pfad kopieren',
	'terminal.projected.link.failed': 'Der Link oder die Datei konnte nicht geöffnet werden.',
	'terminal.projected.link.fileMissing':
		'Die Datei konnte nicht geöffnet werden: Sie ist nicht vorhanden.',
	'terminal.projected.link.fileOutside':
		'Die Datei konnte nicht geöffnet werden: Sie liegt außerhalb des aktuellen Verzeichnisses des Arbeitsbereichs.',
	'terminal.projected.link.folder': 'Für Ordner ist keine Vorschau möglich.',
	'terminal.projected.link.onlyOn': 'Nur auf {machine} erreichbar',
	'terminal.projected.link.openEmail': 'E-Mail verfassen',
	'terminal.projected.link.openFile': 'Datei öffnen',
	'terminal.projected.link.openInOrchbee': 'In Orchbee öffnen',
	'terminal.projected.link.openInSystemBrowser': 'Im Systembrowser öffnen',
	'terminal.projected.link.openUrl': 'Link öffnen',
	'terminal.projected.link.shortcut': '{modifier} + Klick',
	'terminal.projected.link.stale': 'Das Ziel konnte nicht geöffnet werden: Es hat sich geändert.',
	'terminal.projected.paste.failed':
		'Der Text aus der Zwischenablage konnte nicht eingefügt werden.',
	'terminal.projected.paste.sendFailed':
		'Einfügen nicht möglich: Die Dateien haben die Maschine dieses Terminals nicht erreicht.',
	'terminal.projected.paste.sending': 'Wird an die Maschine dieses Terminals gesendet…',
	'terminal.projected.paste.sendNoSpace':
		'Einfügen nicht möglich: Auf der Maschine dieses Terminals ist kein Speicherplatz mehr frei.',
	'terminal.projected.paste.sendTooLarge':
		'Einfügen nicht möglich: Beim Einfügen auf einer anderen Maschine sind höchstens 64 MB möglich.',
	'terminal.projected.paste.sendUnreadable':
		'Einfügen nicht möglich: Eine Datei konnte nicht gelesen werden. Ordner können nicht auf einer anderen Maschine eingefügt werden.',
	'terminal.projected.pasteReview.cancel': 'Abbrechen',
	'terminal.projected.pasteReview.confirm': 'Einfügen',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# Steuerzeichen wird} other {# Steuerzeichen werden}} durch Leerzeichen ersetzt.',
	'terminal.projected.pasteReview.description':
		'Prüfen Sie diesen Text, bevor Sie ihn an das Terminal senden.',
	'terminal.projected.pasteReview.multiline':
		'Dieser eingefügte Text enthält mehrere Zeilen und führt möglicherweise mehrere Befehle aus.',
	'terminal.projected.pasteReview.original': 'Ursprünglicher eingefügter Text',
	'terminal.projected.pasteReview.title': 'Einfügen im Terminal prüfen',
	'terminal.projected.pasteReview.truncated': 'Vorschau gekürzt.',
	'terminal.projected.screen': 'Terminalbildschirm',
	'terminal.projected.selection.evicted':
		'Die Terminalauswahl wurde aus dem gespeicherten Verlauf entfernt.',
	'terminal.projected.launch.close': 'Schließen',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {Auf diesen Ordner kann nicht zugegriffen werden.} named {Auf diesen Ordner kann auf {machine} nicht zugegriffen werden.} other {Auf diesen Ordner kann auf der Maschine dieses Terminals nicht zugegriffen werden.}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {Dieser Ordner ist nicht vorhanden.} named {Dieser Ordner ist auf {machine} nicht vorhanden.} other {Dieser Ordner ist auf der Maschine dieses Terminals nicht vorhanden.}}',
	'terminal.projected.launch.executableFailed':
		'Das Programm konnte nicht gestartet werden. Prüfen Sie, ob die Datei vorhanden und zugänglich ist.',
	'terminal.projected.launch.failed': 'Das Terminal konnte nicht erstellt werden',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {Dieser Pfad ist kein Ordner.} named {Dieser Pfad ist auf {machine} kein Ordner.} other {Dieser Pfad ist auf der Maschine dieses Terminals kein Ordner.}}',
	'terminal.projected.newTab': 'Neuer Tab',
	'terminal.projected.newChildTerminal': 'Neues Unterterminal',
	'terminal.projected.launch.shellFailed':
		'Die Shell konnte nicht gestartet werden. Prüfen Sie das Startprofil und das Arbeitsverzeichnis.',
	'terminal.projected.launch.unavailable': 'Terminal nicht verfügbar',
	'terminal.projected.heldRestore.title': 'Ordner nicht verfügbar',
	'terminal.projected.heldRestore.retry': 'Wiederholen',
	'terminal.projected.heldRestore.startInHome': 'Im Benutzerordner starten',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {Terminal vor dem Neustart beendet · Code {code}} signaled {Terminal vor dem Neustart beendet · Signal {signal}} failed {Terminal nach einem Laufzeitfehler vor dem Neustart gestoppt} other {Terminal vor dem Neustart beendet · Exitcode nicht verfügbar}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Erneut öffnen',
	'terminal.projected.display.failed': 'Dieses Terminal konnte nicht angezeigt werden',
	'terminal.projected.display.failedDescription':
		'Das Terminal läuft weiter. Wählen Sie „Wiederholen“, um es erneut anzuzeigen.',
	'terminal.projected.display.retry': 'Wiederholen',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
