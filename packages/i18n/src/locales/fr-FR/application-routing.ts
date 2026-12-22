import type { ApplicationRoutingMessageId } from '../en-US';

export const frFRApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'Le projet, l’espace de travail ou l’onglet de cette adresse n’existe plus.',
	'application.routing.unavailable.title': 'Cette page n’est pas disponible',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
