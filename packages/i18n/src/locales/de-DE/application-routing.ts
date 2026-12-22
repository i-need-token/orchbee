import type { ApplicationRoutingMessageId } from '../en-US';

export const deDEApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'Das Projekt, der Arbeitsbereich oder der Tab in dieser Adresse existiert nicht mehr.',
	'application.routing.unavailable.title': 'Diese Seite ist nicht verfügbar',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
