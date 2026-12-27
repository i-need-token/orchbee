import type { FileExplorerMessageId } from '../en-US';

export const deDEFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Zur Unterhaltung hinzufügen',
	'fileExplorer.actions.collapse': 'Ordner im Explorer reduzieren',
	'fileExplorer.actions.compareSelected': 'Auswahl vergleichen',
	'fileExplorer.actions.compareWithSelected': 'Mit Auswahl vergleichen',
	'fileExplorer.actions.copy': 'Kopieren',
	'fileExplorer.actions.copyPath': 'Pfad kopieren',
	'fileExplorer.actions.copyRelativePath': 'Relativen Pfad kopieren',
	'fileExplorer.actions.cut': 'Ausschneiden',
	'fileExplorer.actions.delete': 'Löschen',
	'fileExplorer.actions.deletePermanently': 'Endgültig löschen',
	'fileExplorer.actions.download': 'Herunterladen…',
	'fileExplorer.actions.findInFolder': 'In Ordner suchen…',
	'fileExplorer.actions.insertPaths': 'Pfad in Terminal einfügen',
	'fileExplorer.actions.newFile': 'Neue Datei…',
	'fileExplorer.actions.newFolder': 'Neuer Ordner…',
	'fileExplorer.actions.openContainingFolder': 'Enthaltenden Ordner öffnen',
	'fileExplorer.actions.openInTerminal': 'Im integrierten Terminal öffnen',
	'fileExplorer.actions.openTimeline': 'Zeitachse öffnen',
	'fileExplorer.actions.openToSide': 'An der Seite öffnen',
	'fileExplorer.actions.openWith': 'Öffnen mit…',
	'fileExplorer.actions.paste': 'Einfügen',
	'fileExplorer.actions.redo': 'Wiederholen',
	'fileExplorer.actions.refresh': 'Explorer aktualisieren',
	'fileExplorer.actions.rename': 'Umbenennen…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Im Datei-Explorer anzeigen} macos {Im Finder anzeigen} other {Enthaltenden Ordner öffnen}}',
	'fileExplorer.actions.selectForCompare': 'Für Vergleich auswählen',
	'fileExplorer.actions.undo': 'Rückgängig',
	'fileExplorer.copy.failed': '„{name}“ kann nicht kopiert werden ({reason})',
	'fileExplorer.create.failed': '„{name}“ kann nicht erstellt werden ({reason})',
	'fileExplorer.create.retry': 'Wiederholen',
	'fileExplorer.decorations.containsEmphasizedItems': 'Enthält hervorgehobene Elemente',
	'fileExplorer.decorations.symbolicLink': 'Symbolischer Link',
	'fileExplorer.decorations.unknownType': 'Unbekannter Dateityp',
	'fileExplorer.delete.confirm': 'Löschen',
	'fileExplorer.delete.continue': 'Fortfahren',
	'fileExplorer.delete.failed': '„{name}“ kann nicht gelöscht werden ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {In den Papierkorb verschieben} other {In den Papierkorb verschieben}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {Möchten Sie die folgenden {count} Dateien/Verzeichnisse und ihren Inhalt wirklich endgültig löschen?} folders {Möchten Sie die folgenden {count} Verzeichnisse und ihren Inhalt wirklich endgültig löschen?} files {Möchten Sie die folgenden {count} Dateien wirklich endgültig löschen?} folder {Möchten Sie „{name}“ und den Inhalt wirklich endgültig löschen?} other {Möchten Sie „{name}“ wirklich endgültig löschen?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {Möchten Sie die folgenden {count} Dateien/Verzeichnisse und ihren Inhalt wirklich löschen?} folders {Möchten Sie die folgenden {count} Verzeichnisse und ihren Inhalt wirklich löschen?} files {Möchten Sie die folgenden {count} Dateien wirklich löschen?} folder {Möchten Sie „{name}“ und den Inhalt wirklich löschen?} other {Möchten Sie „{name}“ wirklich löschen?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {Sie löschen Dateien, die als schreibgeschützt konfiguriert sind. Möchten Sie fortfahren?} folder {Sie löschen einen Ordner {name}, der als schreibgeschützt konfiguriert ist. Möchten Sie fortfahren?} other {Sie löschen eine Datei {name}, die als schreibgeschützt konfiguriert ist. Möchten Sie fortfahren?}}',
	'fileExplorer.delete.readOnlyDetail':
		'Wenn Sie fortfahren, wird der Schreibschutz außer Kraft gesetzt.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {Sie können diese Datei aus dem Papierkorb wiederherstellen.} other {Sie können diese Dateien aus dem Papierkorb wiederherstellen.}}} other {{count, plural, =1 {Sie können diese Datei aus dem Papierkorb wiederherstellen.} other {Sie können diese Dateien aus dem Papierkorb wiederherstellen.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {Sie können diese Datei mit dem Befehl „Rückgängig“ wiederherstellen.} other {Sie können diese Dateien mit dem Befehl „Rückgängig“ wiederherstellen.}}',
	'fileExplorer.delete.retry': 'Wiederholen',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {Das Löschen über den Papierkorb ist fehlgeschlagen. Möchten Sie stattdessen endgültig löschen?} other {Das Löschen über den Papierkorb ist fehlgeschlagen. Möchten Sie stattdessen endgültig löschen?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Endgültig löschen',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {Sie löschen Dateien mit nicht gespeicherten Änderungen. Möchten Sie fortfahren?} folder {{count, plural, =1 {Sie löschen einen Ordner {name} mit nicht gespeicherten Änderungen in 1 Datei. Möchten Sie fortfahren?} other {Sie löschen einen Ordner {name} mit nicht gespeicherten Änderungen in # Dateien. Möchten Sie fortfahren?}}} other {Sie löschen {name} mit nicht gespeicherten Änderungen. Möchten Sie fortfahren?}}',
	'fileExplorer.delete.unsavedDetail':
		'Ihre Änderungen gehen verloren, wenn Sie sie nicht speichern.',
	'fileExplorer.empty.noDirectory': 'Kein Verzeichnis konfiguriert.',
	'fileExplorer.download.confirm': 'Herunterladen',
	'fileExplorer.download.failed': '„{name}“ kann nicht heruntergeladen werden ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {„{name}“ in „{folder}“ wurde nicht heruntergeladen.} other {# Elemente in „{folder}“ wurden nicht heruntergeladen, darunter „{name}“.}}',
	'fileExplorer.download.title': 'Speicherort für den Download auswählen',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {Verzeichnis enthält 1 Übereinstimmung} other {Verzeichnis enthält # Übereinstimmungen}}',
	'fileExplorer.find.subset':
		'Das Ergebnis enthält nur einen Teil aller Übereinstimmungen. Formulieren Sie Ihre Suche genauer, um die Ergebnisse einzugrenzen.',
	'fileExplorer.folder.unreadable': 'Der Ordner {name} kann nicht gelesen werden ({reason})',
	'fileExplorer.import.foldersConfirm':
		'{count, plural, =1 {Ordner kopieren} other {Ordner kopieren}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {Möchten Sie „{name}“ wirklich kopieren?} other {Möchten Sie die Ordner wirklich kopieren?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {Auf die abgelegte Datei konnte für den Import nicht zugegriffen werden.} other {Auf einige oder alle abgelegten Dateien konnte für den Import nicht zugegriffen werden.}}',
	'fileExplorer.leave.confirm': 'Verlassen',
	'fileExplorer.leave.inProgress': '„{label}“ wird gerade ausgeführt.',
	'fileExplorer.leave.question': 'Möchten Sie wirklich fortfahren?',
	'fileExplorer.merge.confirm': 'Zusammenführen',
	'fileExplorer.merge.detail':
		'Beim Zusammenführen werden die Inhalte der Ordner kombiniert und Dateien mit demselben Namen ersetzt. Diese Aktion kann nicht rückgängig gemacht werden.',
	'fileExplorer.merge.question':
		'{count, plural, =1 {Im Zielordner ist bereits ein Ordner mit dem Namen „{name}“ vorhanden. Möchten Sie ihn zusammenführen oder ersetzen?} other {Die folgenden # Dateien und/oder Ordner sind im Zielordner bereits vorhanden. Möchten Sie sie zusammenführen oder ersetzen?}}',
	'fileExplorer.move.confirm': 'Verschieben',
	'fileExplorer.move.failed': '„{name}“ kann nicht verschoben werden ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {Möchten Sie „{name}“ wirklich nach „{folder}“ verschieben?} other {Möchten Sie die folgenden # Dateien wirklich nach „{folder}“ verschieben?}}',
	'fileExplorer.mutationFailure.busy': 'es wird von einem anderen Programm verwendet',
	'fileExplorer.mutationFailure.diskFull': 'der Datenträger ist voll',
	'fileExplorer.mutationFailure.exists':
		'eine Datei oder ein Ordner mit diesem Namen ist bereits vorhanden',
	'fileExplorer.mutationFailure.expired': 'die benötigten Daten werden nicht mehr aufbewahrt',
	'fileExplorer.mutationFailure.intoItself': 'es würde auf oder in sich selbst kopiert',
	'fileExplorer.mutationFailure.invalidName': 'der Name ist ungültig',
	'fileExplorer.mutationFailure.outsideScope':
		'es liegt außerhalb der Ordner, die Orchbee hier ändern darf',
	'fileExplorer.mutationFailure.readOnly': 'es ist schreibgeschützt',
	'fileExplorer.mutationFailure.replacesItsFolder': 'es würde den Ordner ersetzen, in dem es liegt',
	'fileExplorer.mutationFailure.timeout': 'die Maschine hat zu lange nicht geantwortet',
	'fileExplorer.mutationFailure.tooManyFiles': 'es sind zu viele Dateien',
	'fileExplorer.mutationFailure.trash': 'der Papierkorb hat es nicht angenommen',
	'fileExplorer.name.empty': 'Es muss ein Datei- oder Ordnername angegeben werden.',
	'fileExplorer.name.exists':
		'Eine Datei oder ein Ordner <b>{name}</b> ist an diesem Speicherort bereits vorhanden. Wählen Sie einen anderen Namen.',
	'fileExplorer.name.invalid':
		'Der Name <b>{name}</b> ist als Datei- oder Ordnername ungültig. Wählen Sie einen anderen Namen.',
	'fileExplorer.name.slash':
		'Ein Datei- oder Ordnername darf nicht mit einem Schrägstrich beginnen.',
	'fileExplorer.name.whitespace':
		'Im Datei- oder Ordnernamen wurden führende oder nachgestellte Leerzeichen erkannt.',
	'fileExplorer.nameInput.label':
		'Dateinamen eingeben. Drücken Sie Enter zum Bestätigen oder Esc zum Abbrechen.',
	'fileExplorer.paste.ancestor':
		'Die einzufügende Datei ist ein übergeordnetes Element des Zielordners',
	'fileExplorer.paste.confirm': 'Einfügen',
	'fileExplorer.paste.failed': '„{name}“ kann nicht eingefügt werden ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {Möchten Sie „{name}“ wirklich einfügen?} other {Möchten Sie die folgenden # Elemente wirklich einfügen?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {{count} Ordner werden kopiert} files {{count} Dateien werden kopiert} other {{count} Dateien und Ordner werden kopiert}}',
	'fileExplorer.progress.downloading': '{name} wird heruntergeladen',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {{name} wird kopiert} other {# Ressourcen werden kopiert}}',
	'fileExplorer.progress.label': 'Ordner werden geladen',
	'fileExplorer.progress.moving':
		'{shape, select, folders {{count} Ordner werden verschoben} files {{count} Dateien werden verschoben} other {{count} Dateien und Ordner werden verschoben}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {{name} wird kopiert} other {# Dateien werden kopiert}}',
	'fileExplorer.question.cancel': 'Abbrechen',
	'fileExplorer.question.doNotAskAgain': 'Nicht erneut fragen',
	'fileExplorer.question.irreversible': 'Diese Aktion kann nicht rückgängig gemacht werden.',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…1 weitere Datei nicht angezeigt} other {…# weitere Dateien nicht angezeigt}}',
	'fileExplorer.readFailure.disconnected': 'die Verbindung zur Maschine ist getrennt',
	'fileExplorer.readFailure.failed': 'ein unerwarteter Fehler ist aufgetreten',
	'fileExplorer.readFailure.notDirectory': 'es ist kein Ordner',
	'fileExplorer.readFailure.notFound': 'er ist nicht vorhanden',
	'fileExplorer.readFailure.permissionDenied': 'Zugriff verweigert',
	'fileExplorer.readFailure.timeout': 'der Ordner hat zu lange nicht geantwortet',
	'fileExplorer.readFailure.unavailable': 'Dateien auf dieser Maschine sind nicht verfügbar',
	'fileExplorer.readFailure.unsupportedLocation':
		'diese Art von Speicherort wird nicht unterstützt',
	'fileExplorer.redo.failed': '„{label}“ kann nicht wiederholt werden ({reason})',
	'fileExplorer.rename.failed': '„{name}“ kann nicht umbenannt werden ({reason})',
	'fileExplorer.replace.confirm': 'Ersetzen',
	'fileExplorer.replace.question':
		'{count, plural, =1 {Im Zielordner ist bereits eine Datei oder ein Ordner mit dem Namen „{name}“ vorhanden. Möchten Sie das Element ersetzen?} other {Die folgenden # Dateien und/oder Ordner sind im Zielordner bereits vorhanden. Möchten Sie sie ersetzen?}}',
	'fileExplorer.root.unresolved':
		'Der Arbeitsbereichsordner kann nicht aufgelöst werden ({reason})',
	'fileExplorer.running.download': '{name} herunterladen',
	'fileExplorer.section.folders': 'Ordner',
	'fileExplorer.section.label': 'Explorer-Abschnitt: {name}',
	'fileExplorer.tree.label': 'Datei-Explorer',
	'fileExplorer.undo.copy':
		'{shape, select, one {{name} kopieren} folders {{count} Ordner kopieren} files {{count} Dateien kopieren} other {{count} Dateien und Ordner kopieren}}',
	'fileExplorer.undo.create': '{name} erstellen',
	'fileExplorer.undo.delete': '{count, plural, =1 {{name} löschen} other {# Dateien löschen}}',
	'fileExplorer.undo.failed': '„{label}“ kann nicht rückgängig gemacht werden ({reason})',
	'fileExplorer.undo.import':
		'{count, plural, =1 {{name} importieren} other {# Ressourcen importieren}}',
	'fileExplorer.undo.move':
		'{count, plural, =1 {{name} verschieben} other {# Dateien verschieben}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {{name} verschieben} folders {{count} Ordner verschieben} files {{count} Dateien verschieben} other {{count} Dateien und Ordner verschieben}}',
	'fileExplorer.undo.no': 'Nein',
	'fileExplorer.undo.paste': '{count, plural, =1 {{name} einfügen} other {# Dateien einfügen}}',
	'fileExplorer.undo.question': 'Möchten Sie „{label}“ rückgängig machen?',
	'fileExplorer.undo.rename': '{from} in {to} umbenennen',
	'fileExplorer.undo.yes': 'Ja',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;
