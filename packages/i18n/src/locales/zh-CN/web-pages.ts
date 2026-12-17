import type { WebPagesMessageId } from '../en-US';

export const zhCNWebPagesMessages = {
	'webPages.category': '网页',
	'webPages.copyUrl': '复制网址',
	'webPages.openInSystemBrowser': '在系统浏览器中打开',
	'webPages.openInSystemBrowser.onlyOn': '只能在 {machine} 上访问',
	'webPages.profile': '身份：{name}',
	'webPages.profile.temporary': '临时',
} as const satisfies Readonly<Record<WebPagesMessageId, string>>;
