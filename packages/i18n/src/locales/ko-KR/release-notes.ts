import type { ReleaseNotesMessageId } from '../en-US';

export const koKRReleaseNotesMessages = {
	'releaseNotes.about.description': '각 버전에서 추가, 개선, 수정된 내용입니다.',
	'releaseNotes.about.open': '보기',
	'releaseNotes.close': '닫기',
	'releaseNotes.kind.fixed': '수정',
	'releaseNotes.kind.improved': '개선',
	'releaseNotes.kind.new': '새 기능',
	'releaseNotes.title': '새로운 내용',
	'releaseNotes.unreadable': '새로운 내용을 불러올 수 없습니다.',
	'releaseNotes.updated': '{version}(으)로 업데이트됨',
	'releaseNotes.version.running': '현재 버전',
	'releaseNotes.version.waiting': '새 버전',
	'releaseNotes.viewAll': '모두 보기',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
