import type { DesktopDiagnosticsMessageId } from '../en-US';

export const frFRDesktopDiagnosticsMessages = {
	'desktop.diagnostics.action.saveBundle': 'Enregistrer l’archive de diagnostic…',
	'desktop.diagnostics.bundleFailed': 'Impossible d’enregistrer l’archive de diagnostic.',
	'desktop.diagnostics.bundleFailedDetail': 'Rien n’a été envoyé.',
	'desktop.diagnostics.category': 'Aide',
	'desktop.diagnostics.close': 'Fermer',
	'desktop.diagnostics.saveDialogTitle': 'Enregistrer l’archive de diagnostic',
	'desktop.diagnostics.taskDescription':
		'Enregistrer les versions, les paramètres sans les secrets et les journaux des 7 derniers jours dans un fichier ZIP de votre choix.',
	'desktop.diagnostics.zipFilter': 'Archive ZIP',
} as const satisfies Readonly<Partial<Record<DesktopDiagnosticsMessageId, string>>>;
