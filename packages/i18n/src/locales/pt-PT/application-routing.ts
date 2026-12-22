import type { ApplicationRoutingMessageId } from '../en-US';

export const ptPTApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'O projeto, espaço de trabalho ou separador deste endereço já não existe.',
	'application.routing.unavailable.title': 'Esta página não está disponível',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
