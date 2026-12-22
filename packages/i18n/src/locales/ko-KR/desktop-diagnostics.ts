import type { DesktopDiagnosticsMessageId } from '../en-US';

export const koKRDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': '진단 번들 저장…',
	'desktop.diagnostics.bundleFailed': '진단 번들을 저장할 수 없습니다.',
	'desktop.diagnostics.bundleFailedDetail': '업로드된 내용은 없습니다.',
	'desktop.diagnostics.category': '도움말',
	'desktop.diagnostics.close': '닫기',
	'desktop.diagnostics.saveDialogTitle': '진단 번들 저장',
	'desktop.diagnostics.taskDescription':
		'버전 정보, 비밀 정보를 제외한 설정, 최근 7일간의 로그를 선택한 ZIP 파일에 저장합니다.',
	'desktop.diagnostics.zipFilter': 'ZIP 압축 파일',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
