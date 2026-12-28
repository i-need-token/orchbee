import type { DesktopWindowMessageId } from '../en-US';

export const deDEDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Vollbild ein / aus',
	'desktop.window.action.toggleMaximized': 'Fenster maximieren / wiederherstellen',
	'desktop.window.category': 'Fenster',
	'desktop.window.crashedClose': 'Schließen',
	'desktop.window.crashedDetail':
		'Das Fenster wurde innerhalb einer Minute zweimal beendet, daher hat Orchbee es nicht erneut geöffnet. Ihre Terminals laufen weiter.',
	'desktop.window.crashedReopen': 'Erneut öffnen',
	'desktop.window.crashedTitle': 'Das Fenster wurde unerwartet beendet',
	'desktop.window.dataFolderLayoutNewer':
		'{root} wurde zuletzt von Orchbee {version} verwendet, das den Aufbau des Ordners geändert hat. Diese Version kann ihn nicht öffnen. Verwenden Sie Orchbee {version} oder neuer.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} wurde zuletzt von einer neueren Version von Orchbee verwendet, die den Aufbau des Ordners geändert hat. Diese Version kann ihn nicht öffnen. Verwenden Sie jene Version oder neuer.',
	'desktop.window.dataFolderNotCreated':
		'Orchbee konnte seinen Datenordner {root} nicht einrichten.',
	'desktop.window.dataFolderRefused': 'Orchbee kann seinen Datenordner nicht öffnen',
	'desktop.window.dataFolderUnreadable':
		'Orchbee kann {record} nicht lesen und öffnet {root} deshalb nicht. Stellen Sie die Datei wieder her, oder verschieben Sie den Ordner, um neu zu beginnen.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME enthält keinen Pfad, den Orchbee verwenden kann. Setzen Sie die Variable auf einen vollständigen Pfad, der mit {system, select, windows {einem Laufwerksbuchstaben beginnt, etwa C:\\Users\\you\\.orchbee} macos {/ beginnt, etwa /Users/you/.orchbee} other {/ beginnt, etwa /home/you/.orchbee}}, und starten Sie Orchbee dann erneut.',
	'desktop.window.homeVariableInvalid':
		'{variable} enthält keinen Pfad, den Orchbee verwenden kann. Setzen Sie die Variable auf den vollständigen Pfad Ihres Benutzerordners, beginnend mit {system, select, windows {einem Laufwerksbuchstaben, etwa C:\\Users\\you} macos {/, etwa /Users/you} other {/, etwa /home/you}}, und starten Sie Orchbee dann erneut.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Drücken Sie Return, um dieses Fenster zu schließen.} other {Drücken Sie Enter, um dieses Fenster zu schließen.}}',
	'desktop.window.placementNewer':
		'Die Fensterposition wurde von einer neueren Version von Orchbee gespeichert, daher ändert diese Version sie nicht. Das Fenster öffnet sich in der Standardgröße und merkt sich nicht, wo Sie es platziert haben.',
	'desktop.window.placementNotUpdated':
		'Orchbee konnte die Fensterposition aus einer früheren Version nicht aktualisieren und hat sie unverändert gelassen. Das Fenster öffnet sich in der Standardgröße und merkt sich nicht, wo Sie es platziert haben.',
	'desktop.window.recordNoticeClose': 'Schließen',
	'desktop.window.startFailed':
		'Starten Sie Orchbee erneut. Wenn es weiterhin nicht startet, installieren Sie es neu.',
	'desktop.window.startFailedTitle': 'Orchbee konnte nicht gestartet werden',
	'desktop.window.systemPermission.automation':
		'Ein Programm in einem Terminal möchte eine andere App steuern.',
	'desktop.window.systemPermission.camera':
		'Eine Webseite oder ein Programm in einem Terminal möchte die Kamera verwenden.',
	'desktop.window.systemPermission.microphone':
		'Eine Webseite oder ein Programm in einem Terminal möchte das Mikrofon verwenden.',
	'desktop.window.updating': 'Wird auf Orchbee {version} aktualisiert…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
