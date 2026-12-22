import type { DesktopDiagnosticsMessageId } from '../en-US';

export const ptPTDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': 'Guardar pacote de diagnóstico…',
	'desktop.diagnostics.bundleFailed': 'Não foi possível guardar o pacote de diagnóstico.',
	'desktop.diagnostics.bundleFailedDetail': 'Não foi enviado nada.',
	'desktop.diagnostics.category': 'Ajuda',
	'desktop.diagnostics.close': 'Fechar',
	'desktop.diagnostics.saveDialogTitle': 'Guardar pacote de diagnóstico',
	'desktop.diagnostics.taskDescription':
		'Guardar as versões, as definições sem segredos e os registos dos últimos 7 dias num ficheiro ZIP à escolha.',
	'desktop.diagnostics.zipFilter': 'Arquivo ZIP',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
