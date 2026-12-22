import type { ApplicationRoutingMessageId } from '../en-US';

export const zhTWApplicationRoutingMessages = {
	'application.routing.unavailable.description': '這個網址中的專案、工作區或分頁已經不存在。',
	'application.routing.unavailable.title': '無法使用此頁面',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
