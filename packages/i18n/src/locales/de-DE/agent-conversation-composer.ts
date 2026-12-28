import type { AgentConversationComposerMessageId } from '../en-US';

export const deDEAgentConversationComposerMessages = {
	'agentConversationComposer.add': 'Zur Nachricht hinzufügen',
	'agentConversationComposer.add.files': 'Dateien hinzufügen…',
	'agentConversationComposer.add.images': 'Bilder hinzufügen…',
	'agentConversationComposer.add.imagesOrFiles': 'Bilder oder Dateien hinzufügen…',
	'agentConversationComposer.add.mention': 'Datei aus dem Ordner erwähnen',
	'agentConversationComposer.agentCommand.addDir': 'Weiteren Arbeitsordner für {agent} hinzufügen',
	'agentConversationComposer.agentCommand.agents': 'Subagenten und eigene Agenten ansehen',
	'agentConversationComposer.agentCommand.argument.folder': "'<Ordner>'",
	'agentConversationComposer.agentCommand.argument.asked': '[Frage]',
	'agentConversationComposer.agentCommand.argument.instruction': '[was zu tun ist]',
	'agentConversationComposer.agentCommand.argument.level': "'<Stufe>'",
	'agentConversationComposer.agentCommand.argument.name': "'<Name>'",
	'agentConversationComposer.agentCommand.argument.question': "'<Frage>'",
	'agentConversationComposer.agentCommand.artifact':
		'Pläne und andere Dokumente von {agent} prüfen',
	'agentConversationComposer.agentCommand.browser':
		'Einen Browser-Agenten etwas im Web erledigen lassen',
	'agentConversationComposer.agentCommand.btw':
		'Nebenfrage stellen, ohne die Arbeit zu unterbrechen',
	'agentConversationComposer.agentCommand.changelog': 'Neuerungen in {agent} ansehen',
	'agentConversationComposer.agentCommand.customizations':
		'Fragen, wie sich {agent} anpassen lässt: Skills, Regeln, Plugins und Hooks',
	'agentConversationComposer.agentCommand.config': 'Einstellungen von {agent} öffnen',
	'agentConversationComposer.attachment.noSpace':
		'Auf dem Computer, auf dem {agent} läuft, ist kein Speicherplatz frei',
	'agentConversationComposer.attachment.unreached':
		'Sie ist nicht auf dem Computer angekommen, auf dem {agent} läuft',
	'agentConversationComposer.attachment.unreadable':
		'Sie kann nicht gelesen werden; Ordner lassen sich so nicht hinzufügen',
	'agentConversationComposer.command.afterCommand':
		'{command} muss warten, bis der laufende Befehl beendet ist',
	'agentConversationComposer.command.copy': 'Letzte Antwort von {agent} kopieren',
	'agentConversationComposer.command.copied': 'Letzte Antwort kopiert',
	'agentConversationComposer.command.copyNothing': 'Noch keine Antwort zum Kopieren',
	'agentConversationComposer.command.compactNothing': 'Es gibt noch nichts zu komprimieren',
	'agentConversationComposer.command.copyFailed': 'Kopieren fehlgeschlagen',
	'agentConversationComposer.agentCommand.credits': 'KI-Guthaben ansehen',
	'agentConversationComposer.agentCommand.diff':
		'Nicht committete Änderungen ansehen, auch pro Durchlauf',
	'agentConversationComposer.agentCommand.effort': 'Festlegen, wie viel {agent} nachdenkt',
	'agentConversationComposer.agentCommand.goal':
		'Weitermachen, bis ein Ziel vollständig erreicht ist',
	'agentConversationComposer.agentCommand.grillMe':
		'Sich von {agent} befragen lassen, bis der Plan klar ist',
	'agentConversationComposer.agentCommand.guide':
		'Fragen zu {agent} selbst: Modelle, Tarife und Limits',
	'agentConversationComposer.agentCommand.hooks':
		'Eigene Befehle ausführen, wenn {agent} etwas tut',
	'agentConversationComposer.agentCommand.learn':
		'Bewährtes und Korrekturen in Skills und Regeln verwandeln',
	'agentConversationComposer.agentCommand.mcp': 'MCP-Server ansehen und neu starten',
	'agentConversationComposer.agentCommand.permissions':
		'Festlegen, was {agent} ohne Nachfrage darf',
	'agentConversationComposer.agentCommand.plan': 'Sorgfältig planen, bevor etwas begonnen wird',
	'agentConversationComposer.agentCommand.plugin': 'Plugins suchen, installieren und deaktivieren',
	'agentConversationComposer.agentCommand.projects': 'Projekte erstellen und bearbeiten',
	'agentConversationComposer.agentCommand.rename': 'Diese Unterhaltung umbenennen',
	'agentConversationComposer.agentCommand.rewind': 'Zu einer früheren Nachricht zurückkehren',
	'agentConversationComposer.agentCommand.runWorkflow':
		'Workflow ausführen, an dem viele Agenten arbeiten',
	'agentConversationComposer.agentCommand.schedule':
		'{agent} etwas nach Zeitplan oder einmalig später tun lassen',
	'agentConversationComposer.agentCommand.skills': 'Skills ansehen, die {agent} nutzen kann',
	'agentConversationComposer.agentCommand.swarm':
		'Mehrere Agenten gleichzeitig an einer Aufgabe arbeiten lassen; verbraucht viel Kontingent',
	'agentConversationComposer.agentCommand.tasks': 'Hintergrundaufgaben von {agent} ansehen',
	'agentConversationComposer.command.noFiles':
		'Ein Befehl kann keine Dateien annehmen. Entfernen Sie sie zuerst.',
	'agentConversationComposer.command.noQuotes':
		'Ein Befehl kann keine Zitate annehmen. Entfernen Sie sie zuerst.',
	'agentConversationComposer.command.runs':
		'Wird als Befehl ausgeführt. {agent} sieht das Ergebnis nicht.',
	'agentConversationComposer.placeholder.afterCommand': 'Nach dem Befehl senden…',
	'agentConversationComposer.queue.afterCommand': 'Nach dem Befehl',
	'agentConversationComposer.reopen.noEffect': '{agent} wurde nicht gestartet',
	'agentConversationComposer.reopen.notReady':
		'Die Shell, in der der Agent lief, ist noch nicht bereit. Versuchen Sie es gleich noch einmal.',
	'agentConversationComposer.reopen.occupied':
		'Dort, wo der Agent lief, läuft ein anderes Programm. Versuchen Sie es erneut, sobald es beendet ist.',
	'agentConversationComposer.reopen.textWaits':
		'Dort, wo der Agent lief, steht noch Text. Wechseln Sie zu „Terminal“ und führen Sie ihn zuerst aus oder löschen Sie ihn.',
	'agentConversationComposer.reopen.unsupported':
		'Hier kann die Unterhaltung nicht erneut geöffnet werden. Starten Sie eine Unterhaltung in einem neuen Tab und wählen Sie dort „Frühere Unterhaltung öffnen“.',
	'agentConversationComposer.send.afterCommand': 'Nach dem Befehl senden',
	'agentConversationComposer.start.agent': 'Agent',
	'agentConversationComposer.start.folder': 'Ordner',
	'agentConversationComposer.start.lastShown': 'Was {agent} vor dem Stopp angezeigt hat',
	'agentConversationComposer.start.newWorktree': 'Neuer Worktree',
	'agentConversationComposer.start.notChanged': 'Startauswahl unverändert',
	'agentConversationComposer.start.starting': '{agent} wird gestartet…',
	'agentConversationComposer.start.taking': 'Nachricht wird an {agent} übergeben…',
	'agentConversationComposer.start.terminalShown': 'Was im Terminal zu sehen war',
	'agentConversationComposer.start.terminalWaits':
		'{agent} ist noch nicht gestartet. Möglicherweise wartet das Terminal auf Ihre Antwort.',
	'agentConversationComposer.start.toTerminal': 'Zum Terminal wechseln',
	'agentConversationComposer.start.workspaceFolder': 'Arbeitsbereichsordner',
	'agentConversationComposer.answerFirst': 'Beantworten Sie zuerst die Frage oben',
	'agentConversationComposer.attachment.blocks':
		'Eine Datei konnte nicht hinzugefügt werden: Entfernen Sie sie oder versuchen Sie es erneut',
	'agentConversationComposer.attachment.failed': 'Hinzufügen fehlgeschlagen',
	'agentConversationComposer.attachment.list': 'Dateien für die nächste Nachricht',
	'agentConversationComposer.attachment.noFiles':
		'{name} wurde nicht hinzugefügt: {agent} nimmt keine Dateien an',
	'agentConversationComposer.attachment.noImages':
		'{name} wurde nicht hinzugefügt: {agent} nimmt keine Bilder an',
	'agentConversationComposer.attachment.reading':
		'{name} wird hinzugefügt, {share, number, percent}',
	'agentConversationComposer.attachment.refused':
		'{name} wurde nicht hinzugefügt: {agent} hat die Datei nicht angenommen',
	'agentConversationComposer.attachment.refusedReason': '{name} wurde nicht hinzugefügt: {reason}',
	'agentConversationComposer.attachment.remove': '{name} entfernen',
	'agentConversationComposer.attachment.removeShort': 'Entfernen',
	'agentConversationComposer.attachment.tooLarge':
		'{name} wurde nicht hinzugefügt: Die Datei ist {size} groß, {agent} nimmt höchstens {limit} an',
	'agentConversationComposer.attachment.waiting':
		'Wird gesendet, sobald die Dateien hinzugefügt sind',
	'agentConversationComposer.autoAllow.failed':
		'„Routinebestätigungen erlauben“ konnte nicht geändert werden',
	'agentConversationComposer.autoAllow.on': 'Auto-Erlaubnis',
	'agentConversationComposer.backToMain': 'Zurück zur Hauptunterhaltung',
	'agentConversationComposer.background.command': 'Befehl',
	'agentConversationComposer.background.commands':
		'{count, plural, one {# Befehl läuft} other {# Befehle laufen}}',
	'agentConversationComposer.background.label': 'Hintergrundaufgaben',
	'agentConversationComposer.background.monitor': 'Beobachtung',
	'agentConversationComposer.background.nextFire': 'Nächste Ausführung: {time}',
	'agentConversationComposer.background.open': 'Unterhaltung öffnen',
	'agentConversationComposer.background.output': 'Ausgabe',
	'agentConversationComposer.background.outputFailed':
		'Die Ausgabe von {title} konnte nicht angezeigt werden',
	'agentConversationComposer.background.started': 'Zur Startstelle springen',
	'agentConversationComposer.background.schedule': 'Zeitplan',
	'agentConversationComposer.background.stopFailed': '{title} konnte nicht gestoppt werden',
	'agentConversationComposer.background.subagent': 'Subagent',
	'agentConversationComposer.background.subagents':
		'{count, plural, one {# Subagent läuft} other {# Subagenten laufen}}',
	'agentConversationComposer.background.summary':
		'{count, plural, one {# Hintergrundaufgabe läuft} other {# Hintergrundaufgaben laufen}}',
	'agentConversationComposer.background.unknown': 'Status unbekannt',
	'agentConversationComposer.background.waiting': 'Wartet',
	'agentConversationComposer.discardAndSend': 'Verwerfen und senden',
	'agentConversationComposer.discardUnsure':
		'Nicht sicher, ob der Text verworfen wurde; Ihre Nachricht wurde daher nicht gesendet',
	'agentConversationComposer.collaboration.defaultDescription': 'Legt direkt los',
	'agentConversationComposer.collaboration.planDescription':
		'Erstellt zuerst einen Plan und beginnt, sobald Sie zustimmen',
	'agentConversationComposer.command.compact':
		'{agent} die bisherige Unterhaltung komprimieren lassen',
	'agentConversationComposer.command.afterTurn':
		'{command} muss warten, bis dieser Durchlauf endet',
	'agentConversationComposer.command.context': 'Kontextnutzung ansehen',
	'agentConversationComposer.command.earlier': 'Frühere Unterhaltung öffnen',
	'agentConversationComposer.command.fork': 'In einer Kopie dieser Unterhaltung weitermachen',
	'agentConversationComposer.command.fresh': 'Neue Unterhaltung starten',
	'agentConversationComposer.command.group.agent': 'Weitere Befehle von {agent}',
	'agentConversationComposer.command.group.conversation': 'Unterhaltung',
	'agentConversationComposer.command.group.model': 'Modell und Modus',
	'agentConversationComposer.command.group.recent': 'Zuletzt verwendet',
	'agentConversationComposer.command.group.skill': 'Skills',
	'agentConversationComposer.command.group.view': 'Ansicht',
	'agentConversationComposer.command.group.yours': 'Ihre Befehle',
	'agentConversationComposer.command.help': 'Befehle auflisten',
	'agentConversationComposer.command.model': 'Modellmenü öffnen',
	'agentConversationComposer.command.needs': '{command} braucht danach {argument}',
	'agentConversationComposer.command.notHere':
		'{command} kann in einer Unterhaltung nicht verwendet werden',
	'agentConversationComposer.command.open': 'Datei öffnen',
	'agentConversationComposer.command.openArgument': "'<Datei>'",
	'agentConversationComposer.command.usage': 'Nutzungsdetails öffnen',
	'agentConversationComposer.compact.failed': 'Frühere Nachrichten wurden nicht komprimiert',
	'agentConversationComposer.compact.nothing': 'Vielleicht gibt es noch nichts zu komprimieren',
	'agentConversationComposer.control.collaboration': 'Zusammenarbeit',
	'agentConversationComposer.control.agentDefaultModeName': 'Standardmodus',
	'agentConversationComposer.control.agentDefaultModelName': 'Standardmodell',
	'agentConversationComposer.control.agentDefaultMode': 'Der in {agent} eingestellte Modus',
	'agentConversationComposer.control.agentDefaultModel': 'Das in {agent} eingestellte Modell',
	'agentConversationComposer.control.custom': 'Benutzerdefiniert',
	'agentConversationComposer.control.effort': 'Denkaufwand',
	'agentConversationComposer.control.failed': 'Nicht zu {value} gewechselt',
	'agentConversationComposer.control.label': '{group}: {value}',
	'agentConversationComposer.control.locked': 'Nach diesem Durchlauf änderbar',
	'agentConversationComposer.control.mode': 'Modus',
	'agentConversationComposer.control.model': 'Modell',
	'agentConversationComposer.control.modelEffort': '{model} · {effort}',
	'agentConversationComposer.control.more': 'Mehr',
	'agentConversationComposer.control.noValues': '{agent} listet hier keine Werte zur Auswahl auf',
	'agentConversationComposer.control.permissions': 'Berechtigungen',
	'agentConversationComposer.control.stopped':
		'Nicht zu {value} gewechselt; bei {stopped} angehalten',
	'agentConversationComposer.control.stoppedFreer':
		'Nicht zu {value} gewechselt; bei {stopped} angehalten, wo seltener nachgefragt wird als vorher',
	'agentConversationComposer.control.switching': 'Wird gewechselt…',
	'agentConversationComposer.dealWithAbove': 'Erledigen Sie zuerst den Schritt oben',
	'agentConversationComposer.disabled.disconnected': 'Verbindung zu {agent} getrennt',
	'agentConversationComposer.disabled.ended': '{agent} wurde beendet',
	'agentConversationComposer.disabled.replay':
		'In einer Wiedergabe können keine Nachrichten gesendet werden',
	'agentConversationComposer.disabled.subagent':
		'Dieser Subagent nimmt nur Nachrichten vom Hauptagenten an',
	'agentConversationComposer.dismiss': 'Schließen',
	'agentConversationComposer.divider.effort': 'Denkaufwand auf {value} geändert',
	'agentConversationComposer.divider.join': '{before} · {after}',
	'agentConversationComposer.divider.mode': 'Modus auf {value} geändert',
	'agentConversationComposer.divider.model': 'Modell auf {value} geändert',
	'agentConversationComposer.draftKept': 'Ihre Nachricht bleibt erhalten: „{text}“',
	'agentConversationComposer.draftKept.pieces': 'Ihre Anhänge zur Nachricht bleiben erhalten',
	'agentConversationComposer.effort.default': 'Standard',
	'agentConversationComposer.effort.defaultDescription':
		'So viel, wie das Modell von sich aus nachdenkt',
	'agentConversationComposer.effort.high': 'Hoch',
	'agentConversationComposer.effort.highDescription':
		'Denkt länger nach; für schwierigere Probleme',
	'agentConversationComposer.effort.low': 'Niedrig',
	'agentConversationComposer.effort.lowDescription':
		'Denkt wenig und antwortet schnell; für einfache Änderungen',
	'agentConversationComposer.effort.max': 'Max',
	'agentConversationComposer.effort.maxDescription': 'Denkt so lange wie nötig; am langsamsten',
	'agentConversationComposer.effort.medium': 'Mittel',
	'agentConversationComposer.effort.mediumDescription':
		'Ausgewogen zwischen Tempo und Tiefe; für die meisten Aufgaben',
	'agentConversationComposer.effort.minimal': 'Minimal',
	'agentConversationComposer.effort.minimalDescription': 'Denkt kaum nach; am schnellsten',
	'agentConversationComposer.effort.none': 'Keiner',
	'agentConversationComposer.effort.noneDescription': 'Antwortet, ohne vorher nachzudenken',
	'agentConversationComposer.effort.xhigh': 'Sehr hoch',
	'agentConversationComposer.effort.xhighDescription':
		'Denkt viel länger nach; für die schwierigsten Probleme',
	'agentConversationComposer.exit.armed': 'Drücken Sie erneut {keys}, um {agent} zu beenden',
	'agentConversationComposer.exit.notTyped': '{keys} ist nicht bei {agent} angekommen',
	'agentConversationComposer.input.label': 'Nachricht an {agent}',
	'agentConversationComposer.mode.acceptEdits': 'Änderungen annehmen',
	'agentConversationComposer.mode.acceptEditsDescription':
		'Bearbeitet Dateien ohne Nachfrage; fragt weiterhin vor Befehlen',
	'agentConversationComposer.mode.acceptEditsRestDescription':
		'Bearbeitet Dateien ohne Nachfrage; alles Weitere regelt die Berechtigungseinstellung von {agent}',
	'agentConversationComposer.mode.asksFirst': 'Vorher fragen',
	'agentConversationComposer.mode.asksNothing': 'Keine Nachfragen vorab',
	'agentConversationComposer.mode.auto': 'Auto',
	'agentConversationComposer.mode.autoDescription': 'Entscheidet selbst; fragt nur bei Risiken',
	'agentConversationComposer.mode.bypassPermissions': 'Alle Bestätigungen überspringen',
	'agentConversationComposer.mode.default': 'Standard',
	'agentConversationComposer.mode.defaultDescription':
		'Fragt, bevor Dateien bearbeitet oder Befehle ausgeführt werden',
	'agentConversationComposer.mode.defaultOwnDescription':
		'Wann gefragt wird, bestimmt die Berechtigungseinstellung von {agent}',
	'agentConversationComposer.mode.fullAccess': 'Vollzugriff',
	'agentConversationComposer.mode.fullAccessDescription':
		'Keine Nachfragen vorab, und es gibt keine Sandbox',
	'agentConversationComposer.mode.notOffered': '{agent} bietet diesen Modus hier nicht an',
	'agentConversationComposer.mode.plan': 'Plan',
	'agentConversationComposer.mode.planDescription':
		'Untersucht und schreibt vor Änderungen einen Plan',
	'agentConversationComposer.mode.readOnly': 'Nur Lesen',
	'agentConversationComposer.mode.readOnlyDescription':
		'Kann nur lesen; fragt vor dem Bearbeiten von Dateien oder Ausführen von Befehlen',
	'agentConversationComposer.mode.sandboxAutoDescription':
		'Arbeitet selbstständig in einer Sandbox',
	'agentConversationComposer.mode.workspaceAutoDescription':
		'Arbeitet im Arbeitsbereich ohne Nachfrage; fragt vor Zugriffen nach außen oder ins Netz',
	'agentConversationComposer.modelList.closeFailed': 'Modellliste nicht geschlossen',
	'agentConversationComposer.modelList.openFailed': 'Die Modellliste konnte nicht geöffnet werden',
	'agentConversationComposer.modelList.opening': 'Modelle werden gelesen…',
	'agentConversationComposer.modelList.search': 'Modelle suchen',
	'agentConversationComposer.modelList.noMatch': 'Kein passendes Modell',
	'agentConversationComposer.modelList.cut': '{agent} hat mehr Modelle, als hier aufgeführt sind',
	'agentConversationComposer.notDiscarded': 'Der Text konnte nicht verworfen werden',
	'agentConversationComposer.notSent': 'Nicht gesendet; Ihre Nachricht steht wieder im Eingabefeld',
	'agentConversationComposer.handedBack': 'Nicht gesendeter Text steht wieder im Eingabefeld',
	'agentConversationComposer.option.afterTurn': 'Nach diesem Durchlauf',
	'agentConversationComposer.option.fromNextMessage':
		'Gilt ab Ihrer nächsten Nachricht; dieser Durchlauf läuft wie bisher weiter',
	'agentConversationComposer.pasted.characters':
		'Eingefügter Text · {count, plural, one {# Zeichen} other {# Zeichen}}',
	'agentConversationComposer.pasted.lines':
		'Eingefügter Text · {lines, plural, one {# Zeile} other {# Zeilen}}',
	'agentConversationComposer.pasted.list': 'Eingefügter Text',
	'agentConversationComposer.pasted.remove': 'Eingefügten Text entfernen',
	'agentConversationComposer.placeholder.afterTurn':
		'Nachricht für nach diesem Durchlauf einreihen…',
	'agentConversationComposer.placeholder.idle': 'Nachricht an {agent}',
	'agentConversationComposer.placeholder.intoTurn': 'Zu diesem Durchlauf hinzufügen…',
	'agentConversationComposer.placeholder.stopAndSend': 'Durchlauf stoppen und senden…',
	'agentConversationComposer.putBack': 'Zurück ins Eingabefeld',
	'agentConversationComposer.queue.afterTurn': 'Nach diesem Durchlauf',
	'agentConversationComposer.queue.edit': 'Bearbeiten',
	'agentConversationComposer.queue.editBlocked':
		'Leeren Sie das Eingabefeld, um eine Nachricht aus der Warteschlange zu bearbeiten',
	'agentConversationComposer.queue.editFailed':
		'Die Nachricht konnte nicht aus der Warteschlange zurückgeholt werden',
	'agentConversationComposer.queue.intoTurn': 'In diesem Durchlauf',
	'agentConversationComposer.queue.label': 'Nachrichten in der Warteschlange',
	'agentConversationComposer.queue.remove': 'Entfernen',
	'agentConversationComposer.queue.removeFailed':
		'Die Nachricht konnte nicht aus der Warteschlange entfernt werden',
	'agentConversationComposer.queue.removing': 'Wird entfernt…',
	'agentConversationComposer.queue.sendNow': 'Jetzt senden',
	'agentConversationComposer.queue.sendNowFailed':
		'Die Nachricht aus der Warteschlange konnte nicht sofort gesendet werden',
	'agentConversationComposer.queue.summary':
		'{count, plural, one {# in Warteschlange} other {# in Warteschlange}}',
	'agentConversationComposer.queue.taking': 'Wird zurückgeholt…',
	'agentConversationComposer.queuedInstead': 'Stattdessen für nach diesem Durchlauf eingereiht',
	'agentConversationComposer.quote.list': 'Zitate',
	'agentConversationComposer.quote.remove': 'Zitat entfernen',
	'agentConversationComposer.refused.agentGone': '{agent} wurde beendet',
	'agentConversationComposer.refused.busy': 'Die vorherige Aktion läuft noch',
	'agentConversationComposer.refused.draftPresent':
		'Ein langer Text davor wurde nie gesendet, und nur ein Teil davon ist hier lesbar',
	'agentConversationComposer.refused.noEffect': '{agent} hat nicht reagiert',
	'agentConversationComposer.refused.notDelivered': 'Die Anfrage ist nicht bei {agent} angekommen',
	'agentConversationComposer.refused.personTyped':
		'Bei {agent} ging gleichzeitig eine andere Eingabe ein, daher Abbruch',
	'agentConversationComposer.refused.stateChanged':
		'{agent} war schon weiter; versuchen Sie es erneut',
	'agentConversationComposer.refused.terminalChanged': '{agent} hat sich hier geändert',
	'agentConversationComposer.refused.terminalTooOld':
		'Das Terminal von {agent} läuft noch mit einem älteren Orchbee; starten Sie es neu, um es hier zu verwenden',
	'agentConversationComposer.refused.tooLong':
		'Sie ist größer als 128 KB und damit zu lang, um sie auf einmal zu senden; senden Sie sie in Teilen',
	'agentConversationComposer.refused.turnRunning':
		'{agent} arbeitet noch; versuchen Sie es danach erneut',
	'agentConversationComposer.refused.unknownCommand': '{agent} kennt diesen Befehl nicht',
	'agentConversationComposer.refused.unknownScreen':
		'Orchbee konnte nicht lesen, was {agent} gerade anzeigt',
	'agentConversationComposer.refused.unreachable': 'Orchbee konnte {agent} nicht erreichen',
	'agentConversationComposer.refused.unsendable': 'Sie enthält Zeichen, die {agent} nicht annimmt',
	'agentConversationComposer.refused.unsupported': '{agent} bietet das derzeit nicht an',
	'agentConversationComposer.send': 'Senden',
	'agentConversationComposer.send.afterTurn': 'Nach diesem Durchlauf senden',
	'agentConversationComposer.send.intoTurn': 'Jetzt in diesen Durchlauf senden',
	'agentConversationComposer.send.otherWays': 'Weitere Sendeoptionen',
	'agentConversationComposer.send.stopAndSend': 'Stoppen, dann senden',
	'agentConversationComposer.sending': 'Wird gesendet…',
	'agentConversationComposer.shortcut.focusRequest': 'Zu dem wechseln, was auf Sie wartet',
	'agentConversationComposer.shortcut.interrupt': 'Agent unterbrechen oder beenden',
	'agentConversationComposer.shortcut.sendOtherWay': 'Auf die andere Art senden',
	'agentConversationComposer.shortcut.stop': 'Agent stoppen',
	'agentConversationComposer.stop': 'Stoppen',
	'agentConversationComposer.stop.failed': '{agent} konnte nicht gestoppt werden',
	'agentConversationComposer.stop.noResponse': '{agent} reagiert nicht auf „Stoppen“',
	'agentConversationComposer.stop.queueKept':
		'Gestoppt; {count, plural, one {# Nachricht in der Warteschlange wurde nicht gesendet} other {# Nachrichten in der Warteschlange wurden nicht gesendet}}',
	'agentConversationComposer.stop.waiting': 'Nicht mehr warten. Der Befehl läuft weiter.',
	'agentConversationComposer.stopping': 'Wird gestoppt…',
	'agentConversationComposer.suggestion.commands': 'Befehle',
	'agentConversationComposer.suggestion.files': 'Dateien zum Erwähnen',
	'agentConversationComposer.suggestion.looking': 'Wird gesucht…',
	'agentConversationComposer.suggestion.more': 'Wird weiter gesucht…',
	'agentConversationComposer.suggestion.noCommands': 'Keine passenden Befehle',
	'agentConversationComposer.suggestion.noFiles': 'Keine passenden Dateien',
	'agentConversationComposer.tryAgain': 'Erneut versuchen',
	'agentConversationComposer.unsure': 'Nicht sicher, ob gesendet',
	'agentConversationComposer.usage.compactNow': 'Jetzt komprimieren',
	'agentConversationComposer.usage.compacted':
		'Die Nutzung wird nach der nächsten Antwort wieder angezeigt',
	'agentConversationComposer.usage.compactsAt':
		'Bei {at} Tokens komprimiert {agent} frühere Nachrichten selbst',
	'agentConversationComposer.usage.compactsNext':
		'{agent} komprimiert als Nächstes frühere Nachrichten',
	'agentConversationComposer.usage.compactsWhenFull':
		'Ist der Kontext fast voll, komprimiert {agent} frühere Nachrichten selbst',
	'agentConversationComposer.usage.context': 'Kontext',
	'agentConversationComposer.usage.contextChip': 'Kontext {used}',
	'agentConversationComposer.usage.contextCompacted': 'Kontext gerade komprimiert',
	'agentConversationComposer.usage.contextDetails': 'Belegung ansehen',
	'agentConversationComposer.usage.contextFill':
		'Kontext: {share, number, percent} belegt, noch {left} frei',
	'agentConversationComposer.usage.contextTaken': 'Kontext: {used} belegt',
	'agentConversationComposer.usage.cost': 'Kosten: {cost}',
	'agentConversationComposer.usage.duration': 'Dauer: {duration}',
	'agentConversationComposer.usage.label': 'Nutzungsdetails',
	'agentConversationComposer.usage.left': '{left} frei',
	'agentConversationComposer.usage.quotaChip': 'Nutzung {share, number, percent}, Reset: {time}',
	'agentConversationComposer.usage.quotaChipNoReset': 'Nutzung {share, number, percent}',
	'agentConversationComposer.usage.used': '{used} belegt',
	'agentConversationComposer.waitForTurn': 'Sie können senden, sobald dieser Durchlauf endet',
	'agentConversationComposer.waitForStep': 'Warten Sie auf den Schritt oben',
	'agentConversationComposer.withReason': '{text}: {reason}',
} as const satisfies Readonly<Partial<Record<AgentConversationComposerMessageId, string>>>;
