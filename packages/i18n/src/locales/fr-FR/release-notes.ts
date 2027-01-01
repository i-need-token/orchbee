import type { ReleaseNotesMessageId } from '../en-US';

export const frFRReleaseNotesMessages = {
	'releaseNotes.about.description':
		'Les nouveautés, améliorations et corrections de cette version.',
	'releaseNotes.about.open': 'Voir',
	'releaseNotes.close': 'Fermer',
	'releaseNotes.kind.fixed': 'Corrections',
	'releaseNotes.kind.improved': 'Améliorations',
	'releaseNotes.kind.new': 'Nouveautés',
	'releaseNotes.title': 'Quoi de neuf',
	'releaseNotes.unreadable': 'Impossible de charger les nouveautés.',
	'releaseNotes.updated': 'Mis à jour vers {version}',
	'releaseNotes.version.running': 'Version actuelle',
	'releaseNotes.version.waiting': 'Nouvelle version',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
