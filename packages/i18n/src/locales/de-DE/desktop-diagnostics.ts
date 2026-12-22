import type { DesktopDiagnosticsMessageId } from '../en-US';

export const deDEDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': 'Diagnosepaket speichern…',
	'desktop.diagnostics.bundleFailed': 'Das Diagnosepaket konnte nicht gespeichert werden.',
	'desktop.diagnostics.bundleFailedDetail': 'Es wurde nichts hochgeladen.',
	'desktop.diagnostics.category': 'Hilfe',
	'desktop.diagnostics.close': 'Schließen',
	'desktop.diagnostics.saveDialogTitle': 'Diagnosepaket speichern',
	'desktop.diagnostics.taskDescription':
		'Versionen, Einstellungen ohne Geheimnisse und die Protokolle der letzten 7 Tage in einer ZIP-Datei Ihrer Wahl speichern.',
	'desktop.diagnostics.zipFilter': 'ZIP-Archiv',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
