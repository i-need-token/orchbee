import type { SessionSwitcherMessageId } from '../en-US';

export const deDESessionSwitcherMessages = {
	'session.switcher.action': 'Sitzung wechseln…',
	'session.switcher.cancel': 'Abbrechen',
	'session.switcher.close': 'Schließen',
	'session.switcher.create.failed': 'Die Sitzung konnte nicht erstellt werden.',
	'session.switcher.defaultLabel': 'Standard',
	'session.switcher.delete': 'Sitzung löschen…',
	'session.switcher.delete.failed': '{session} konnte nicht gelöscht werden.',
	'session.switcher.delete.kept': 'Projektordner bleiben erhalten.',
	'session.switcher.delete.machines':
		'Ihre Terminals auf anderen Maschinen laufen weiter, bis sie dort zurückgenommen werden oder die Maschine neu startet:',
	'session.switcher.delete.running':
		'{session} konnte nicht gelöscht werden. Stoppen Sie die Sitzung zuerst.',
	'session.switcher.delete.submit': 'Löschen',
	'session.switcher.delete.title': 'Sitzung löschen?',
	'session.switcher.delete.what':
		'Die Agent-Einstellungen, gespeicherten Maschinen und Arbeitsbereiche der Sitzung werden gelöscht.',
	'session.switcher.deleteRunning': 'Zum Löschen zuerst stoppen',
	'session.switcher.label.tooLong': 'Verwenden Sie höchstens 64 Zeichen.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine}: # Terminal} other {{machine}: # Terminals}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine}: # Terminal, nicht erreichbar} other {{machine}: # Terminals, nicht erreichbar}}',
	'session.switcher.moreActions': 'Weitere Aktionen',
	'session.switcher.new': 'Neue Sitzung…',
	'session.switcher.new.addLabel': 'Anzeigenamen hinzufügen',
	'session.switcher.new.copyHelp':
		'Kopiert die Agent-Einstellungen und gespeicherten Maschinen, nicht aber Projekte, Arbeitsbereiche oder Terminals.',
	'session.switcher.new.copyOf': 'Kopie von „{session}“',
	'session.switcher.new.defaults': 'Standardeinstellungen',
	'session.switcher.new.from': 'Ausgangspunkt',
	'session.switcher.new.label': 'Anzeigename (optional)',
	'session.switcher.new.labelHelp': 'Wird im Umschalter angezeigt, in jeder Sprache möglich.',
	'session.switcher.new.name': 'Name',
	'session.switcher.new.name.characters':
		'Verwenden Sie nur Buchstaben, Ziffern, ., _ und -. Ein Anzeigename kann beliebigen Text enthalten.',
	'session.switcher.new.name.dot': 'Der Name darf nicht mit einem Punkt beginnen oder enden.',
	'session.switcher.new.name.required': 'Geben Sie einen Namen ein.',
	'session.switcher.new.name.reserved':
		'{name} ist unter Windows reserviert. Wählen Sie einen anderen Namen.',
	'session.switcher.new.name.taken': 'Eine Sitzung namens {name} ist bereits vorhanden.',
	'session.switcher.new.name.tooLong': 'Verwenden Sie höchstens 64 Zeichen.',
	'session.switcher.new.nameHelp':
		'1–64 Buchstaben, Ziffern, ., _ und -; nach dem Erstellen nicht mehr änderbar.',
	'session.switcher.new.submit': 'Erstellen',
	'session.switcher.new.title': 'Neue Sitzung',
	'session.switcher.noMatch': 'Keine passenden Sitzungen',
	'session.switcher.rename': 'Umbenennen…',
	'session.switcher.creating': 'Sitzung wird erstellt…',
	'session.switcher.renaming': 'Sitzung wird umbenannt…',
	'session.switcher.deleting': 'Sitzung wird gelöscht…',
	'session.switcher.stopping': 'Sitzung wird gestoppt…',
	'session.switcher.rename.failed': 'Die Sitzung konnte nicht umbenannt werden.',
	'session.switcher.rename.help':
		'Leer lassen, um {shown} anzuzeigen. Befehle verwenden weiterhin {name}.',
	'session.switcher.rename.submit': 'Umbenennen',
	'session.switcher.rename.title': 'Sitzung umbenennen',
	'session.switcher.search': 'Sitzungen durchsuchen',
	'session.switcher.state.starting': 'Wird gestartet…',
	'session.switcher.state.stopped': 'Gestoppt',
	'session.switcher.state.stopping': 'Wird gestoppt…',
	'session.switcher.stop': 'Sitzung stoppen…',
	'session.switcher.stop.failed': '{session} konnte nicht gestoppt werden.',
	'session.switcher.stop.here':
		'{terminals, plural, one {Dieser Computer: # Terminal} other {Dieser Computer: # Terminals}}',
	'session.switcher.stop.kept':
		'Layout und Arbeitsverzeichnisse bleiben erhalten, Bildschirminhalte und die laufende Arbeit der Agenten nicht.',
	'session.switcher.stop.none': 'Keines ihrer Terminals wird gestoppt.',
	'session.switcher.stop.submit': 'Stoppen',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {Es laufen keine Terminals.} one {# Terminal wird gestoppt.} other {# Terminals werden gestoppt.}}',
	'session.switcher.stop.title': 'Sitzung stoppen?',
	'session.switcher.stop.unreachable':
		'Terminals auf einer nicht erreichbaren Maschine laufen weiter, bis diese Sitzung erneut startet, sie auf dieser Maschine zurückgenommen werden oder die Maschine neu startet.',
	'session.switcher.stopped.body':
		'Starten Sie die Sitzung, um ihre Arbeitsbereiche und Terminals wie zuvor zu öffnen.',
	'session.switcher.stopped.start': 'Starten',
	'session.switcher.stopped.title': 'Diese Sitzung ist gestoppt',
	'session.switcher.trigger.name': 'Sitzung wechseln, aktuell {session}',
	'session.switcher.unknown':
		'Nicht sicher, ob der Vorgang abgeschlossen wurde. Prüfen Sie es und versuchen Sie es dann erneut.',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
