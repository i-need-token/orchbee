import type { DesktopWindowMessageId } from '../en-US';

export const frFRDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Passer en plein écran / Quitter le plein écran',
	'desktop.window.action.toggleMaximized': 'Agrandir / Restaurer la fenêtre',
	'desktop.window.category': 'Fenêtre',
	'desktop.window.crashedClose': 'Fermer',
	'desktop.window.crashedDetail':
		'Elle s’est arrêtée deux fois en moins d’une minute, Orchbee ne l’a donc pas rouverte. Vos terminaux continuent de fonctionner.',
	'desktop.window.crashedReopen': 'Rouvrir',
	'desktop.window.crashedTitle': 'La fenêtre s’est arrêtée de manière inattendue',
	'desktop.window.dataFolderLayoutNewer':
		'{root} a été utilisé en dernier par Orchbee {version}, qui a modifié l’organisation du dossier. Cette version ne peut pas l’ouvrir ; utilisez Orchbee {version} ou une version ultérieure.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} a été utilisé en dernier par une version plus récente d’Orchbee, qui a modifié l’organisation du dossier. Cette version ne peut pas l’ouvrir ; utilisez cette version ou une version ultérieure.',
	'desktop.window.dataFolderNotCreated':
		'Orchbee n’a pas pu configurer son dossier de données {root}.',
	'desktop.window.dataFolderRefused': 'Orchbee ne peut pas ouvrir son dossier de données',
	'desktop.window.dataFolderUnreadable':
		'Orchbee ne peut pas lire {record} et n’ouvrira donc pas {root}. Restaurez le fichier, ou déplacez le dossier ailleurs pour repartir de zéro.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME ne contient pas de chemin utilisable par Orchbee. Définissez sa valeur sur un chemin complet commençant par {system, select, windows {une lettre de lecteur, par exemple C:\\Users\\you\\.orchbee} macos {/, par exemple /Users/you/.orchbee} other {/, par exemple /home/you/.orchbee}}, puis redémarrez Orchbee.',
	'desktop.window.homeVariableInvalid':
		'{variable} ne contient pas de chemin utilisable par Orchbee. Définissez sa valeur sur le chemin complet de votre dossier personnel, commençant par {system, select, windows {une lettre de lecteur, par exemple C:\\Users\\you} macos {/, par exemple /Users/you} other {/, par exemple /home/you}}, puis redémarrez Orchbee.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Appuyez sur Return pour fermer cette fenêtre.} other {Appuyez sur Enter pour fermer cette fenêtre.}}',
	'desktop.window.placementNewer':
		'La position de la fenêtre a été enregistrée par une version plus récente d’Orchbee ; cette version ne la modifiera donc pas. La fenêtre s’ouvre à sa taille par défaut et ne mémorise pas l’endroit où vous l’avez placée.',
	'desktop.window.placementNotUpdated':
		'Orchbee n’a pas pu mettre à jour la position de la fenêtre enregistrée par une version antérieure et l’a laissée inchangée. La fenêtre s’ouvre à sa taille par défaut et ne mémorise pas l’endroit où vous l’avez placée.',
	'desktop.window.recordNoticeClose': 'Fermer',
	'desktop.window.startFailed': 'Redémarrez Orchbee. S’il ne démarre toujours pas, réinstallez-le.',
	'desktop.window.startFailedTitle': 'Orchbee n’a pas pu démarrer',
	'desktop.window.systemPermission.automation':
		'Un programme dans un terminal souhaite contrôler une autre app.',
	'desktop.window.systemPermission.camera':
		'Une page web ou un programme dans un terminal souhaite utiliser la caméra.',
	'desktop.window.systemPermission.microphone':
		'Une page web ou un programme dans un terminal souhaite utiliser le micro.',
	'desktop.window.updating': 'Mise à jour vers Orchbee {version}…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
