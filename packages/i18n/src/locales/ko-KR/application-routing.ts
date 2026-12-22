import type { ApplicationRoutingMessageId } from '../en-US';

export const koKRApplicationRoutingMessages = {
	'application.routing.unavailable.description':
		'이 주소의 프로젝트, 작업 영역 또는 탭이 더 이상 존재하지 않습니다.',
	'application.routing.unavailable.title': '이 페이지를 사용할 수 없습니다',
} as const satisfies Readonly<Partial<Record<ApplicationRoutingMessageId, string>>>;
