import type { ReleaseNotesMessageId } from '../en-US';

export const zhTWReleaseNotesMessages = {
	'releaseNotes.about.description': '每個版本新增、改善與修正的內容。',
	'releaseNotes.about.open': '檢視',
	'releaseNotes.close': '關閉',
	'releaseNotes.kind.fixed': '修正',
	'releaseNotes.kind.improved': '改善',
	'releaseNotes.kind.new': '新增',
	'releaseNotes.title': '更新內容',
	'releaseNotes.unreadable': '無法載入更新內容。',
	'releaseNotes.updated': '已更新至 {version}',
	'releaseNotes.version.running': '目前版本',
	'releaseNotes.version.waiting': '新版本',
	'releaseNotes.viewAll': '檢視全部',
} as const satisfies Readonly<Partial<Record<ReleaseNotesMessageId, string>>>;
