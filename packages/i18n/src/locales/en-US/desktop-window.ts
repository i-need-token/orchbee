export const enUSDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Enter / Exit Full Screen',
	'desktop.window.action.toggleMaximized': 'Maximize / Restore Window',
	'desktop.window.category': 'Window',
	'desktop.window.crashedClose': 'Close',
	'desktop.window.crashedDetail':
		"It stopped twice within a minute, so Orchbee didn't reopen it. Your terminals keep running.",
	'desktop.window.crashedReopen': 'Reopen',
	'desktop.window.crashedTitle': 'The window stopped unexpectedly',
	'desktop.window.dataFolderLayoutNewer':
		"{root} was last used by Orchbee {version}, which changed how the folder is laid out. This version can't open it; use Orchbee {version} or later.",
	'desktop.window.dataFolderLayoutNewerUnnamed':
		"{root} was last used by a newer version of Orchbee, which changed how the folder is laid out. This version can't open it; use that version or later.",
	'desktop.window.dataFolderNotCreated': "Orchbee couldn't set up its data folder {root}.",
	'desktop.window.dataFolderRefused': "Orchbee can't open its data folder",
	'desktop.window.dataFolderUnreadable':
		"Orchbee can't read {record}, so it won't open {root}. Restore the file, or move the folder away to start again.",
	'desktop.window.dataFolderVariableInvalid':
		"ORCHBEE_HOME doesn't hold a path Orchbee can use. Set it to a full path that starts with {system, select, windows {a drive letter, such as C:\\Users\\you\\.orchbee} macos {/, such as /Users/you/.orchbee} other {/, such as /home/you/.orchbee}}, then start Orchbee again.",
	'desktop.window.homeVariableInvalid':
		"{variable} doesn't hold a path Orchbee can use. Set it to the full path of your home folder, starting with {system, select, windows {a drive letter, such as C:\\Users\\you} macos {/, such as /Users/you} other {/, such as /home/you}}, then start Orchbee again.",
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Press Return to close this window.} other {Press Enter to close this window.}}',
	'desktop.window.placementNewer':
		"The window placement was saved by a newer version of Orchbee, so this version won't change it. The window opens at its default size and doesn't remember where you put it.",
	'desktop.window.placementNotUpdated':
		"Orchbee couldn't update the window placement from an earlier version and left it unchanged. The window opens at its default size and doesn't remember where you put it.",
	'desktop.window.recordNoticeClose': 'Close',
	'desktop.window.startFailed': "Start Orchbee again. If it still doesn't start, reinstall it.",
	'desktop.window.startFailedTitle': "Orchbee couldn't start",
	'desktop.window.systemPermission.automation':
		'A program in a terminal wants to control another application.',
	'desktop.window.systemPermission.camera':
		'A web page or a program in a terminal wants to use the camera.',
	'desktop.window.systemPermission.microphone':
		'A web page or a program in a terminal wants to use the microphone.',
	'desktop.window.updating': 'Updating to Orchbee {version}…',
} as const;

export type DesktopWindowMessageId = keyof typeof enUSDesktopWindowMessages;
