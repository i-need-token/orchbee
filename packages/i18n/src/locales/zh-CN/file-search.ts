import type { FileSearchMessageId } from '../en-US';

export const zhCNFileSearchMessages = {
	'fileSearch.actions.goToFile': '转到文件…',
	'fileSearch.quickOpen.fileResults': '文件结果',
	'fileSearch.quickOpen.fileResultsTruncated': '文件结果（部分文件未搜索）',
	'fileSearch.quickOpen.goToLineWithoutEditor': '请先打开文本编辑器，再转到行。',
	'fileSearch.quickOpen.noResults': '没有匹配的结果',
	'fileSearch.quickOpen.noResultsTruncated': '没有匹配的结果（部分文件未搜索）',
	'fileSearch.quickOpen.placeholder': '按名称搜索文件（追加 : 转到行）',
	'fileSearch.quickOpen.recentlyOpened': '最近打开',
	'fileSearch.quickOpen.removeFromHistory': '从最近打开中删除',
	'fileSearch.quickOpen.searchFailed': '无法搜索文件',
} as const satisfies Readonly<Record<FileSearchMessageId, string>>;
