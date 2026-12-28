import type { ReleaseNotesMessageId } from '../en-US';

export const jaJPReleaseNotesMessages = {
	'releaseNotes.about.description': '各バージョンで追加、改善、修正された内容です。',
	'releaseNotes.about.open': '表示',
	'releaseNotes.close': '閉じる',
	'releaseNotes.kind.fixed': '修正',
	'releaseNotes.kind.improved': '改善',
	'releaseNotes.kind.new': '新機能',
	'releaseNotes.title': '更新内容',
	'releaseNotes.unreadable': '更新内容を読み込めませんでした。',
	'releaseNotes.updated': '{version}に更新しました',
	'releaseNotes.version.running': '現在のバージョン',
	'releaseNotes.version.waiting': '新しいバージョン',
	'releaseNotes.viewAll': 'すべて表示',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
