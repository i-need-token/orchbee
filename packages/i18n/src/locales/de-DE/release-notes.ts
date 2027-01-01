import type { ReleaseNotesMessageId } from '../en-US';

export const deDEReleaseNotesMessages = {
	'releaseNotes.about.description': 'Was diese Version Neues bringt, verbessert und behebt.',
	'releaseNotes.about.open': 'Ansehen',
	'releaseNotes.close': 'Schließen',
	'releaseNotes.kind.fixed': 'Behoben',
	'releaseNotes.kind.improved': 'Verbessert',
	'releaseNotes.kind.new': 'Neu',
	'releaseNotes.title': 'Neuigkeiten',
	'releaseNotes.unreadable': 'Die Neuigkeiten konnten nicht geladen werden.',
	'releaseNotes.updated': 'Auf {version} aktualisiert',
	'releaseNotes.version.running': 'Aktuelle Version',
	'releaseNotes.version.waiting': 'Neue Version',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
