import type { DesktopDiagnosticsMessageId } from '../en-US';

export const jaJPDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': '診断バンドルを保存…',
	'desktop.diagnostics.bundleFailed': '診断バンドルを保存できませんでした。',
	'desktop.diagnostics.bundleFailedDetail': 'アップロードされたものはありません。',
	'desktop.diagnostics.category': 'ヘルプ',
	'desktop.diagnostics.close': '閉じる',
	'desktop.diagnostics.saveDialogTitle': '診断バンドルの保存',
	'desktop.diagnostics.taskDescription':
		'バージョン、シークレットを除いた設定、過去7日間のログを、選択したZIPファイルに保存します。',
	'desktop.diagnostics.zipFilter': 'ZIPアーカイブ',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
