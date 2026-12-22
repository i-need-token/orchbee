import type { DesktopDiagnosticsMessageId } from '../en-US';

export const esESDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': 'Guardar paquete de diagnóstico…',
	'desktop.diagnostics.bundleFailed': 'No se pudo guardar el paquete de diagnóstico.',
	'desktop.diagnostics.bundleFailedDetail': 'No se ha subido nada.',
	'desktop.diagnostics.category': 'Ayuda',
	'desktop.diagnostics.close': 'Cerrar',
	'desktop.diagnostics.saveDialogTitle': 'Guardar paquete de diagnóstico',
	'desktop.diagnostics.taskDescription':
		'Guarda las versiones, la configuración sin secretos y los registros de los últimos 7 días en un archivo ZIP que elijas.',
	'desktop.diagnostics.zipFilter': 'Archivo ZIP',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
