import type { DesktopDiagnosticsMessageId } from '../en-US';

export const zhTWDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': '儲存診斷套件…',
	'desktop.diagnostics.bundleFailed': '無法儲存診斷套件。',
	'desktop.diagnostics.bundleFailedDetail': '未上傳任何內容。',
	'desktop.diagnostics.category': '說明',
	'desktop.diagnostics.close': '關閉',
	'desktop.diagnostics.saveDialogTitle': '儲存診斷套件',
	'desktop.diagnostics.taskDescription':
		'將版本資訊、不含機密的設定，以及最近 7 天的記錄儲存到你選擇的 ZIP 檔案。',
	'desktop.diagnostics.zipFilter': 'ZIP 壓縮檔',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
