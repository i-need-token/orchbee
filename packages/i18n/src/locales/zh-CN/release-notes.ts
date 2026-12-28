import type { ReleaseNotesMessageId } from '../en-US';

export const zhCNReleaseNotesMessages = {
	'releaseNotes.about.description': '每个版本新增、改进和修复的内容。',
	'releaseNotes.about.open': '查看',
	'releaseNotes.close': '关闭',
	'releaseNotes.kind.fixed': '修复',
	'releaseNotes.kind.improved': '改进',
	'releaseNotes.kind.new': '新增',
	'releaseNotes.title': '更新内容',
	'releaseNotes.unreadable': '没能读取更新内容。',
	'releaseNotes.updated': '已更新到 {version}',
	'releaseNotes.version.running': '当前版本',
	'releaseNotes.version.waiting': '新版本',
	'releaseNotes.viewAll': '查看全部',
} as const satisfies Readonly<Record<ReleaseNotesMessageId, string>>;
