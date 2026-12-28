import type { ReleaseNotesMessageId } from '../en-US';

export const esESReleaseNotesMessages = {
	'releaseNotes.about.description': 'Lo que cada versión añadió, mejoró y corrigió.',
	'releaseNotes.about.open': 'Ver',
	'releaseNotes.close': 'Cerrar',
	'releaseNotes.kind.fixed': 'Corregido',
	'releaseNotes.kind.improved': 'Mejorado',
	'releaseNotes.kind.new': 'Nuevo',
	'releaseNotes.title': 'Novedades',
	'releaseNotes.unreadable': 'No se pudieron cargar las novedades.',
	'releaseNotes.updated': 'Actualizado a {version}',
	'releaseNotes.version.running': 'Versión actual',
	'releaseNotes.version.waiting': 'Nueva versión',
	'releaseNotes.viewAll': 'Ver todo',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
