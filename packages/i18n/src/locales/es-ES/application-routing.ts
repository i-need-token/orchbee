import type { ApplicationRoutingMessageId } from '../en-US';

export const esESApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'El proyecto, el espacio de trabajo o la pestaña de esta dirección ya no existe.',
	'application.routing.unavailable.title': 'Esta página no está disponible',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
