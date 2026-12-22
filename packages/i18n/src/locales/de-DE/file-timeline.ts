import type { FileTimelineMessageId } from '../en-US';

export const deDEFileTimelineMessages = {
	'fileTimeline.actions.compareSelected': 'Auswahl vergleichen',
	'fileTimeline.actions.compareWithFile': 'Mit Datei vergleichen',
	'fileTimeline.actions.compareWithPrevious': 'Mit vorherigem Eintrag vergleichen',
	'fileTimeline.actions.compareWithSelected': 'Mit Auswahl vergleichen',
	'fileTimeline.actions.deleteEntry': 'Löschen',
	'fileTimeline.actions.filter': 'Zeitachse filtern',
	'fileTimeline.actions.findEntry': 'Lokaler Verlauf: Wiederherzustellenden Eintrag suchen…',
	'fileTimeline.actions.findEntryCommand': 'Wiederherzustellenden Eintrag suchen',
	'fileTimeline.actions.more': 'Weitere Aktionen…',
	'fileTimeline.actions.pin': 'Aktuelle Zeitachse anheften',
	'fileTimeline.actions.pinWorkspace': 'Zeitachse des Arbeitsbereichs anheften',
	'fileTimeline.actions.refresh': 'Aktualisieren',
	'fileTimeline.actions.rename': 'Umbenennen',
	'fileTimeline.actions.restore': 'Inhalt wiederherstellen',
	'fileTimeline.actions.reveal':
		'{system, select, windows {Im Datei-Explorer anzeigen} macos {Im Finder anzeigen} other {Enthaltenden Ordner öffnen}}',
	'fileTimeline.actions.selectForCompare': 'Für Vergleich auswählen',
	'fileTimeline.actions.showContents': 'Inhalt anzeigen',
	'fileTimeline.actions.unpin': 'Aktuelle Zeitachse lösen',
	'fileTimeline.compare.entries':
		'{leftName} ({leftLabel} • {leftDate}) ↔ {rightName} ({rightLabel} • {rightDate})',
	'fileTimeline.compare.file': '{name} ({label} • {date}) ↔ {name}',
	'fileTimeline.compare.selected': '{leftName} ({left}) ↔ {rightName} ({right})',
	'fileTimeline.entry.contents': '{name} ({label} • {date})',
	'fileTimeline.entry.moved': 'Datei verschoben',
	'fileTimeline.entry.renamed': 'Datei umbenannt',
	'fileTimeline.entry.restored': 'Datei wiederhergestellt',
	'fileTimeline.entry.saved': 'Datei gespeichert',
	'fileTimeline.findEntry.entry': 'Zu öffnenden Eintrag im lokalen Verlauf auswählen',
	'fileTimeline.findEntry.file': 'Datei auswählen, deren lokaler Verlauf angezeigt werden soll',
	'fileTimeline.item.renameInput':
		'Namen des Zeitachsenelements eingeben. Drücken Sie Enter zum Bestätigen oder Esc zum Abbrechen.',
	'fileTimeline.message.allFiltered': 'Alle Quellen der Zeitachse wurden herausgefiltert.',
	'fileTimeline.message.loading': 'Zeitachse für {name} wird geladen…',
	'fileTimeline.message.loadingWorkspace': 'Zeitachse des Arbeitsbereichs wird geladen…',
	'fileTimeline.message.noFiltered':
		'Es wurden keine gefilterten Zeitachseninformationen bereitgestellt.',
	'fileTimeline.message.noInformation': 'Es wurden keine Zeitachseninformationen bereitgestellt.',
	'fileTimeline.message.noLocalHistory':
		'Der lokale Verlauf erfasst die letzten Änderungen beim Speichern, sofern die Datei nicht ausgeschlossen oder zu groß ist.',
	'fileTimeline.message.noTarget':
		'Der aktive Editor kann keine Zeitachseninformationen bereitstellen.',
	'fileTimeline.message.withoutSourceControl':
		'{message} Die Quellcodeverwaltung wurde nicht konfiguriert.',
	'fileTimeline.more.load': 'Mehr laden',
	'fileTimeline.more.loading': 'Wird geladen…',
	'fileTimeline.question.cancel': 'Abbrechen',
	'fileTimeline.question.delete': 'Löschen',
	'fileTimeline.question.deleteDetail': 'Diese Aktion kann nicht rückgängig gemacht werden.',
	'fileTimeline.question.deleteEntries':
		'Möchten Sie {count} Einträge aus dem lokalen Verlauf löschen?',
	'fileTimeline.question.deleteEntry':
		'Möchten Sie den Eintrag von „{name}“ vom {date} aus dem lokalen Verlauf löschen?',
	'fileTimeline.question.restore': 'Möchten Sie den Inhalt von „{name}“ wiederherstellen?',
	'fileTimeline.question.restoreConfirm': 'Wiederherstellen',
	'fileTimeline.question.restoreDetail':
		'Beim Wiederherstellen werden alle nicht gespeicherten Änderungen verworfen.',
	'fileTimeline.restore.failed': '„{name}“ kann nicht wiederhergestellt werden ({reason})',
	'fileTimeline.section.label': 'Abschnitt „{name}“',
	'fileTimeline.section.pinned': '{name} (angeheftet)',
	'fileTimeline.section.title': 'Zeitachse',
	'fileTimeline.section.workspace': 'Arbeitsbereich',
	'fileTimeline.sources.localHistory': 'Lokaler Verlauf',
	'fileTimeline.time.ago':
		'{unit, select, now {jetzt} second {{count, plural, one {vor # Sek.} other {vor # Sek.}}} minute {{count, plural, one {vor # Min.} other {vor # Min.}}} hour {{count, plural, one {vor # Std.} other {vor # Std.}}} day {{count, plural, one {vor # Tag} other {vor # Tagen}}} week {{count, plural, one {vor # Wo.} other {vor # Wo.}}} month {{count, plural, one {vor # Mon.} other {vor # Mon.}}} other {{count, plural, one {vor # J.} other {vor # J.}}}}',
	'fileTimeline.time.full':
		'{unit, select, now {jetzt} second {{count, plural, one {# Sekunde} other {# Sekunden}}} minute {{count, plural, one {# Minute} other {# Minuten}}} hour {{count, plural, one {# Stunde} other {# Stunden}}} day {{count, plural, one {# Tag} other {# Tage}}} week {{count, plural, one {# Woche} other {# Wochen}}} month {{count, plural, one {# Monat} other {# Monate}}} other {{count, plural, one {# Jahr} other {# Jahre}}}}',
	'fileTimeline.time.fullAgo':
		'{unit, select, now {jetzt} second {{count, plural, one {vor # Sekunde} other {vor # Sekunden}}} minute {{count, plural, one {vor # Minute} other {vor # Minuten}}} hour {{count, plural, one {vor # Stunde} other {vor # Stunden}}} day {{count, plural, one {vor # Tag} other {vor # Tagen}}} week {{count, plural, one {vor # Woche} other {vor # Wochen}}} month {{count, plural, one {vor # Monat} other {vor # Monaten}}} other {{count, plural, one {vor # Jahr} other {vor # Jahren}}}}',
	'fileTimeline.time.future': 'in {time}',
	'fileTimeline.time.short':
		'{unit, select, now {jetzt} second {{count, plural, one {# Sek.} other {# Sek.}}} minute {{count, plural, one {# Min.} other {# Min.}}} hour {{count, plural, one {# Std.} other {# Std.}}} day {{count, plural, one {# Tg.} other {# Tg.}}} week {{count, plural, one {# Wo.} other {# Wo.}}} month {{count, plural, one {# Mon.} other {# Mon.}}} other {{count, plural, one {# J.} other {# J.}}}}',
} as const satisfies Readonly<Partial<Record<FileTimelineMessageId, string>>>;
