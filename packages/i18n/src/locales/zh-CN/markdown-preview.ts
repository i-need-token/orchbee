import type { MarkdownPreviewMessageId } from '../en-US';

export const zhCNMarkdownPreviewMessages = {
	'markdownPreview.actions.category': 'Markdown',
	'markdownPreview.actions.openAsPreview': '以预览方式打开',
	'markdownPreview.actions.openPreview': '打开预览',
	'markdownPreview.actions.openPreviewToSide': '打开侧边预览',
	'markdownPreview.actions.openSourceFile': '打开源文件',
	'markdownPreview.actions.refreshPreview': '刷新预览',
	'markdownPreview.actions.reopenAsSource': '重新打开为源文件',
	'markdownPreview.actions.togglePreview': '切换预览',
	'markdownPreview.actions.togglePreviewLocking': '切换预览锁定',
	'markdownPreview.content.copyCodeBlock': '复制代码块',
	'markdownPreview.content.disabled': '已禁用此文档中的部分内容',
	'markdownPreview.content.frontMatter': '文档头信息',
	'markdownPreview.content.label': '{name} 的预览',
	'markdownPreview.content.notFound': '找不到 {name}',
	'markdownPreview.menu.copy': '复制',
	'markdownPreview.menu.copyImage': '复制图像',
	'markdownPreview.menu.openImage': '打开图像',
	'markdownPreview.tab.lockedTitle': '[预览] {name}',
	'markdownPreview.tab.title': '预览 {name}',
} as const satisfies Readonly<Record<MarkdownPreviewMessageId, string>>;
