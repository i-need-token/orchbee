import type { ApplicationRoutingMessageId } from '../en-US';

export const jaJPApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'このアドレスのプロジェクト、ワークスペース、またはタブは存在しなくなりました。',
	'application.routing.unavailable.title': 'このページは使用できません',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
