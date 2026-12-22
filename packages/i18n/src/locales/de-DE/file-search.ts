import type { FileSearchMessageId } from '../en-US';

export const deDEFileSearchMessages = {
	'fileSearch.actions.addCursors': 'Cursor bei Suchergebnissen hinzufügen',
	'fileSearch.actions.copy': 'Kopieren',
	'fileSearch.actions.copyAll': 'Alle kopieren',
	'fileSearch.actions.copyPath': 'Pfad kopieren',
	'fileSearch.actions.dismiss': 'Verwerfen',
	'fileSearch.actions.excludeFileType': 'Dateityp von der Suche ausschließen',
	'fileSearch.actions.excludeFolder': 'Ordner von der Suche ausschließen',
	'fileSearch.actions.expandRecursively': 'Rekursiv erweitern',
	'fileSearch.actions.findInFiles': 'In Dateien suchen',
	'fileSearch.actions.focusNextResult': 'Nächstes Suchergebnis fokussieren',
	'fileSearch.actions.focusPreviousResult': 'Vorheriges Suchergebnis fokussieren',
	'fileSearch.actions.goToFile': 'Gehe zu Datei…',
	'fileSearch.actions.includeFileType': 'Dateityp in die Suche einschließen',
	'fileSearch.actions.replaceInFiles': 'In Dateien ersetzen',
	'fileSearch.actions.restrictToFolder': 'Suche auf Ordner beschränken',
	'fileSearch.actions.revealInExplorer': 'In Explorer-Ansicht anzeigen',
	'fileSearch.editor.category': 'Such-Editor',
	'fileSearch.editor.contextLines': 'Kontextzeilen',
	'fileSearch.editor.copyToEditor': 'Aktuelle Suchergebnisse in einen Editor kopieren',
	'fileSearch.editor.decreaseContextLines': 'Kontextzeilen verringern',
	'fileSearch.editor.deleteFileResults': 'Dateiergebnisse löschen',
	'fileSearch.editor.focusExcludes': 'Fokus auf auszuschließende Dateien im Such-Editor',
	'fileSearch.editor.focusIncludes': 'Fokus auf einzuschließende Dateien im Such-Editor',
	'fileSearch.editor.focusInput': 'Fokus auf Eingabe im Such-Editor',
	'fileSearch.editor.increaseContextLines': 'Kontextzeilen erhöhen',
	'fileSearch.editor.match': 'Übereinstimmung {match} bei {line} in Datei {file}',
	'fileSearch.editor.new': 'Neuer Such-Editor',
	'fileSearch.editor.noResults': 'Keine Ergebnisse',
	'fileSearch.editor.open': 'Such-Editor öffnen',
	'fileSearch.editor.openInEditor': 'Im Editor öffnen',
	'fileSearch.editor.openNew': 'Neuen Such-Editor öffnen',
	'fileSearch.editor.openResults': 'Ergebnisse im Editor öffnen',
	'fileSearch.editor.openToSide': 'Neuen Such-Editor an der Seite öffnen',
	'fileSearch.editor.run': 'Suche ausführen',
	'fileSearch.editor.searchAgain': 'Erneut suchen',
	'fileSearch.editor.selectAllMatches': 'Alle Übereinstimmungen auswählen',
	'fileSearch.editor.summary':
		'{results, plural, one {# Ergebnis} other {# Ergebnisse}} – {files, plural, one {# Datei} other {# Dateien}}',
	'fileSearch.editor.title': 'Suche: {name}',
	'fileSearch.editor.toggleCaseSensitive': 'Groß-/Kleinschreibung beachten umschalten',
	'fileSearch.editor.toggleContextLines': 'Kontextzeilen umschalten',
	'fileSearch.editor.toggleRegex': 'Regulären Ausdruck verwenden umschalten',
	'fileSearch.editor.toggleWholeWord': 'Nur ganzes Wort suchen umschalten',
	'fileSearch.editor.untitled': 'Suche',
	'fileSearch.quickOpen.fileResults': 'Dateiergebnisse',
	'fileSearch.quickOpen.fileResultsTruncated':
		'Dateiergebnisse (einige Dateien wurden nicht durchsucht)',
	'fileSearch.quickOpen.goToFile': 'Gehe zu Datei',
	'fileSearch.quickOpen.goToLine': 'Gehe zu Zeile/Spalte',
	'fileSearch.quickOpen.goToLineWithoutEditor':
		'Öffnen Sie zuerst einen Text-Editor, um zu einer Zeile zu wechseln.',
	'fileSearch.quickOpen.goToOffset': 'Gehe zu Offset',
	'fileSearch.quickOpen.helpPlaceholder':
		'Geben Sie ? ein, um Hilfe zu den Aktionen zu erhalten, die Sie hier ausführen können.',
	'fileSearch.quickOpen.helpRow': '{prefix}, {description}',
	'fileSearch.quickOpen.invalidLink': 'Ungültiger Link',
	'fileSearch.quickOpen.invalidLinkDescription':
		'Geben Sie einen gültigen Link ein, um ihn über Schnellöffnen zu öffnen.',
	'fileSearch.quickOpen.linkNotOpened':
		'Der Link konnte nicht geöffnet werden. Er wird möglicherweise nicht unterstützt, oder das Öffnen wurde abgebrochen.',
	'fileSearch.quickOpen.noResults': 'Keine übereinstimmenden Ergebnisse',
	'fileSearch.quickOpen.noResultsTruncated':
		'Keine übereinstimmenden Ergebnisse (einige Dateien wurden nicht durchsucht)',
	'fileSearch.quickOpen.openLink': 'Link öffnen',
	'fileSearch.quickOpen.placeholder':
		'Dateien nach Namen suchen (: anhängen, um zu einer Zeile zu wechseln)',
	'fileSearch.quickOpen.recentlyOpened': 'zuletzt geöffnet',
	'fileSearch.quickOpen.removeFromHistory': 'Aus „Zuletzt geöffnet“ entfernen',
	'fileSearch.quickOpen.searchActions': 'Aktionen suchen',
	'fileSearch.quickOpen.searchFailed': 'Die Dateien konnten nicht durchsucht werden',
	'fileSearch.quickOpen.searchText': 'Nach Text suchen',
	'fileSearch.quickSearch.enterTerm':
		'Geben Sie einen Begriff ein, nach dem in Ihren Dateien gesucht werden soll.',
	'fileSearch.quickSearch.match': 'Übereinstimmung an Position {line}:{column} – {text}',
	'fileSearch.quickSearch.more': 'Mehr',
	'fileSearch.quickSearch.moreFiles': 'Weitere Dateien anzeigen',
	'fileSearch.quickSearch.openFile': 'Datei öffnen',
	'fileSearch.quickSearch.openInSearchView': 'In Suchansicht öffnen',
	'fileSearch.quickSearch.placeholder': 'Nach Text in den Dateien Ihres Arbeitsbereichs suchen.',
	'fileSearch.undo.allFiles': 'In {count} Dateien rückgängig machen',
	'fileSearch.undo.changed':
		'„{label}“ konnte nicht in allen Dateien rückgängig gemacht werden, weil an {names} Änderungen vorgenommen wurden',
	'fileSearch.undo.failed': '„{label}“ konnte nicht rückgängig gemacht werden.',
	'fileSearch.undo.label': 'Arbeitsbereichsbearbeitung',
	'fileSearch.undo.question': 'Möchten Sie „{label}“ in allen Dateien rückgängig machen?',
	'fileSearch.undo.shortcut': 'Rückgängig',
	'fileSearch.undo.thisFile': 'In dieser Datei rückgängig machen',
	'fileSearch.unsavedEntry': '{name}, nicht gespeicherte Änderungen',
	'fileSearch.view.asList': 'Als Liste anzeigen',
	'fileSearch.view.asTree': 'Als Struktur anzeigen',
	'fileSearch.view.cancel': 'Suche abbrechen',
	'fileSearch.view.cancelled':
		'Die Suche wurde abgebrochen, bevor Ergebnisse gefunden wurden – <again>Erneut suchen</again>',
	'fileSearch.view.clear': 'Suchergebnisse löschen',
	'fileSearch.view.clearedInput': 'Eingabe gelöscht',
	'fileSearch.view.collapseAll': 'Alle reduzieren',
	'fileSearch.view.emptySearch': 'Leere Suche',
	'fileSearch.view.excludes': 'auszuschließende Dateien',
	'fileSearch.view.excludesPlaceholder': 'z. B. *.ts, src/**/exclude',
	'fileSearch.view.expandAll': 'Alle erweitern',
	'fileSearch.view.fileMatches':
		'{count, plural, one {# Übereinstimmung gefunden} other {# Übereinstimmungen gefunden}}',
	'fileSearch.view.fileRow':
		'{count} Übereinstimmungen in Datei {name} im Ordner {folder}, Suchergebnis',
	'fileSearch.view.folderNotFound': 'Suchpfad nicht gefunden: {path}',
	'fileSearch.view.folderRow': '{count} Übereinstimmungen im Stammordner {name}, Suchergebnis',
	'fileSearch.view.historyHint': '{placeholder} (⇅ für Verlauf)',
	'fileSearch.view.includes': 'einzuschließende Dateien',
	'fileSearch.view.includesPlaceholder': 'z. B. *.ts, src/**/include',
	'fileSearch.view.limitHit':
		'Das Ergebnis enthält nur einen Teil aller Übereinstimmungen. Formulieren Sie Ihre Suche genauer, um die Ergebnisse einzugrenzen.',
	'fileSearch.view.matchCase': 'Groß-/Kleinschreibung beachten',
	'fileSearch.view.matchRow': '„{text}“ in Spalte {column}, {match} gefunden',
	'fileSearch.view.matchWholeWord': 'Nur ganzes Wort suchen',
	'fileSearch.view.moreLines': '+ {count} weitere Zeilen',
	'fileSearch.view.noOpenEditorResults':
		'In geöffneten Editoren wurden keine Ergebnisse gefunden. Überprüfen Sie Ihre konfigurierten Ausschlüsse und Ihre gitignore-Dateien',
	'fileSearch.view.noOpenEditorResultsExcludes':
		'In geöffneten Editoren ohne „{excludes}“ wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.noOpenEditorResultsIncludes':
		'In geöffneten Editoren, die „{includes}“ entsprechen, wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.noOpenEditorResultsIncludesExcludes':
		'In geöffneten Editoren, die „{includes}“ entsprechen, ohne „{excludes}“ wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.noResults':
		'Keine Ergebnisse gefunden. Überprüfen Sie Ihre konfigurierten Ausschlüsse und Ihre gitignore-Dateien',
	'fileSearch.view.noResultsExcludes':
		'Ohne „{excludes}“ wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.noResultsIncludes':
		'In „{includes}“ wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.noResultsIncludesExcludes':
		'In „{includes}“ ohne „{excludes}“ wurden keine Ergebnisse gefunden – <again>Erneut in allen Dateien suchen</again>',
	'fileSearch.view.omittedLongLines':
		'{count, plural, one {# übereinstimmende Zeile war zu lang zum Anzeigen und wurde ausgelassen.} other {# übereinstimmende Zeilen waren zu lang zum Anzeigen und wurden ausgelassen.}}',
	'fileSearch.view.onlyChangedFiles': 'Nur in geänderten Dateien suchen (Quellcodeverwaltung)',
	'fileSearch.view.onlyOpenEditors': 'Nur in geöffneten Editoren suchen',
	'fileSearch.view.otherFiles': 'Andere Dateien',
	'fileSearch.view.otherFilesRow':
		'{count} Übereinstimmungen außerhalb der durchsuchten Ordner, Suchergebnis',
	'fileSearch.view.preserveCase': 'Groß-/Kleinschreibung beibehalten',
	'fileSearch.view.progress': 'Suche läuft',
	'fileSearch.view.questionCancel': 'Abbrechen',
	'fileSearch.view.refresh': 'Aktualisieren',
	'fileSearch.view.regexParseError': 'Fehler beim Analysieren des regulären Ausdrucks',
	'fileSearch.view.regexParseErrorDetail':
		'Fehler beim Analysieren des regulären Ausdrucks: {detail}',
	'fileSearch.view.replace': 'Ersetzen',
	'fileSearch.view.replaceAll': 'Alle ersetzen',
	'fileSearch.view.replaceAllDisabled': 'Alle ersetzen (zum Aktivieren Suche senden)',
	'fileSearch.view.replaceAllQuestion':
		'{occurrences, plural, one {# Vorkommen} other {# Vorkommen}} in {files, plural, one {# Datei} other {# Dateien}} ersetzen?',
	'fileSearch.view.replaceAllQuestionWith':
		'{occurrences, plural, one {# Vorkommen} other {# Vorkommen}} in {files, plural, one {# Datei} other {# Dateien}} durch „{replacement}“ ersetzen?',
	'fileSearch.view.replaceChanged':
		'Einige Dateien wurden nach der Suche geändert und nicht ersetzt: {names}',
	'fileSearch.view.replaceFailed': 'In {names} konnte nicht ersetzt werden.',
	'fileSearch.view.replacePreviewTitle': '{name} ↔ {name} (Ersetzungsvorschau)',
	'fileSearch.view.replaceRow': '„{text}“ in Spalte {column}, {match} durch {replacement} ersetzen',
	'fileSearch.view.replaced':
		'{occurrences, plural, one {# Vorkommen} other {# Vorkommen}} in {files, plural, one {# Datei} other {# Dateien}} ersetzt.',
	'fileSearch.view.replacedWith':
		'{occurrences, plural, one {# Vorkommen} other {# Vorkommen}} in {files, plural, one {# Datei} other {# Dateien}} durch „{replacement}“ ersetzt.',
	'fileSearch.view.resultCount':
		'{results, plural, one {# Ergebnis} other {# Ergebnisse}} in {files, plural, one {# Datei} other {# Dateien}}',
	'fileSearch.view.resultCountExcludesDisabled':
		'{count} – Ausschlusseinstellungen und Ignorier-Dateien sind deaktiviert (<enable>aktivieren</enable>)',
	'fileSearch.view.resultCountOnlyOpenEditors':
		'{count} – Suche nur in geöffneten Dateien (<disable>deaktivieren</disable>)',
	'fileSearch.view.searchFailed': 'Die Dateien konnten nicht durchsucht werden.',
	'fileSearch.view.searchInWorkspace': 'Im gesamten Arbeitsbereich suchen',
	'fileSearch.view.searchInput': 'Suchen',
	'fileSearch.view.searchReturned':
		'Die Suche hat {results} Ergebnisse in {files} Dateien zurückgegeben',
	'fileSearch.view.searchUnavailable':
		'Die Suche ist nicht verfügbar: Das mit Orchbee gelieferte Suchwerkzeug fehlt auf dieser Maschine oder ist beschädigt.',
	'fileSearch.view.symlinkLoops':
		'Symbolische Links in „{folder}“ wurden nicht verfolgt, weil sie zu viele Schleifen bilden. Die Ergebnisse sind daher möglicherweise unvollständig. Schließen Sie die Ordner mit den Schleifen aus, um dies zu vermeiden.',
	'fileSearch.view.title': 'Suchen',
	'fileSearch.view.toggleDetails': 'Suchdetails umschalten',
	'fileSearch.view.toggleReplace': 'Ersetzen umschalten',
	'fileSearch.view.treeLabel': '{count} – Suche: {pattern}',
	'fileSearch.view.useExcludeSettings': 'Ausschlusseinstellungen und Ignorier-Dateien verwenden',
	'fileSearch.view.useRegex': 'Regulären Ausdruck verwenden',
} as const satisfies Readonly<Partial<Record<FileSearchMessageId, string>>>;
