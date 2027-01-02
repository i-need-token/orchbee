import type { WorkbenchMessageId } from '../en-US';

export const deDEWorkbenchMessages = {
	'workbench.launch.machineDisconnected':
		'Die Maschine dieses Arbeitsbereichs ist getrennt. Um sie zu verbinden, wählen Sie auf ihrer Seite unter Einstellungen › Maschinen „Verbinden“ oder führen Sie „orchbee machine connect“ aus.',
	'workbench.launch.requestTooLarge':
		'Das Terminal konnte nicht gestartet werden. Kürzen Sie die Argumente oder Umgebungsvariablen des Programms in den Einstellungen.',
	'workbench.launch.terminalLimitReached':
		'Diese Sitzung hat ihr Limit von 1.024 Terminals erreicht. Schließen Sie einige Terminals, um neue zu öffnen.',
	'workbench.machines.change': 'Maschine wechseln',
	'workbench.machines.changeDisconnected':
		'Diese Maschine ist getrennt. Um sie zu verbinden, wählen Sie auf ihrer Seite unter Einstellungen › Maschinen „Verbinden“ oder führen Sie „orchbee machine connect“ aus.',
	'workbench.machines.changeDisconnectedNoFolder':
		'Diese Maschine ist getrennt, und dieser Arbeitsbereich hat dort noch keinen Ordner. Um sie zu verbinden, wählen Sie auf ihrer Seite unter Einstellungen › Maschinen „Verbinden“ oder führen Sie „orchbee machine connect“ aus.',
	'workbench.machines.changeDisconnectedNoFolderNamed':
		'{machine} ist getrennt, und dieser Arbeitsbereich hat dort noch keinen Ordner. Um die Maschine zu verbinden, wählen Sie auf ihrer Seite unter Einstellungen › Maschinen „Verbinden“ oder führen Sie „orchbee machine connect“ aus.',
	'workbench.machines.disconnectedNamed':
		'{machine} ist getrennt. Um die Maschine zu verbinden, wählen Sie auf ihrer Seite unter Einstellungen › Maschinen „Verbinden“ oder führen Sie „orchbee machine connect“ aus.',
	'workbench.machines.changeFailed': 'Die Maschine konnte nicht gewechselt werden.',
	'workbench.machines.moveAlong':
		'Auch {terminals, plural, =0 {} one {# inaktives Terminal} other {# inaktive Terminals}}{both, select, true { und } other {}}{pages, plural, =0 {} one {# Webseite} other {# Webseiten}} verschieben',
	'workbench.machines.moveAlongUntold':
		'Auch seine inaktiven Terminals{pages, plural, =0 {} one { und # Webseite} other { und # Webseiten}} verschieben',
	'workbench.machines.moveConfirm': 'Verschieben',
	'workbench.machines.moveLeft':
		'{failed, plural, =0 {} one {{failedNames} konnte nicht verschoben werden{reason, select, disconnected {; {machine} ist getrennt} limit {; diese Sitzung hat ihr Terminal-Limit erreicht} other {}}.} other {{failedNames} konnten nicht verschoben werden{reason, select, disconnected {; {machine} ist getrennt} limit {; diese Sitzung hat ihr Terminal-Limit erreicht} other {}}.}}{running, plural, =0 {} one {{failed, plural, =0 {} other { }}{runningNames} führt gerade etwas aus und bleibt daher an Ort und Stelle.} other {{failed, plural, =0 {} other { }}{runningNames} führen gerade etwas aus und bleiben daher an Ort und Stelle.}}',
	'workbench.machines.moveName': '„{name}“{count, plural, =1 {} other { (#)}}',
	'workbench.machines.moveNamesMore': '{count, plural, one {# weiteres Element} other {# weitere}}',
	'workbench.machines.moveNewTerminals': 'Neue Terminals werden dort geöffnet.',
	'workbench.machines.movePages':
		'{count, plural, one {{names} wird dort neu geladen.} other {{names} werden dort neu geladen.}}',
	'workbench.machines.moveReading': 'Inaktive Terminals werden ermittelt…',
	'workbench.machines.moveRunning':
		'{count, plural, one {{names} führt gerade etwas aus und bleibt an Ort und Stelle.} other {{names} führen gerade etwas aus und bleiben an Ort und Stelle.}}',
	'workbench.machines.moveTerminals':
		'{count, plural, one {{names} startet dort neu, ohne die bisherige Ausgabe.} other {{names} starten dort neu, ohne ihre bisherige Ausgabe.}}',
	'workbench.machines.moveTitle': '„{workspace}“ auf {machine} verschieben?',
	'workbench.machines.moveTitleHere': '„{workspace}“ auf diesen Computer verschieben?',
	'workbench.machines.moveUnknown':
		'{count, plural, one {Ob {names} inaktiv ist, ließ sich nicht feststellen, daher bleibt das Terminal an Ort und Stelle.} other {Ob {names} inaktiv sind, ließ sich nicht feststellen, daher bleiben sie an Ort und Stelle.}}',
	'workbench.machines.moveUntold':
		'Terminals, die etwas ausführen, bleiben an Ort und Stelle; die anderen starten dort neu, ohne ihre bisherige Ausgabe.',
	'workbench.machines.restart': 'Neu starten',
	'workbench.machines.restartStops': '{program} wird beendet. Dateien werden nicht verschoben.',
	'workbench.machines.restartStopsProgram':
		'Das darin laufende Programm wird beendet. Dateien werden nicht verschoben.',
	'workbench.machines.restartTitle': 'Dieses Terminal auf {machine} neu starten?',
	'workbench.machines.restartTitleHere': 'Dieses Terminal auf diesem Computer neu starten?',
	'workbench.machines.terminals': '{count, plural, one {# Terminal} other {# Terminals}}',
	'workbench.workspaces.moveToProject': 'In Projekt verschieben',
	'workbench.workspaces.createProject': 'Neues Projekt und verschieben',
	'workbench.workspaces.ungroup': 'Aus Projekt entfernen',
	'workbench.workspaces.menu.close': 'Schließen',
	'workbench.workspaces.menu.newProject': 'Neues Projekt…',
	'workbench.workspaces.menu.rename': 'Umbenennen',
	'workbench.workspaces.rename.title': 'Arbeitsbereich umbenennen',
	'workbench.projects.menu.dissolve': 'Gruppierung aufheben',
	'workbench.projects.menu.rename': 'Umbenennen',
	'workbench.projects.rename.title': 'Projekt umbenennen',
	'workbench.names.required': 'Geben Sie einen Namen ein.',
	'workbench.names.tooLong': 'Verwenden Sie höchstens 512 Zeichen.',
	'workbench.names.renameSubmit': 'Umbenennen',
	'workbench.panels.rename.title': 'Panel umbenennen',
	'workbench.panels.rename.menu': 'Umbenennen',
	'workbench.panels.rename.help': 'Leer lassen für den ursprünglichen Namen.',
	'workbench.projects.closeAll': 'Alle Arbeitsbereiche schließen',
	'workbench.projects.close.closing': 'Arbeitsbereiche des Projekts werden geschlossen · {label}',
	'workbench.projects.closeAll.description':
		'Beendet alle Terminals in den Arbeitsbereichen von „{name}“. Das Projekt, die Branches und die Checkouts bleiben erhalten.',
	'workbench.projects.closeAll.title':
		'{count, plural, =0 {Arbeitsbereiche schließen?} =1 {Arbeitsbereich schließen?} other {# Arbeitsbereiche schließen?}}',
	'workbench.sidebar.items.newWorkspace': 'Neuer Arbeitsbereich',
	'workbench.projects.new.name': 'Name',
	'workbench.projects.new.title': 'Neues Projekt',
	'workbench.actions.categories.navigation': 'Navigation',
	'workbench.actions.categories.panels': 'Panels',
	'workbench.actions.categories.projects': 'Projekte',
	'workbench.actions.categories.search': 'Suchen',
	'workbench.actions.categories.terminal': 'Terminal',
	'workbench.actions.categories.tabs': 'Tabs',
	'workbench.actions.categories.view': 'Ansicht',
	'workbench.focus.actions.activeTerminal': 'Aktives Terminal fokussieren',
	'workbench.focus.actions.nextRegion': 'Nächsten Bereich fokussieren',
	'workbench.focus.actions.previousRegion': 'Vorherigen Bereich fokussieren',
	'workbench.focus.actions.sidebar': 'Seitenleiste fokussieren',
	'workbench.focus.actions.tabStrip': 'Tableiste fokussieren',
	'workbench.terminal.actions.closeActive': 'Aktives Terminal schließen',
	'workbench.terminal.actions.fontSize.decrease': 'Schriftgröße im Terminal verringern',
	'workbench.terminal.actions.fontSize.increase': 'Schriftgröße im Terminal erhöhen',
	'workbench.terminal.actions.fontSize.reset': 'Schriftgröße im Terminal zurücksetzen',
	'workbench.rail.label': 'Projekte',
	'workbench.rail.new': 'Neu',
	'workbench.rail.allWorkspaces': 'Alle Arbeitsbereiche',
	'workbench.rail.recents': 'Arbeitsbereiche außerhalb von Projekten',
	'workbench.rail.scopeState': '{scope}, {state}',
	'workbench.rail.more': 'Einstellungen und mehr',
	'workbench.rail.more.inBrowser': '{name}, wird im Systembrowser geöffnet',
	'workbench.rail.more.shortcuts': 'Tastenkombinationen',
	'workbench.rail.more.whatsNew': 'Neuigkeiten',
	'workbench.rail.more.x': 'X (Twitter)',
	'workbench.sidebar.productName': 'Orchbee',
	'workbench.sidebar.label': 'Workbench-Navigation',
	'workbench.sidebar.actions.hide': 'Seitenleiste ausblenden',
	'workbench.sidebar.actions.show': 'Seitenleiste einblenden',
	'workbench.sidebar.actions.toggle': 'Seitenleiste umschalten',
	'workbench.sidebar.items.newTerminal': 'Neues Terminal',
	'workbench.sidebar.items.search': 'Suchen',
	'workbench.sidebar.items.settings': 'Einstellungen',
	'workbench.settings.actions.openSetting': 'Einstellung öffnen',
	'workbench.settings.actions.openFile': 'Einstellungsdatei öffnen',
	'workbench.sidebar.items.shortcuts': 'Tastenkombinationen',
	'workbench.sidebar.items.update': 'Aktualisieren',
	'workbench.sidebar.items.updateTooltip':
		'Zu Orchbee {version} wechseln. Terminals laufen weiter.',
	'workbench.repository.star': 'Auf GitHub einen Stern geben',
	'workbench.repository.starButton': 'Stern geben',
	'workbench.repository.starHint':
		'Gefällt Ihnen Orchbee? Ein Stern auf GitHub hilft anderen, es zu finden.',
	'workbench.update.downloading': 'Orchbee {version} wird heruntergeladen…',
	'workbench.update.downloadingProgress':
		'Orchbee {version} wird heruntergeladen… {progress, number, percent}',
	'workbench.update.keepsRunning': 'Terminals und Agenten laufen weiter.',
	'workbench.update.name': 'Auf Orchbee {version} aktualisieren',
	'workbench.update.newVersionAt': '{place}, neue Version verfügbar',
	'workbench.update.notice.session': 'Die Sitzung braucht ein Update',
	'workbench.update.notice.title': 'Neue Version verfügbar',
	'workbench.update.stopped.backgroundPrograms':
		'Wartet auf das Ende eines konfigurierten Befehls oder Plug-in-Auftrags.',
	'workbench.update.stopped.busy': 'Wartet auf das Ende eines anderen Updates der Sitzung.',
	'workbench.update.stopped.checkFailed': 'Nach Updates konnte nicht gesucht werden.',
	'workbench.update.stopped.clients': 'Wartet darauf, dass ein älteres Orchbee beendet wird.',
	'workbench.update.stopped.downloadFailed': 'Download fehlgeschlagen.',
	'workbench.update.stopped.hostRequired':
		'Wartet auf Sie: Dieses Update startet alle Terminals neu.',
	'workbench.update.stopped.installFailed': 'Das Update konnte nicht installiert werden.',
	'workbench.update.stopped.launchFailed': 'Die neue Version konnte nicht geöffnet werden.',
	'workbench.update.stopped.other': 'Das Update der Sitzung wurde nicht abgeschlossen.',
	'workbench.update.switching': 'Wechsel zu Orchbee {version}…',
	'workbench.update.unavailable': 'Derzeit gibt es nichts zu aktualisieren.',
	'workbench.update.installing': 'Update wird installiert…',
	'workbench.update.installFailed':
		'Das Update konnte nicht installiert werden. Versuchen Sie es erneut oder führen Sie orchbee update aus.',
	'workbench.update.failed':
		'Die neue Version konnte nicht geöffnet werden. Klicken Sie auf „Aktualisieren“, um es erneut zu versuchen.',
	'workbench.update.failedSessionStopped':
		'Die neue Version konnte nach dem Beenden der Sitzung nicht geöffnet werden. Klicken Sie auf „Erneut verbinden“, um sie wieder zu starten.',
	'workbench.update.hostReplacementWithdrawn':
		'Die Sitzung wurde inzwischen aktualisiert. Es werden keine Terminals neu gestartet.',
	'workbench.update.waiting.backgroundPrograms':
		'Die Sitzung führt eine ältere Version von Orchbee aus, solange darin ein konfigurierter Befehl oder ein Plug-in-Auftrag läuft. Klicken Sie auf „Aktualisieren“, sobald er beendet ist.',
	'workbench.update.waiting.backgroundProgramsByItself':
		'Die Sitzung führt eine ältere Version von Orchbee aus, solange darin ein konfigurierter Befehl oder ein Plug-in-Auftrag läuft. Sobald er beendet ist, aktualisiert sich die Sitzung selbst.',
	'workbench.update.waiting.busy':
		'Die Sitzung führt eine ältere Version von Orchbee aus, solange ein anderes Update für sie noch läuft. Klicken Sie auf „Aktualisieren“, sobald es abgeschlossen ist.',
	'workbench.update.waiting.busyByItself':
		'Die Sitzung führt eine ältere Version von Orchbee aus, solange ein anderes Update für sie noch läuft. Sobald es abgeschlossen ist, aktualisiert sich die Sitzung selbst.',
	'workbench.update.waiting.clients':
		'Die Sitzung führt eine ältere Version von Orchbee aus, weil eine ältere Orchbee-Version mit ihr verbunden ist. Beenden Sie diese und klicken Sie dann auf „Aktualisieren“.',
	'workbench.update.waiting.clientsByItself':
		'Die Sitzung führt eine ältere Version von Orchbee aus, weil eine ältere Orchbee-Version mit ihr verbunden ist. Sobald Sie diese beenden, aktualisiert sich die Sitzung selbst.',
	'workbench.update.waiting.hostRequired':
		'Beim Aktualisieren der Sitzung werden alle Terminals neu gestartet, daher wartet sie auf Sie: Klicken Sie auf „Aktualisieren“, wenn Sie bereit sind.',
	'workbench.update.waiting.other':
		'Die Sitzung führt noch eine ältere Version von Orchbee aus, weil ihr Update nicht abgeschlossen wurde. Klicken Sie auf „Aktualisieren“, um es erneut zu versuchen.',
	'workbench.update.machines':
		'Orchbee wird auf {count, plural, one {# Maschine} other {# Maschinen}} aktualisiert…',
	'workbench.update.session.updating':
		'Die Sitzung wird auf Orchbee {version} aktualisiert. Terminals laufen weiter.',
	'workbench.update.session.backgroundPrograms':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, solange darin ein konfigurierter Befehl oder ein Plug-in-Auftrag läuft. Klicken Sie auf „Aktualisieren“, sobald er beendet ist.',
	'workbench.update.session.backgroundProgramsByItself':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, solange darin ein konfigurierter Befehl oder ein Plug-in-Auftrag läuft. Sobald er beendet ist, aktualisiert sich die Sitzung selbst.',
	'workbench.update.session.busy':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, solange ein anderes Update für sie noch läuft. Klicken Sie auf „Aktualisieren“, sobald es abgeschlossen ist.',
	'workbench.update.session.busyByItself':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, solange ein anderes Update für sie noch läuft. Sobald es abgeschlossen ist, aktualisiert sich die Sitzung selbst.',
	'workbench.update.session.clients':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, weil eine ältere Orchbee-Version mit ihr verbunden ist. Beenden Sie diese und klicken Sie dann auf „Aktualisieren“.',
	'workbench.update.session.clientsByItself':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, weil eine ältere Orchbee-Version mit ihr verbunden ist. Sobald Sie diese beenden, aktualisiert sich die Sitzung selbst.',
	'workbench.update.session.hostRequired':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus. Beim Aktualisieren werden alle Terminals neu gestartet, daher wartet sie auf Sie: Klicken Sie auf „Aktualisieren“, wenn Sie bereit sind.',
	'workbench.update.session.other':
		'Die Sitzung führt noch Orchbee {sessionVersion} aus, weil ihr Update nicht abgeschlossen wurde. Klicken Sie auf „Aktualisieren“, um es erneut zu versuchen.',
	'workbench.update.terminalsLeft.notice':
		'{count, plural, offset:1 =1 {„{title}“ ({workspace}) konnte nicht zur neuen Version wechseln. Es läuft mit der alten Version weiter.} one {„{title}“ ({workspace}) und # weiteres Terminal konnten nicht zur neuen Version wechseln. Sie laufen mit der alten Version weiter.} other {„{title}“ ({workspace}) und # weitere Terminals konnten nicht zur neuen Version wechseln. Sie laufen mit der alten Version weiter.}}',
	'workbench.update.terminalsLeft.action':
		'{count, plural, =1 {Terminal anzeigen} other {Terminals anzeigen}}',
	'workbench.update.terminalsLeft.title': 'Terminals mit der alten Version',
	'workbench.update.terminalsLeft.description':
		'Sie laufen unverändert weiter. Ein Neustart beendet das darin laufende Programm. An seiner Stelle startet ein neues Terminal in seinem Ordner mit der neuen Version. Ist „Terminals nach Neustart wiederherstellen“ aktiviert, zeigt es die frühere Ausgabe an. Ein unterstützter Agent setzt stattdessen seine Unterhaltung fort.',
	'workbench.update.terminalsLeft.goTo': 'Gehe zu',
	'workbench.update.terminalsLeft.restart': 'Neu starten',
	'workbench.update.terminalsLeft.restarting': 'Wird neu gestartet…',
	'workbench.update.terminalsLeft.restartFailed':
		'Der Neustart ist fehlgeschlagen. Es läuft mit der alten Version weiter.',
	'workbench.update.terminalsLeft.restartAll': 'Alle neu starten',
	'workbench.update.terminalsLeft.close': 'Schließen',
	'workbench.update.hostReplacement.title': 'Terminals für das Update neu starten?',
	'workbench.update.hostReplacement.description':
		'Bei diesem Update können die Terminals nicht weiterlaufen. Jedes Terminal startet in seinem Ordner neu, und die darin laufenden Programme werden beendet.',
	'workbench.update.hostReplacement.confirm': 'Neu starten',
	'workbench.actions.unavailable': 'Das ist gerade nicht verfügbar.',
	'workbench.tabs.rename.notApplied': 'Der Tab konnte nicht umbenannt werden.',
	'workbench.tabs.move.notApplied': 'Der Tab konnte nicht verschoben werden.',
	'workbench.tabs.move.menu': 'Verschieben nach',
	'workbench.tabs.move.action': 'Tab verschieben nach…',
	'workbench.tabs.switch.notApplied': 'Der Tab konnte nicht gewechselt werden.',
	'workbench.panels.move.notApplied': 'Das Panel konnte nicht verschoben werden.',
	'workbench.panels.split.notApplied': 'Das Panel konnte nicht geteilt werden.',
	'workbench.panels.split.limit':
		'Hier konnte nicht geteilt werden: Es gibt bereits zu viele Teilungen. Wählen Sie eine andere Stelle oder einen neuen Tab.',
	'workbench.terminal.paths.notInserted':
		'Die Pfade konnten nicht in das Terminal eingefügt werden.',
	'workbench.projects.create.notApplied': 'Das Projekt konnte nicht erstellt werden.',
	'workbench.projects.rename.notApplied': 'Das Projekt konnte nicht umbenannt werden.',
	'workbench.workspaces.rename.notApplied': 'Der Arbeitsbereich konnte nicht umbenannt werden.',
	'workbench.workspaces.create.notApplied': 'Der Arbeitsbereich konnte nicht erstellt werden.',
	'workbench.tab.close.notApplied': 'Der Tab konnte nicht geschlossen werden.',
	'workbench.panel.close.notApplied': 'Das Panel konnte nicht geschlossen werden.',
	'workbench.sidebar.environment.development': 'Dev',
	'workbench.sidebar.environment.test': 'Test',
	'workbench.sidebar.environment.developmentCheckout':
		'Entwicklungs-Build aus dem Checkout {checkout}',
	'workbench.sidebar.environment.testCheckout': 'Test-Build aus dem Checkout {checkout}',
	'workbench.sidebar.sections.project': 'Arbeitsbereiche',
	'workbench.sidebar.sections.recents': 'Arbeitsbereiche',
	'workbench.recents.actions.collapse': 'Arbeitsbereiche reduzieren',
	'workbench.recents.actions.expand': 'Arbeitsbereiche erweitern',
	'workbench.recents.actions.toggleExpansion': 'Arbeitsbereiche erweitern/reduzieren',
	'workbench.sidebar.drop.endOfProjects': 'Ende der Projekte',
	'workbench.projects.actions.collapse': 'Projekt reduzieren',
	'workbench.projects.actions.create': 'Projekt erstellen',
	'workbench.projects.actions.createWorkspace': 'Neuer Arbeitsbereich',
	'workbench.projects.actions.expand': 'Projekt erweitern',
	'workbench.projects.actions.manage': 'Projekt verwalten…',
	'workbench.projects.actions.new': 'Neues Projekt…',
	'workbench.projects.actions.options': 'Projektoptionen',
	'workbench.projects.actions.remove': 'Gruppierung aufheben',
	'workbench.projects.actions.reorder': 'Projekt neu anordnen',
	'workbench.sidebar.actions.chooseScope': 'Projekt für die Seitenleiste wählen',
	'workbench.projects.actions.toggleExpansion': 'Projekt erweitern/reduzieren',
	'workbench.projects.create.description': 'In diesem Ordner öffnet sich ein Terminal.',
	'workbench.projects.create.path': 'Ordnerpfad',
	'workbench.projects.create.pathDescription':
		'Geben Sie einen absoluten Pfad ein. Der Browser kann nicht prüfen, ob er existiert.',
	'workbench.projects.create.pathOnMachine':
		'Ein Ordner auf {machine}.{home, select, known { ~ ist dort der Benutzerordner.} other {}}',
	'workbench.projects.create.pathPlaceholder': '/path/to/project',
	'workbench.projects.create.title': 'Ordner öffnen',
	'workbench.projects.folderAcquisition.failure.busy':
		'Es wird bereits ein anderer Ordner ausgewählt.',
	'workbench.projects.folderAcquisition.failure.controlUnavailable':
		'Die Ordnerauswahl von Desktop ist nicht mehr verfügbar. Versuchen Sie es erneut, sobald das Fenster wieder verbunden ist.',
	'workbench.projects.folderAcquisition.failure.dialogFailed':
		'Die Ordnerauswahl des Systems konnte nicht geöffnet werden.',
	'workbench.projects.folderAcquisition.failure.dismiss': 'OK',
	'workbench.projects.folderAcquisition.failure.title':
		'Der Ordner konnte nicht hinzugefügt werden',
	'workbench.projects.folderAcquisition.failure.validationFailed':
		'Der ausgewählte Ordner konnte nicht geprüft werden.',
	'workbench.resource.actions.cancel': 'Abbrechen',
	'workbench.resource.actions.close': 'Schließen',
	'workbench.resource.actions.create': 'Erstellen',
	'workbench.workspaces.actions.delete': 'Arbeitsbereich schließen',
	'workbench.workspaces.actions.activate': 'Arbeitsbereich aktivieren',
	'workbench.workspaces.actions.manage': 'Arbeitsbereich verwalten…',
	'workbench.workspaces.actions.options': 'Optionen für Arbeitsbereich',
	'workbench.workspaces.actions.reorder': 'Arbeitsbereich neu anordnen',
	'workbench.workspaces.agents.actions.collapse':
		'{count, plural, one {# Agent} other {# Agenten}} in {workspace} ausblenden',
	'workbench.workspaces.agents.actions.expand':
		'{count, plural, one {# Agent} other {# Agenten}} in {workspace} anzeigen',
	'workbench.workspaces.agents.actions.navigate': 'Agent öffnen',
	'workbench.workspaces.agents.count':
		'{count, plural, one {# aktiver Agent} other {# aktive Agenten}}',
	'workbench.workspaces.agents.location': '{tab} · Panel {panel} · {terminal}',
	'workbench.workspaces.agents.location.childTerminal': 'Terminal {position}',
	'workbench.workspaces.agents.location.primaryTerminal': 'Hauptterminal',
	'workbench.workspaces.agents.navigationLabel': '{provider}, {status}, {location}',
	'workbench.workspaces.agents.navigationUnavailable': 'Dieser Agent ist nicht mehr verfügbar',
	'workbench.workspaces.close.changed':
		'Der Arbeitsbereich konnte nicht geschlossen werden, weil er sich geändert hat.',
	'workbench.workspaces.close.closing': 'Arbeitsbereich wird geschlossen · {label}',
	'workbench.workspaces.confirmDelete.description':
		'Beendet alle Terminals in „{name}“. Branches und Checkouts bleiben erhalten.',
	'workbench.workspaces.confirmDelete.title': 'Arbeitsbereich schließen?',
	'workbench.workspaces.empty.directory': 'Verzeichnis: {path}',
	'workbench.workspaces.empty.noDirectory': 'Kein Verzeichnis konfiguriert.',
	'workbench.workspaces.empty.startAgent': 'Agent starten',
	'workbench.workspaces.git.added':
		'{count, plural, one {# Zeile hinzugefügt} other {# Zeilen hinzugefügt}}',
	'workbench.workspaces.git.removed':
		'{count, plural, one {# Zeile entfernt} other {# Zeilen entfernt}}',
	'workbench.workspaces.machineBlocked': 'Blockiert',
	'workbench.workspaces.machineDisconnected': 'Getrennt',
	'workbench.workspaces.names.default': 'Arbeitsbereich',
	'workbench.workspaces.setup.directoryRefused.inaccessible':
		'Auf diesen Ordner kann nicht zugegriffen werden.',
	'workbench.workspaces.setup.directoryRefused.missing': 'Dieser Ordner existiert nicht.',
	'workbench.workspaces.setup.directoryRefused.notADirectory': 'Dieser Pfad ist kein Ordner.',
	'workbench.workspaces.setup.directoryRefused.unavailable':
		'Dieser Ordner kann nicht verwendet werden.',
	'workbench.workspaces.setup.directoryRefusedNotice.inaccessible':
		'{path} konnte nicht verwendet werden: Auf den Ordner kann nicht zugegriffen werden.',
	'workbench.workspaces.setup.directoryRefusedNotice.missing':
		'{path} konnte nicht verwendet werden: Der Ordner existiert nicht.',
	'workbench.workspaces.setup.directoryRefusedNotice.notADirectory':
		'{path} konnte nicht verwendet werden: Es ist kein Ordner.',
	'workbench.workspaces.setup.directoryRefusedNotice.unavailable':
		'{path} konnte nicht verwendet werden.',
	'workbench.workspaces.setup.notApplied': 'Die Änderung konnte nicht übernommen werden.',
	'workbench.workspaces.setup.outcomeUnknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'workbench.workspaces.setup.stale':
		'Die Änderung konnte nicht übernommen werden, weil sich zuvor etwas anderes geändert hat.',
	'workbench.search.dialog.title': 'Orchbee durchsuchen',
	'workbench.search.dialog.description':
		'Finden Sie Agenten, Arbeitsbereiche, Aktionen, Einstellungen und Dateien, und öffnen oder führen Sie dann das ausgewählte Ergebnis aus.',
	'workbench.search.filters.label': 'Suchfilter',
	'workbench.search.filters.all': 'Alle',
	'workbench.search.filters.agents': 'Agenten',
	'workbench.search.filters.workspaces': 'Arbeitsbereiche',
	'workbench.search.filters.actions': 'Aktionen',
	'workbench.search.filters.settings': 'Einstellungen',
	'workbench.search.filters.files': 'Dateien',
	'workbench.search.input.all':
		'Agenten, Arbeitsbereiche, Aktionen, Einstellungen und Dateien durchsuchen…',
	'workbench.search.input.agents': 'Agenten durchsuchen…',
	'workbench.search.input.workspaces': 'Arbeitsbereiche durchsuchen…',
	'workbench.search.input.actions': 'Aktionen durchsuchen…',
	'workbench.search.input.settings': 'Einstellungen durchsuchen…',
	'workbench.search.input.files': 'Dateien nach Name suchen…',
	'workbench.search.results.label': 'Suchergebnisse',
	'workbench.search.results.count':
		'{count, plural, =0 {Keine Ergebnisse} one {# Ergebnis} other {# Ergebnisse}}',
	'workbench.search.searching': 'Wird gesucht…',
	'workbench.search.groups.top': 'Bester Treffer',
	'workbench.search.groups.recent': 'Zuletzt verwendet',
	'workbench.search.groups.suggested': 'Vorgeschlagen',
	'workbench.search.groups.waiting': 'Wartet auf Sie',
	'workbench.search.showAll.agents': 'Alle {count} Agenten anzeigen',
	'workbench.search.showAll.workspaces': 'Alle {count} Arbeitsbereiche anzeigen',
	'workbench.search.showAll.actions': 'Alle {count} Aktionen anzeigen',
	'workbench.search.showAll.settings': 'Alle {count} Einstellungen anzeigen',
	'workbench.search.showAll.files': 'Alle {count} Dateien anzeigen',
	'workbench.search.noMatch.all': 'Nichts entspricht „{query}“',
	'workbench.search.noMatch.agents': 'Keine Agenten entsprechen „{query}“',
	'workbench.search.noMatch.workspaces': 'Keine Arbeitsbereiche entsprechen „{query}“',
	'workbench.search.noMatch.actions': 'Keine Aktionen entsprechen „{query}“',
	'workbench.search.noMatch.settings': 'Keine Einstellungen entsprechen „{query}“',
	'workbench.search.noMatch.files': 'Keine Dateien entsprechen „{query}“',
	'workbench.search.noMatch.options': 'Keine Optionen entsprechen „{query}“',
	'workbench.search.searchAll':
		'{count, plural, =0 {Überall nach „{query}“ suchen} one {Überall nach „{query}“ suchen (# Ergebnis)} other {Überall nach „{query}“ suchen (# Ergebnisse)}}',
	'workbench.search.find.terminal': '„{query}“ im Terminal suchen',
	'workbench.search.find.files': '„{query}“ in Dateien suchen',
	'workbench.search.empty.all': 'Noch nichts anzuzeigen',
	'workbench.search.empty.agents': 'Keine Agenten',
	'workbench.search.empty.workspaces': 'Keine Arbeitsbereiche',
	'workbench.search.empty.actions': 'Keine Aktionen',
	'workbench.search.empty.settings': 'Keine Einstellungen',
	'workbench.search.empty.files': 'Geben Sie einen Dateinamen ein, um die Datei zu finden',
	'workbench.search.empty.filesIn': 'Geben Sie einen Dateinamen ein, um {workspace} zu durchsuchen',
	'workbench.search.goToLine.noEditor':
		'Öffnen Sie zuerst einen Texteditor, um zu einer Zeile zu wechseln.',
	'workbench.search.providers.loading': '{provider} wird durchsucht…',
	'workbench.search.providers.failed': '{provider} konnte nicht durchsucht werden.',
	'workbench.search.providers.retry': 'Wiederholen',
	'workbench.search.providers.files': 'Dateien',
	'workbench.search.files.offline':
		'{machine} ist nicht verbunden, daher können die Dateien dort nicht durchsucht werden.',
	'workbench.search.files.limited':
		'Die ersten {count} Dateien werden angezeigt. Tippen Sie weiter, um die Auswahl einzugrenzen.',
	'workbench.search.workspace.current': 'Aktuell',
	'workbench.search.machine.notConnected': 'Nicht verbunden',
	'workbench.notifications.close': 'Benachrichtigung schließen',
	'workbench.quickInput.busy': 'Wird verarbeitet…',
	'workbench.quickInput.cancel': 'Abbrechen',
	'workbench.quickInput.label': 'Schnelleingabe',
	'workbench.quickInput.noMatches': 'Keine übereinstimmenden Elemente',
	'workbench.quickInput.ok': 'OK',
	'workbench.quickInput.selectedCount': '{count} ausgewählt',
	'workbench.quickInput.step': 'Schritt {current} von {total}',
	'workbench.search.actions.needsContext':
		'Öffnen Sie das zugehörige Element, bevor Sie diese Aktion ausführen.',
	'workbench.search.arguments.prompt': 'Option für {action} auswählen',
	'workbench.search.arguments.placeholder': 'Optionen durchsuchen…',
	'workbench.search.footer.select': 'Auswählen',
	'workbench.search.footer.run': 'Ausführen',
	'workbench.search.footer.openSetting': 'In Einstellungen öffnen',
	'workbench.search.footer.openFile': 'Datei öffnen',
	'workbench.search.footer.goToAgent': 'Zum Agenten wechseln',
	'workbench.search.footer.switchWorkspace': 'Zum Arbeitsbereich wechseln',
	'workbench.search.footer.showAll': 'Alle anzeigen',
	'workbench.search.footer.searchAll': 'Überall suchen',
	'workbench.search.footer.find': 'Suchen',
	'workbench.search.footer.filter': 'Filtern',
	'workbench.search.footer.back': 'Zurück',
	'workbench.search.footer.close': 'Schließen',
	'workbench.search.footer.confirm': 'Bestätigen',
	'workbench.search.footer.toggle': 'Umschalten',
	'workbench.panels.actions.cancel': 'Abbrechen',
	'workbench.panels.actions.close': 'Schließen',
	'workbench.panels.actions.equalize': 'Panels gleichmäßig verteilen',
	'workbench.panels.actions.maximize': 'Maximieren / Wiederherstellen',
	'workbench.panels.actions.activateChild': 'Terminal anzeigen',
	'workbench.panels.actions.showMainTerminal': 'Hauptterminal anzeigen',
	'workbench.panels.actions.selectNextChildTerminal': 'Nächstes Unterterminal auswählen',
	'workbench.panels.actions.selectPreviousChildTerminal': 'Vorheriges Unterterminal auswählen',
	'workbench.panels.actions.toggleChildTerminal': 'Unterterminal ein-/ausblenden',
	'workbench.panels.actions.focus': 'Panel fokussieren',
	'workbench.panels.actions.focusDown': 'Panel darunter fokussieren',
	'workbench.panels.actions.focusLeft': 'Panel links fokussieren',
	'workbench.panels.actions.focusByPosition': 'Panel nach Position fokussieren',
	'workbench.panels.actions.focusNext': 'Nächstes Panel fokussieren',
	'workbench.panels.actions.focusPrevious': 'Vorheriges Panel fokussieren',
	'workbench.panels.actions.focusLast': 'Zurück zum zuletzt fokussierten Panel',
	'workbench.panels.actions.focusRight': 'Panel rechts fokussieren',
	'workbench.panels.actions.focusUp': 'Panel darüber fokussieren',
	'workbench.panels.actions.focusVisible': 'Panel visuell fokussieren',
	'workbench.panels.actions.move': 'Panel verschieben',
	'workbench.panels.actions.moveDown': 'Panel nach unten verschieben',
	'workbench.panels.actions.moveLeft': 'Panel nach links verschieben',
	'workbench.panels.actions.moveRight': 'Panel nach rechts verschieben',
	'workbench.panels.actions.moveUp': 'Panel nach oben verschieben',
	'workbench.panels.actions.resize': 'Panelgröße ändern',
	'workbench.panels.actions.resizeChild': 'Größe des Unterterminals ändern',
	'workbench.panels.actions.resizeDown': 'Paneltrenner nach unten verschieben',
	'workbench.panels.actions.resizeLeft': 'Paneltrenner nach links verschieben',
	'workbench.panels.actions.resizeRight': 'Paneltrenner nach rechts verschieben',
	'workbench.panels.actions.resizeUp': 'Paneltrenner nach oben verschieben',
	'workbench.panels.actions.more': 'Paneloptionen',
	'workbench.panels.actions.split': 'Panel teilen',
	'workbench.panels.actions.splitAbove': 'Nach oben teilen',
	'workbench.panels.actions.splitBelow': 'Nach unten teilen',
	'workbench.panels.actions.splitLeft': 'Nach links teilen',
	'workbench.panels.actions.splitRight': 'Nach rechts teilen',
	'workbench.panels.actions.swapVisible': 'Panel visuell tauschen',
	'workbench.panels.actions.toggleMaximization': 'Maximieren / Wiederherstellen',
	'workbench.panels.menu.maximize': 'Maximieren',
	'workbench.panels.menu.restore': 'Wiederherstellen',
	'workbench.panels.visualSelection.focusLabel':
		'Wählen Sie ein Panel zum Fokussieren. Geben Sie seine Kennung ein oder drücken Sie Esc zum Abbrechen.',
	'workbench.panels.visualSelection.focusTarget': 'Panel {label} fokussieren',
	'workbench.panels.visualSelection.start': 'Panel visuell auswählen',
	'workbench.panels.visualSelection.swapLabel':
		'Wählen Sie ein Panel zum Tauschen. Geben Sie seine Kennung ein oder drücken Sie Esc zum Abbrechen.',
	'workbench.panels.visualSelection.swapTarget': 'Mit Panel {label} tauschen',
	'workbench.panels.close.lastPanel':
		'Dies ist das letzte Panel des Tabs, daher wird auch der Tab geschlossen.',
	'workbench.panels.close.tab': 'Tab: {tab}',
	'workbench.panels.close.title': 'Panel schließen?',
	'workbench.panels.update.notApplied': 'Das Panel konnte nicht geändert werden.',
	'workbench.panels.resize.failed': 'Die Panelgröße konnte nicht geändert werden.',
	'workbench.panels.resize.outcomeUnknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'workbench.panels.childTerminals.label': 'Unterterminals in diesem Panel',
	'workbench.tabs.close.cancelled':
		'Der Tab konnte nicht geschlossen werden, weil er sich geändert hat.',
	'workbench.tabs.close.closing': '{label} · Wird geschlossen',
	'workbench.tabs.close.failed': '{label} konnte nicht geschlossen werden.',
	'workbench.close.warning':
		'{impact, select, running {Beendet {running, plural, one {# Terminal} other {# Terminals}}.} ended {Verwirft die Ausgabe von {ended, plural, one {# beendeten Terminal} other {# beendeten Terminals}}.} mixed {Beendet {running, plural, one {# Terminal} other {# Terminals}} und verwirft die Ausgabe von {ended, plural, one {# beendeten} other {# beendeten}}.} other {Beendet die zugehörigen Terminals.}}',
	'workbench.close.stopAsking': 'Nicht mehr fragen',
	'workbench.close.stopAsking.effect':
		'Tabs und Panels werden dann sofort geschlossen. Sie können das in den Einstellungen ändern.',
	'workbench.close.stopAsking.notSaved':
		'Die Einstellung konnte nicht gespeichert werden. Beim nächsten Schließen wird wieder gefragt.',
	'workbench.tabs.close.description':
		'{names}{more, plural, =0 {} =1 { … und 1 weiterer Tab} other { … und # weitere Tabs}}\n{warning}',
	'workbench.tabs.close.notApplied': 'Die Tabs konnten nicht geschlossen werden.',
	'workbench.tabs.create.notCreated': 'Der Tab konnte nicht erstellt werden.',
	'workbench.tabs.create.profileUnavailable':
		'Das Terminal konnte nicht erstellt werden. Prüfen Sie sein Profil in den Einstellungen.',
	'workbench.tabs.duplicate.notCreated': 'Die Tabs konnten nicht dupliziert werden.',
	'workbench.tabs.update.notApplied': 'Die Tabs konnten nicht geändert werden.',
	'workbench.tabs.close.setProgress': 'Tabs werden geschlossen…',
	'workbench.tabs.close.setStopped': 'Nicht alle Tabs konnten geschlossen werden.',
	'workbench.tabs.close.title': '{count, plural, =1 {Tab schließen?} other {# Tabs schließen?}}',
	'workbench.tabs.label': 'Terminal-Tabs',
	'workbench.tabs.mobile.all': 'Tabs',
	'workbench.tabs.mobile.allLabel': 'Tabs, {count} geöffnet',
	'workbench.tabs.mobile.current': '{name}, aktueller Tab; alle Tabs anzeigen',
	'workbench.tabs.titles.commandPrompt': 'Eingabeaufforderung',
	'workbench.tabs.titles.loading': 'Wird geladen…',
	'workbench.tabs.titles.new': 'Neuer Tab',
	'workbench.tabs.titles.newConversation': 'Neue Unterhaltung',
	'workbench.tabs.titles.position': 'Tab {position}',
	'workbench.tabs.titles.terminal': 'Terminal',
	'workbench.tabs.actions.new': 'Neuer Tab',
	'workbench.tabs.actions.newCurrentDirectory': 'Neuer Tab im aktuellen Verzeichnis',
	'workbench.tabs.actions.newBelow': 'Neuer Tab darunter',
	'workbench.tabs.actions.newFile': 'Neue Datei',
	'workbench.tabs.actions.newToRight': 'Neuer Tab rechts',
	'workbench.tabs.actions.close': 'Schließen',
	'workbench.tabs.actions.closeActive': 'Tab schließen…',
	'workbench.tabs.actions.closeBelow': 'Tabs darunter schließen…',
	'workbench.tabs.actions.closeToRight': 'Tabs rechts schließen…',
	'workbench.tabs.actions.duplicate': 'Duplizieren',
	'workbench.tabs.actions.duplicateActive': 'Tab duplizieren',
	'workbench.tabs.actions.select': 'Tab auswählen',
	'workbench.tabs.actions.selectNext': 'Nächsten Tab auswählen',
	'workbench.tabs.actions.selectPrevious': 'Vorherigen Tab auswählen',
	'workbench.tabs.actions.move': 'Tab verschieben',
	'workbench.tabs.actions.moveBackward': 'Aktiven Tab nach hinten verschieben',
	'workbench.tabs.actions.moveForward': 'Aktiven Tab nach vorne verschieben',
	'workbench.tabs.actions.rename': 'Tab umbenennen',
	'workbench.tabs.actions.moveGroup': 'Tabgruppe verschieben',
	'workbench.tabs.actions.setGroupCollapsed': 'Reduzierungsstatus der Tabgruppe festlegen',
	'workbench.tabs.actions.pin': 'Anheften',
	'workbench.tabs.actions.moveToGroup': 'Tabs in Gruppe verschieben',
	'workbench.tabs.actions.updateGroup': 'Tabgruppe aktualisieren',
	'workbench.tabs.actions.newGroup': 'Neue Gruppe',
	'workbench.tabs.actions.newInGroup': 'Neuer Tab in Gruppe',
	'workbench.tabs.actions.ungroup': 'Gruppierung aufheben',
	'workbench.tabs.actions.more': 'Weitere Optionen',
	'workbench.tabs.menu.addToGroup':
		'{count, plural, =1 {Zu Gruppe hinzufügen} other {Ausgewählte # Tabs zu Gruppe hinzufügen}}',
	'workbench.tabs.menu.close':
		'{count, plural, =1 {Schließen} other {Ausgewählte # Tabs schließen…}}',
	'workbench.tabs.menu.closeOthers':
		'{count, plural, one {# anderen Tab schließen…} other {# andere Tabs schließen…}}',
	'workbench.tabs.menu.newGroup': 'Neue Gruppe…',
	'workbench.tabs.menu.pin': '{count, plural, =1 {Anheften} other {Ausgewählte # Tabs anheften}}',
	'workbench.tabs.menu.removeFromGroup':
		'{count, plural, =1 {Aus Gruppe entfernen} other {Ausgewählte # Tabs aus Gruppen entfernen}}',
	'workbench.tabs.menu.rename': 'Umbenennen',
	'workbench.tabs.menu.ungroup':
		'{count, plural, one {Gruppierung aufheben, # Tab behalten} other {Gruppierung aufheben, # Tabs behalten}}',
	'workbench.tabs.menu.unpin': '{count, plural, =1 {Lösen} other {Ausgewählte # Tabs lösen}}',
	'workbench.tabs.menus.tab': 'Taboptionen',
	'workbench.tabs.menus.group': 'Gruppenoptionen',
	'workbench.tabs.menus.new': 'Menü „Neuer Tab“',
	'workbench.tabs.profiles.customExecutable': 'Eigene ausführbare Datei',
	'workbench.tabs.profiles.default': 'Standard',
	'workbench.tabs.profiles.systemShell': 'System-Shell',
	'workbench.tabs.groups.collection': 'Tabgruppen',
	'workbench.tabs.groups.unnamed': 'Unbenannte Gruppe',
	'workbench.tabs.groupName.createTitle': 'Neue Tabgruppe',
	'workbench.tabs.groupName.help': 'Leer lassen für eine unbenannte Gruppe.',
	'workbench.tabs.groupName.renameTitle': 'Tabgruppe umbenennen',
	'workbench.tabs.groups.color': 'Gruppenfarbe',
	'workbench.tabs.groups.colors.grey': 'Grau',
	'workbench.tabs.groups.colors.blue': 'Blau',
	'workbench.tabs.groups.colors.red': 'Rot',
	'workbench.tabs.groups.colors.yellow': 'Gelb',
	'workbench.tabs.groups.colors.green': 'Grün',
	'workbench.tabs.groups.colors.pink': 'Pink',
	'workbench.tabs.groups.colors.purple': 'Lila',
	'workbench.tabs.groups.colors.cyan': 'Cyan',
	'workbench.tabs.groups.colors.orange': 'Orange',
	'workbench.tabs.states.previewUnavailable': 'Vorschau nicht verfügbar',
	'workbench.tabs.announcements.closed': '{title} geschlossen',
	'workbench.tabs.announcements.closedMany':
		'{count, plural, one {# Tab} other {# Tabs}} geschlossen',
	'workbench.tabs.announcements.dragComplete':
		'{label} an Position {position} von {count} verschoben',
	'workbench.tabs.announcements.tabMoveCanceled': 'Verschieben des Tabs abgebrochen',
	'workbench.tabs.announcements.groupMoveCanceled': 'Verschieben der Gruppe abgebrochen',
	'workbench.tabs.announcements.groupMoved':
		'{direction, select, left {Gruppe nach links verschoben} right {Gruppe nach rechts verschoben} up {Gruppe nach oben verschoben} other {Gruppe nach unten verschoben}}',
	'workbench.tabs.announcements.movedFirst': 'Tab an die erste Position verschoben',
	'workbench.tabs.announcements.movedLast': 'Tab an die letzte Position verschoben',
	'workbench.tabs.announcements.movedLeft': 'Tab nach links verschoben',
	'workbench.tabs.announcements.movedRight': 'Tab nach rechts verschoben',
	'workbench.tabs.announcements.movedUp': 'Tab nach oben verschoben',
	'workbench.tabs.announcements.movedDown': 'Tab nach unten verschoben',
	'workbench.tabs.accessibility.groupContent':
		'{firstTitle}{remaining, plural, =0 {} one { und # weiterer Tab} other { und # weitere Tabs}}',
	'workbench.tabs.accessibility.groupTooltip':
		'{hasTitle, select, true {{groupTitle} - {contents}} other {{contents}}}',
	'workbench.tabs.accessibility.groupName':
		'{groupTitle}, {tabCount, plural, one {# Tab} other {# Tabs}}{tabTitles}{overflow}{state, select, collapsed {, reduziert} other {, erweitert}}{activity, select, true {, neue Aktivität} other {}}',
	'workbench.tabs.accessibility.groupOverflow': ', + {count} weitere',
	'workbench.tabs.accessibility.groupTabTitle': ', •  {title}',
	'workbench.tabs.accessibility.tabName':
		'{title}{groupKind, select, named {, in Gruppe {groupTitle}} unnamed {, in unbenannter Gruppe} other {}}{pinned, select, true {, angeheftet} other {}}{state, select, discarded {, inaktiver Tab} other {}}',
	'workbench.tabs.accessibility.preview': 'Vorschau',
	'workbench.tabs.accessibility.unsaved': 'nicht gespeicherte Änderungen',
	'workbench.tabs.announcements.groupMembership':
		'Tab {action, select, added {zu} other {aus}} {groupKind, select, named {Gruppe {groupTitle}} other {unbenannter Gruppe}} {action, select, added {hinzugefügt} other {entfernt}}, {contents}',
	'workbench.branches.new': 'Neuer Branch (Worktree)…',
	'workbench.branches.open': 'Vorhandenen Branch öffnen',
	'workbench.branches.onDisk': 'Bereits auf dem Datenträger',
	'workbench.branches.others': 'Andere Branches',
	'workbench.branches.opened': 'bereits geöffnet',
	'workbench.branches.search': 'Branches durchsuchen',
	'workbench.branches.noMatch': 'Keine passenden Branches',
	'workbench.branches.more': 'Mehr Branches: tippen, um sie zu finden',
	'workbench.branches.reading': 'Branches werden gelesen…',
	'workbench.branches.none': 'Keine anderen Branches',
	'workbench.workspaces.actions.openFolder': 'Ordner öffnen…',
	'workbench.workspaces.actions.addRepository': 'Repository hinzufügen…',
	'workbench.worktrees.form.title': 'Neuer Branch in {place}',
	'workbench.worktrees.form.titleUnplaced': 'Neuer Branch',
	'workbench.worktrees.form.addTitle': 'Repository zu {name} hinzufügen',
	'workbench.worktrees.form.name': 'Name',
	'workbench.worktrees.form.nameHelp': 'Benennt den Branch, seinen Ordner und den Arbeitsbereich.',
	'workbench.worktrees.form.nameTakes':
		'Wird zu {branch}, da Branchnamen keine Leerzeichen enthalten.',
	'workbench.worktrees.form.branchExists':
		'Diesen Branch gibt es schon. Er wird unverändert geöffnet.',
	'workbench.worktrees.form.repositories': 'Repositorys',
	'workbench.worktrees.form.from': 'ab {base}',
	'workbench.worktrees.form.hasBranch': 'hat diesen Branch',
	'workbench.worktrees.form.included': 'schon dabei',
	'workbench.worktrees.form.anotherRepository': 'Weiteres Repository…',
	'workbench.worktrees.form.repositoryFolder': 'Ordner des Repositorys',
	'workbench.worktrees.form.noRepository': 'Kein Git-Repository in {path}.',
	'workbench.worktrees.form.open': 'Öffnen',
	'workbench.worktrees.form.add': 'Hinzufügen',
	'workbench.worktrees.form.branchInvalid': 'Verwenden Sie einen gültigen Branchnamen.',
	'workbench.worktrees.form.base': 'Basis',
	'workbench.worktrees.form.baseDefault': 'Standardbasis oder HEAD',
	'workbench.worktrees.form.baseNamed': '{base} oder HEAD',
	'workbench.worktrees.form.baseInvalid': 'Verwenden Sie einen gültigen Branch, Tag oder Commit.',
	'workbench.worktrees.form.options': 'Basis und Speicherort',
	'workbench.worktrees.form.summary': '{base} · {location}',
	'workbench.worktrees.form.path': 'Speicherort',
	'workbench.worktrees.form.pathDefault': 'Absoluter Pfad nur für diesen Worktree',
	'workbench.worktrees.form.settings': 'Standardwerte ändern',
	'workbench.worktrees.form.repositorySettings': 'Einstellungen für dieses Repository',
	'workbench.worktrees.form.keep': 'Als Standard für dieses Repository festlegen',
	'workbench.worktrees.form.keepTogether': 'Als Standard für diese Repositorys festlegen',
	'workbench.worktrees.form.keepLocation': 'Neue Worktrees kommen nach {location}',
	'workbench.worktrees.defaultsNotSaved':
		'Der Standard für dieses Repository konnte nicht gespeichert werden.',
	'workbench.worktrees.form.locationUnavailable':
		'Dieses Repository kann den Speicherort für Worktrees nicht verwenden. Ändern Sie ihn in den Einstellungen.',
	'workbench.worktrees.form.pathInvalid':
		'Geben Sie den vollständigen absoluten Pfad zum neuen Ordner ein (höchstens 4096 Byte).',
	'workbench.worktrees.form.tooLong': 'Verwenden Sie höchstens 1024 Byte.',
	'workbench.worktrees.remove': 'Worktree schließen und entfernen…',
	'workbench.worktrees.reading': 'Repository wird gelesen…',
	'workbench.worktrees.notRepository': 'Nicht in einem Git-Repository',
	'workbench.worktrees.listingUnavailable': 'Branches nicht verfügbar',
	'workbench.worktrees.failure.branchCheckedOut': '{branch} ist in {path} geöffnet.',
	'workbench.worktrees.createRefusedIn':
		'Der Worktree von {repository} konnte nicht erstellt werden. Git: {reason}',
	'workbench.worktrees.failure.folderTaken': '{path} ist nicht leer.',
	'workbench.worktrees.folderKept':
		'Worktrees entfernt. {path} enthält noch anderes und wurde daher beibehalten.',
	'workbench.worktrees.checkingOutFilesOf':
		'{repository}: Dateien werden ausgecheckt… {share, number, percent}',
	'workbench.worktrees.deletingFilesOf':
		'{repository}: Dateien werden gelöscht… {share, number, percent}',
	'workbench.worktrees.removeTitle':
		'{count, plural, one {Worktree entfernen?} other {# Worktrees entfernen?}}',
	'workbench.worktrees.removeTogether':
		'Orchbee schließt „{workspace}“{terminals, plural, =0 {} one { und sein Terminal} other { und seine # Terminals}} und löscht dann {path} mit diesen Worktrees.',
	'workbench.worktrees.removeBranchKept': 'Der Branch {branch} bleibt erhalten.',
	'workbench.worktrees.removeDescription':
		'Orchbee schließt „{workspace}“{terminals, plural, =0 {} one { und sein Terminal} other { und seine # Terminals}} und löscht dann den Checkout unter {path}.{kept, select, true { Der Branch {branch} bleibt erhalten.} other {}}',
	'workbench.worktrees.removeConfirm': 'Entfernen',
	'workbench.worktrees.removeAnyway': 'Trotzdem entfernen',
	'workbench.worktrees.removeReading': 'Checkout und Branch werden geprüft…',
	'workbench.worktrees.removeUncommitted':
		'{kind, select, changed {Der Checkout enthält {changed, plural, one {# geänderte Datei} other {# geänderte Dateien}}, die verloren gehen.} untracked {Der Checkout enthält {untracked, plural, one {# nicht nachverfolgte Datei} other {# nicht nachverfolgte Dateien}}, die verloren gehen.} both {Der Checkout enthält {changed, plural, one {# geänderte Datei} other {# geänderte Dateien}} und {untracked, plural, one {# nicht nachverfolgte Datei} other {# nicht nachverfolgte Dateien}}, die verloren gehen.} many {Der Checkout enthält viele nicht committete Dateien, die verloren gehen.} other {Der Checkout enthält nicht committete Änderungen, die verloren gehen.}}',
	'workbench.worktrees.removeDeleteBranch': 'Auch Branch {branch} löschen',
	'workbench.worktrees.removeBranchState':
		'{state, select, merged {In {target} zusammengeführt.} unique {{count, plural, one {# Commit ist nicht in {target} enthalten und geht verloren} other {# Commits sind nicht in {target} enthalten und gehen verloren}}, wenn der Branch gelöscht wird.} uniqueUntargeted {{count, plural, one {# Commit ist nur auf diesem Branch und geht verloren} other {# Commits sind nur auf diesem Branch und gehen verloren}}, wenn er gelöscht wird.} held {Nicht in {target} zusammengeführt, aber seine Commits sind auch auf anderen Branches oder Tags.} heldUntargeted {Seine Commits sind auch auf anderen Branches oder Tags.} unknown {Nicht in {target} zusammengeführt. Seine Commits können verloren gehen, wenn er gelöscht wird.} other {Seine Commits können verloren gehen, wenn er gelöscht wird.}}',
	'workbench.worktrees.left':
		'{name} ist geschlossen. Die Dateien liegen noch auf dem Datenträger.',
	'workbench.worktrees.leftReopen': 'Erneut öffnen',
	'workbench.worktrees.leftDelete': 'Löschen…',
	'workbench.worktrees.deleteTitle': 'Dateien von „{workspace}“ löschen?',
	'workbench.worktrees.deleteDescription':
		'Orchbee löscht den Checkout unter {path}.{kept, select, true { Der Branch {branch} bleibt erhalten.} other {}}',
	'workbench.worktrees.deleteTogether': 'Orchbee löscht {path} mit diesen Worktrees.',
	'workbench.worktrees.deleteConfirm': 'Löschen',
	'workbench.worktrees.deleteAnyway': 'Trotzdem löschen',
	'workbench.worktrees.branchMoved':
		'Worktree entfernt. Der Branch {branch} hat sich nach Ihrer Bestätigung geändert und wurde daher beibehalten.',
	'workbench.worktrees.branchFailed':
		'Worktree entfernt, aber Git konnte den Branch {branch} nicht löschen.',
	'workbench.worktrees.branchUnknown':
		'Worktree entfernt. Unklar, ob der Branch {branch} gelöscht wurde; prüfen Sie ihn.',
	'workbench.workspaces.creating': 'Arbeitsbereich wird erstellt…',
	'workbench.workspaces.closing': 'Arbeitsbereich wird geschlossen…',
	'workbench.workspaces.updating': 'Arbeitsbereich wird aktualisiert…',
	'workbench.projects.updating': 'Projekt wird aktualisiert…',
	'workbench.terminals.starting': 'Terminal wird gestartet…',
	'workbench.worktrees.creating': 'Worktree wird erstellt…',
	'workbench.worktrees.opening': 'Worktree wird geöffnet…',
	'workbench.worktrees.removing': 'Worktree wird entfernt…',
	'workbench.worktrees.deleting': 'Worktree wird gelöscht…',
	'workbench.worktrees.checkingOutFiles': 'Dateien werden ausgecheckt… {share, number, percent}',
	'workbench.worktrees.deletingFiles': 'Dateien werden gelöscht… {share, number, percent}',
	'workbench.worktrees.outcomeUnknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'workbench.worktrees.createFailed': 'Der Worktree konnte nicht erstellt werden.',
	'workbench.worktrees.openFailed': 'Der Worktree konnte nicht geöffnet werden.',
	'workbench.worktrees.createRefused': 'Der Worktree konnte nicht erstellt werden. Git: {reason}',
	'workbench.worktrees.openRefused': 'Der Worktree konnte nicht geöffnet werden. Git: {reason}',
	'workbench.worktrees.failure.checkoutInUse':
		'Ein anderer Arbeitsbereich verwendet diesen Checkout. Schließen Sie zuerst diesen Arbeitsbereich.',
	'workbench.worktrees.failure.checkoutNotFound':
		'Git führt diesen Checkout nicht mehr als Worktree.',
	'workbench.worktrees.failure.closeIncomplete':
		'Nicht alle Terminals konnten geschlossen werden. Prüfen Sie angeheftete Tabs und Tabgruppen.',
	'workbench.worktrees.failure.configurationUnavailable':
		'Die Worktree-Konfiguration konnte nicht gelesen werden. Führen Sie orchbee config check aus.',
	'workbench.worktrees.failure.denied': 'Dieses Fenster darf keine Worktrees ändern.',
	'workbench.worktrees.failure.directoryInUse':
		'Das Checkout-Verzeichnis wird verwendet oder kann nicht gelöscht werden. Schließen Sie Programme, die es verwenden.',
	'workbench.worktrees.failure.fileInUse':
		'Der Worktree konnte nicht entfernt werden: {program} verwendet {path}. Schließen Sie das Programm und versuchen Sie es dann erneut.',
	'workbench.worktrees.failure.fileInUseUnnamed':
		'Der Worktree konnte nicht entfernt werden: Ein Programm verwendet {path}. Schließen Sie es und versuchen Sie es dann erneut.',
	'workbench.worktrees.failure.folderUnknown':
		'Der Worktree konnte nicht entfernt werden: Git erkennt dieses Verzeichnis nicht als Worktree, deshalb wurde es beibehalten. Den Arbeitsbereich können Sie trotzdem schließen.',
	'workbench.worktrees.failure.folderInUse':
		'Der Worktree konnte nicht entfernt werden: Sein Verzeichnis wird verwendet, zum Beispiel von einem darin geöffneten Terminal oder Editor. Schließen Sie es und versuchen Sie es dann erneut.',
	'workbench.worktrees.failure.dirty':
		'Der Checkout enthält Änderungen oder nicht nachverfolgte Dateien. Committen, stashen oder bereinigen Sie diese.',
	'workbench.worktrees.failure.git':
		'Der Worktree konnte nicht entfernt werden; Git wurde mittendrin abgebrochen.',
	'workbench.worktrees.failure.gitFailed':
		'Git konnte den Checkout nicht entfernen. Wenn ein Programm sein Verzeichnis verwendet, schließen Sie es.',
	'workbench.worktrees.failure.internal':
		'Die Worktree-Änderung konnte nicht abgeschlossen werden.',
	'workbench.worktrees.failure.mainCheckout':
		'Der Haupt-Checkout ist geschützt und kann nicht entfernt werden.',
	'workbench.worktrees.failure.notSubmitted':
		'Orchbee war nicht erreichbar. Es wurde nichts geändert.',
	'workbench.worktrees.failure.sessionStopping':
		'Die Sitzung wird beendet. Versuchen Sie es erneut, nachdem sie neu gestartet wurde.',
	'workbench.worktrees.failure.sourceChanged':
		'Der Checkout oder Arbeitsbereich hat sich geändert. Prüfen Sie ihn, bevor Sie fortfahren.',
	'workbench.worktrees.failure.unsupported':
		'Orchbee auf dieser Maschine unterstützt keine Worktrees.',
	'workbench.worktrees.failure.workerUnavailable':
		'Orchbee ist ausgelastet oder nicht verfügbar. Versuchen Sie es gleich noch einmal.',
	'workbench.configuredCommands.category': 'Konfigurierte Befehle',
	'workbench.configuredCommands.title': '{command}',
	'workbench.configuredCommands.unnamed': 'Konfigurierter Befehl {number}',
	'workbench.configuredCommands.key.took': 'Übernimmt {shortcut} von {action}',
	'workbench.configuredCommands.key.yielded': '{shortcut} ist Ihre Tastenkombination für {action}',
	'workbench.configuredCommands.key.tuiOnly': '{shortcut} funktioniert nur in der TUI',
	'workbench.configuredCommands.failed': '{command} konnte nicht ausgeführt werden.',
	'workbench.configuredCommands.unknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
	'workbench.configuredCommands.refused.busy':
		'{command} konnte nicht ausgeführt werden: Orchbee ist ausgelastet.',
	'workbench.configuredCommands.refused.conflict':
		'{command} konnte nicht ausgeführt werden: Die Konfiguration hat sich geändert.',
	'workbench.configuredCommands.refused.denied':
		'{command} konnte nicht ausgeführt werden: Dieses Fenster darf das nicht.',
	'workbench.configuredCommands.refused.invalidIntent':
		'{command} konnte nicht ausgeführt werden: Seine Konfiguration ist ungültig.',
	'workbench.configuredCommands.refused.notFound':
		'{command} konnte nicht ausgeführt werden: Der Befehl hat sich geändert.',
	'workbench.configuredCommands.refused.sessionMismatch':
		'{command} konnte nicht ausgeführt werden: Die Sitzung hat sich geändert.',
	'workbench.configuredCommands.refused.sourceExited':
		'{command} konnte nicht ausgeführt werden: Das Terminal dieses Panels wurde beendet. Fokussieren Sie ein laufendes Panel.',
	'workbench.configuredCommands.refused.staleSource':
		'{command} konnte nicht ausgeführt werden: Zuvor hat sich etwas geändert.',
	'workbench.configuredCommands.refused.unavailable':
		'{command} konnte nicht ausgeführt werden: Orchbee ist nicht verfügbar.',
	'workbench.heldRestore.directoryUnavailable':
		'Das Terminal konnte nicht gestartet werden: Sein Ordner ist weiterhin nicht verfügbar.',
	'workbench.heldRestore.agentNotResumed':
		'Die Agent-Unterhaltung konnte nicht fortgesetzt werden.',
	'workbench.heldRestore.notStarted': 'Das Terminal konnte nicht gestartet werden.',
	'workbench.agentResume.promptUnconfirmed':
		'Die {agent}-Unterhaltung konnte nicht fortgesetzt werden: Die Shell war nicht an ihrer Eingabeaufforderung, daher wurde nichts eingegeben.',
	'workbench.agentResume.terminalTooOld':
		'Die {agent}-Unterhaltung konnte nicht fortgesetzt werden: Eine ältere Orchbee-Version hat dieses Terminal gestartet, daher wurde nichts eingegeben.',
	'workbench.agentStart.notFound':
		'{product} wurde nicht gefunden. Mit {key} wählen Sie einen anderen.',
	'workbench.agentStart.notFoundUnbound': '{product} wurde nicht gefunden.',
	'workbench.agentStart.exited': '{product} wurde beendet · siehe Tab',
	'workbench.agentStart.unsupportedShell':
		'{product} konnte nicht gestartet werden: Orchbee kann in dieser Shell keine Agenten starten. Führen Sie {product} dort selbst aus oder verwenden Sie ein Startprofil für PowerShell, zsh, bash oder fish 3.1+ als Standard.',
	'workbench.agentStart.notAtPrompt':
		'Es wurde nichts eingegeben: Die Shell steht nicht an einer leeren Eingabeaufforderung. Beenden Sie den laufenden Befehl oder leeren Sie die Zeile und drücken Sie Enter für eine neue Eingabeaufforderung. Versuchen Sie es dann erneut.',
	'workbench.agentStart.terminalTooOld':
		'Es wurde nichts eingegeben: Dieses Terminal wurde von einer älteren Orchbee-Version gestartet. Öffnen Sie ein neues Terminal.',
	'workbench.agentStart.notTaken':
		'Der Agent konnte nicht gestartet werden. Prüfen Sie sein Panel.',
	'workbench.agentConfirmation.offer': 'Soll Orchbee Routinebestätigungen von {agent} erlauben?',
	'workbench.agentConfirmation.run': 'Nur dieser Agent',
	'workbench.agentConfirmation.agentType': 'Immer für {agent}',
	'workbench.agentConfirmation.no': 'Nein',
	'workbench.agentConfirmation.menu': 'Bestätigungen erlauben',
	'workbench.agentConfirmation.off': 'Aus',
	'workbench.agentConfirmation.allowedCommand': 'Erlaubt: {command}',
	'workbench.agentConfirmation.allowedCreate': 'Erlaubt: {path} erstellen',
	'workbench.agentConfirmation.allowedEdit': 'Erlaubt: {path} bearbeiten',
	'workbench.agentConfirmation.stopped':
		'Automatisches Erlauben beendet: Dieselbe Bestätigung erscheint immer wieder.',
	'workbench.agentConfirmation.notChanged': 'Die Änderung konnte nicht übernommen werden.',
	'workbench.panels.actions.newChildTerminal': 'Neues Unterterminal',
	'workbench.panels.actions.newChildTerminalMenu': 'Menü „Neues Unterterminal“',
	'workbench.panels.actions.startAgentInTerminal': 'Agent in diesem Terminal starten',
	'workbench.panels.childTerminals.close': '{name} schließen',
	'workbench.panels.childTerminals.collapse': 'Reduzieren',
	'workbench.panels.childTerminals.closeTitle': 'Unterterminal {name} schließen?',
	'workbench.panels.childTerminals.closeBusy':
		'Ein anderes Terminal in diesem Panel wird noch geschlossen. Schließen Sie {name} erneut, sobald es fertig ist.',
	'workbench.panels.childTerminals.notCreated': 'Das Unterterminal konnte nicht erstellt werden.',
	'workbench.panels.childTerminals.notClosed': 'Das Unterterminal konnte nicht geschlossen werden.',
	'workbench.panels.childTerminals.overflow': '+{count}',
	'workbench.panels.childTerminals.overflowLabel':
		'{count, plural, one {# weiteres Terminal} other {# weitere Terminals}}',
	'workbench.floating.label': 'Schwebendes Fenster',
	'workbench.floating.expand': 'Erweitern',
	'workbench.floating.restore': 'Wiederherstellen',
	'workbench.floating.pictureInPicture': 'Bild-in-Bild',
	'workbench.floating.close': 'Schwebendes Fenster schließen',
	'workbench.floating.close.title': 'Schwebendes Fenster schließen?',
	'workbench.floating.closeCount': 'Schwebendes Fenster schließen ({count} Tabs)',
	'workbench.floating.pipCount': '· {count} Tabs',
	'workbench.floating.restorePip': '{name} wiederherstellen',
	'workbench.panels.contents.closeTitle': '{name} schließen?',
	'workbench.panels.contents.notClosed': 'Der Inhalt konnte nicht geschlossen werden.',
	'workbench.contents.move.notApplied': 'Der Inhalt konnte nicht verschoben werden.',
	'workbench.areas.merge.notApplied': 'Der Bereich konnte nicht zusammengeführt werden.',
	'workbench.areas.stale': 'Das Layout hat sich gerade geändert, daher wurde nichts verschoben.',
	'workbench.areas.move.notApplied': 'Der Bereich konnte nicht verschoben werden.',
	'workbench.areas.resize.notApplied': 'Die Größe der Bereiche konnte nicht geändert werden.',
	'workbench.areas.menu': 'Weitere Aktionen…',
	'workbench.areas.maximize': 'Maximieren',
	'workbench.areas.restore': 'Wiederherstellen',
	'workbench.areas.maximizeToggle': 'Bereich maximieren oder wiederherstellen',
	'workbench.areas.close': 'Bereich schließen',
	'workbench.areas.menu.close': 'Schließen',
	'workbench.areas.close.title': 'Bereich schließen?',
	'workbench.areas.relocate': 'Bereich verschieben',
	'workbench.areas.mergeAction': 'Bereich zusammenführen',
	'workbench.areas.mergeInto':
		'{side, select, right {Mit rechtem Bereich zusammenführen} below {Mit unterem Bereich zusammenführen} left {Mit linkem Bereich zusammenführen} above {Mit oberem Bereich zusammenführen} other {Mit dem Layout zusammenführen}}',
	'workbench.areas.splitResize': 'Größe der Bereiche ändern',
	'workbench.contents.move.menu': 'Verschieben nach',
	'workbench.contents.move.action': 'Inhalt verschieben nach…',
	'workbench.contents.move.side':
		'{side, select, right {Rechts} below {Unten} left {Links} other {Oben}}',
	'workbench.contents.move.newTab': 'Neuer Tab',
	'workbench.contents.move.float': 'Schwebendes Fenster',
	'workbench.contents.move.intoTab': 'In einen Tab',
	'workbench.contents.move.workspace': 'Anderer Arbeitsbereich',
	'workbench.contents.move.layout': 'Layout',
	'workbench.contents.close.unsavedElsewhere':
		'Schließen nicht möglich: Eine Datei hat in einem anderen Fenster nicht gespeicherte Änderungen. Speichern oder verwerfen Sie diese zuerst dort.',
	'workbench.contents.leave.unanswered':
		'Eine Webseite reagiert nicht und konnte daher nicht verlassen werden. Nichts wurde geändert.',
	'workbench.areas.pinnedRefused':
		'Ein neuer Tab kann nicht zwischen angehefteten Tabs liegen, daher wurde nichts verschoben.',
	'workbench.panels.actions.moveToNewTab': 'Panel in neuen Tab verschieben',
	'workbench.panels.actions.moveToTab': 'Panel in Tab verschieben',
	'workbench.floating.moveInto': 'In schwebendes Fenster verschieben',
	'workbench.floating.moveOut': 'Aus schwebendem Fenster herausnehmen',
	'workbench.floating.dock.back': 'Wieder an alter Stelle andocken',
	'workbench.floating.dock.right': 'Rechts andocken',
	'workbench.floating.dock.tabStrip': 'An die Tableiste andocken',
	'workbench.floating.dock.layout': 'Schwebendes Fenster andocken',
	'workbench.floating.newTerminal': 'Neues Terminal im schwebenden Fenster',
	'workbench.workspaces.agents.actions.foldSubAgents':
		'{count, plural, one {# Subagent} other {# Subagenten}} von {agent} ausblenden',
	'workbench.workspaces.agents.actions.unfoldSubAgents':
		'{count, plural, one {# Subagent} other {# Subagenten}} von {agent} anzeigen',
	'workbench.workspaces.agents.subAgentSummary':
		'{count, plural, one {# Subagent} other {# Subagenten}}: {states}',
	'workbench.workspaces.agents.terminalNavigationLabel': '{terminal}, {location}',
	'workbench.sidebar.card.agent': 'Agent',
	'workbench.sidebar.card.agents': 'Agenten',
	'workbench.sidebar.card.autoAllow': 'Auto-Erlaubnis',
	'workbench.sidebar.card.branch': 'Branch',
	'workbench.sidebar.card.repositories': 'Repositorys',
	'workbench.sidebar.card.folder': 'Ordner',
	'workbench.sidebar.card.machine': 'Maschine',
	'workbench.sidebar.card.services': 'Dienste',
	'workbench.sidebar.card.subAgents': 'Subagenten',
	'workbench.sidebar.card.workspaces': 'Arbeitsbereiche',
	'workbench.limits.all': '{count, plural, one {Limits von # Konto} other {Limits von # Konten}}',
	'workbench.limits.asking': '{agent} wird abgefragt…',
	'workbench.limits.asOf': 'Stand {when}',
	'workbench.limits.failed': '{agent} hat keine Limits gemeldet. Versuchen Sie es später erneut.',
	'workbench.limits.hide': 'In der schmalen Leiste ausblenden',
	'workbench.limits.seeAll': 'Alle {count, number} Konten',
	'workbench.limits.noPlan': 'Dieses Konto hat keinen Tarif mit Limits.',
	'workbench.limits.openUsage': 'Nutzung',
	'workbench.limits.outdated':
		'Diese Version von {agent} ist zu alt für die Abfrage. Aktualisieren Sie sie zuerst.',
	'workbench.limits.pace': 'Bei diesem Tempo aufgebraucht: {when}',
	'workbench.limits.pastTime': 'Über der Linie: evtl. früh aufgebraucht',
	'workbench.limits.refresh': 'Aktualisieren ({agent} fragt einmal, verbraucht keine Tokens)',
	'workbench.limits.resets': 'Reset {when}',
	'workbench.limits.ringHalf':
		'{half, select, left {Linke Hälfte des Rings} other {Rechte Hälfte des Rings}}',
	'workbench.limits.scarce': 'Fast aufgebraucht',
	'workbench.limits.share': '{share} verbraucht',
	'workbench.limits.shareAhead': '{share} verbraucht, evtl. früh aufgebraucht',
	'workbench.limits.shareEstimated':
		'Rund {share} verbraucht, geschätzt nach dem letzten Mal, als alles aufgebraucht war',
	'workbench.limits.shareScarce': '{share} verbraucht, fast aufgebraucht',
	'workbench.limits.show': 'In der schmalen Leiste anzeigen',
	'workbench.limits.signedOut': '{agent} ist gerade nicht bei diesem Konto angemeldet.',
	'workbench.limits.time': 'Verstrichene Zeit',
	'workbench.limits.timeGone': '{share} der Zeit verstrichen',
	'workbench.limits.tooSoon': 'Gerade eben aktualisiert. Wieder möglich um {time}.',
	'workbench.limits.untold': 'Noch nicht bekannt. Zum Anzeigen aktualisieren.',
	'workbench.limits.untoldAll': 'Limits noch unbekannt',
	'workbench.limits.untoldHint': 'Zum Anzeigen aktualisieren. Das verbraucht keine Tokens.',
	'workbench.limits.justUpdated': 'gerade aktualisiert',
	'workbench.limits.updated': 'aktualisiert {when}',
	'workbench.limits.used': '{window}: {share} verbraucht',
	'workbench.sidebar.rowEnd.agent': 'Agent-Typ',
	'workbench.sidebar.rowEnd.agentMachine': 'Maschine des Agenten',
	'workbench.sidebar.rowEnd.hideAgent': 'Agent-Typ in der Liste ausblenden',
	'workbench.sidebar.rowEnd.hideMachine': 'Maschine in der Liste ausblenden',
	'workbench.sidebar.rowEnd.hideTime': 'Dauer in der Liste ausblenden',
	'workbench.sidebar.rowEnd.label': 'Am Zeilenende anzeigen',
	'workbench.sidebar.rowEnd.showAgent': 'Agent-Typ in der Liste anzeigen',
	'workbench.sidebar.rowEnd.showMachine': 'Maschine in der Liste anzeigen',
	'workbench.sidebar.rowEnd.showTime': 'Dauer in der Liste anzeigen',
	'workbench.sidebar.rowEnd.time': 'Dauer',
	'workbench.sidebar.rowEnd.workspaceMachine': 'Maschine des Arbeitsbereichs',
	'workbench.panels.agentView.label': 'Unterhaltung oder Terminal anzeigen',
	'workbench.panels.agentView.conversation': 'Unterhaltung',
	'workbench.panels.agentView.terminal': 'Terminal',
	'workbench.panels.actions.agentView': 'Zwischen Unterhaltung und Terminal wechseln',
	'workbench.panels.conversation.locating': 'Unterhaltung wird gesucht…',
	'workbench.panels.conversation.opening': 'Unterhaltung wird geöffnet…',
	'workbench.panels.conversation.notStarted': 'Noch keine Unterhaltung.',
	'workbench.panels.conversation.notFound':
		'Der Speicherort dieser Unterhaltung von {agent} wurde nicht gefunden.',
	'workbench.panels.conversation.sharedDirectory':
		'Eine weitere Instanz von {agent} läuft im selben Ordner, daher kann Orchbee nicht erkennen, welche Unterhaltung zu diesem Panel gehört.',
	'workbench.panels.conversation.unsupportedAgent':
		'Orchbee kann Unterhaltungen von {agent} nicht anzeigen.',
	'workbench.panels.conversation.noAgent': 'Hier läuft gerade kein Agent.',
	'workbench.panels.conversation.unavailable':
		'Diese Unterhaltung konnte nicht aus der Sitzung gelesen werden.',
	'workbench.panels.conversation.unreadable':
		'Die Aufzeichnung dieser Unterhaltung konnte nicht gelesen werden.',
	'workbench.panels.conversation.showFailed': 'Diese Unterhaltung konnte nicht angezeigt werden.',
	'workbench.panels.conversation.loadFailed':
		'Die Unterhaltungsansicht konnte nicht geladen werden.',
	'workbench.panels.conversation.retry': 'Erneut versuchen',
	'workbench.panels.conversation.notSendable':
		'Von hier aus können noch keine Nachrichten an {agent} gesendet werden',
	'workbench.panels.conversation.waiting': '{agent} wartet auf Sie',
	'workbench.panels.conversation.start.busy':
		'Orchbee ist beschäftigt. Senden Sie gleich noch einmal',
	'workbench.panels.conversation.start.exited':
		'{agent} wurde beendet, bevor Ihre Nachricht angenommen wurde. Sehen Sie sich die Anzeige an und senden Sie dann erneut',
	'workbench.panels.conversation.start.exitedBlank':
		'{agent} wurde beendet, bevor Ihre Nachricht angenommen wurde. Senden Sie erneut, um {agent} neu zu starten',
	'workbench.panels.conversation.start.failed':
		'Orchbee konnte {agent} in diesem Ordner nicht starten. Prüfen Sie, ob der Ordner noch vorhanden ist, und senden Sie dann erneut',
	'workbench.panels.conversation.start.gone':
		'Diese Unterhaltung wurde anderswo gestartet oder geschlossen',
	'workbench.panels.conversation.start.late':
		'{agent} hat Ihre Nachricht erhalten, aber Orchbee hat die Aufzeichnung dieser Unterhaltung noch nicht gefunden',
	'workbench.panels.conversation.start.neverRan':
		'{agent} wurde nicht gestartet. Sehen Sie nach, was das Terminal angezeigt hat. Ist der Agent noch nicht installiert, installieren Sie ihn und senden Sie erneut, oder wählen Sie einen anderen Agenten',
	'workbench.panels.conversation.start.neverRanBlank':
		'{agent} wurde nicht gestartet. Ist der Agent noch nicht installiert, installieren Sie ihn und senden Sie erneut, oder wählen Sie einen anderen Agenten',
	'workbench.panels.conversation.start.notSent':
		'Orchbee hat die Verbindung verloren. Senden Sie erneut, sobald sie wieder besteht',
	'workbench.panels.conversation.start.promptUnconfirmed':
		'{agent} hat zum Starten zu lange gebraucht. Senden Sie erneut',
	'workbench.panels.conversation.start.terminalTooOld':
		'Im Hintergrund läuft noch ein älteres Orchbee, daher konnte {agent} nicht gestartet werden. Starten Sie Orchbee neu und senden Sie dann erneut',
	'workbench.panels.conversation.start.unavailable':
		'Orchbee kann {agent} gerade nicht starten. Senden Sie gleich noch einmal',
	'workbench.panels.conversation.start.unknown':
		'Orchbee hat beim Starten von {agent} die Verbindung verloren. Falls {agent} nicht startet, senden Sie erneut',
	'workbench.panels.conversation.start.unsupportedShell':
		'{agent} kann nicht mit Ihrem Standardstartprofil gestartet werden. Wählen Sie unter {place} bei einem Profil für PowerShell, zsh, bash oder fish 3.1+ „{button}“ und senden Sie dann erneut',
	'workbench.panels.conversation.toTerminal': 'Zum Terminal wechseln',
} as const satisfies Readonly<Partial<Record<WorkbenchMessageId, string>>>;
