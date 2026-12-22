import type { ApplicationRoutingMessageId } from '../en-US';

export const ptBRApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'O projeto, o espaço de trabalho ou a aba deste endereço não existe mais.',
	'application.routing.unavailable.title': 'Esta página não está disponível',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
