import type { DesktopDiagnosticsMessageId } from '../en-US';

export const ptBRDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': 'Salvar Pacote de Diagnóstico…',
	'desktop.diagnostics.bundleFailed': 'Não foi possível salvar o pacote de diagnóstico.',
	'desktop.diagnostics.bundleFailedDetail': 'Nada foi enviado.',
	'desktop.diagnostics.category': 'Ajuda',
	'desktop.diagnostics.close': 'Fechar',
	'desktop.diagnostics.saveDialogTitle': 'Salvar Pacote de Diagnóstico',
	'desktop.diagnostics.taskDescription':
		'Salve as versões, as configurações sem segredos e os registros dos últimos 7 dias em um arquivo ZIP de sua escolha.',
	'desktop.diagnostics.zipFilter': 'Arquivo ZIP',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
