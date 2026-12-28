import type { DesktopWindowMessageId } from '../en-US';

export const zhCNDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': '进入 / 退出全屏',
	'desktop.window.action.toggleMaximized': '最大化 / 还原窗口',
	'desktop.window.category': '窗口',
	'desktop.window.crashedClose': '关闭',
	'desktop.window.crashedDetail':
		'窗口在一分钟内停止了两次，因此 Orchbee 没有重新打开它。你的终端仍在运行。',
	'desktop.window.crashedReopen': '重新打开',
	'desktop.window.crashedTitle': '窗口意外停止',
	'desktop.window.dataFolderLayoutNewer':
		'{root} 上次由 Orchbee {version} 使用，该版本更改了文件夹的布局。此版本无法打开它；请使用 Orchbee {version} 或更高版本。',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} 上次由更新版本的 Orchbee 使用，该版本更改了文件夹的布局。此版本无法打开它；请使用该版本或更高版本。',
	'desktop.window.dataFolderNotCreated': 'Orchbee 无法设置其数据文件夹 {root}。',
	'desktop.window.dataFolderRefused': 'Orchbee 无法打开其数据文件夹',
	'desktop.window.dataFolderUnreadable':
		'Orchbee 无法读取 {record}，因此不会打开 {root}。请恢复该文件，或将文件夹移走后重新开始。',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME 中没有 Orchbee 能使用的路径。请将它设为{system, select, windows {以盘符开头的完整路径，例如 C:\\Users\\you\\.orchbee} macos {以 / 开头的完整路径，例如 /Users/you/.orchbee} other {以 / 开头的完整路径，例如 /home/you/.orchbee}}，然后重新启动 Orchbee。',
	'desktop.window.homeVariableInvalid':
		'{variable} 中没有 Orchbee 能使用的路径。请将它设为主目录的完整路径，{system, select, windows {以盘符开头，例如 C:\\Users\\you} macos {以 / 开头，例如 /Users/you} other {以 / 开头，例如 /home/you}}，然后重新启动 Orchbee。',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {按 Return 键关闭此窗口。} other {按 Enter 键关闭此窗口。}}',
	'desktop.window.placementNewer':
		'窗口位置由更新版本的 Orchbee 保存，因此此版本不会更改它。窗口会以默认大小打开，不会记住你上次放置的位置。',
	'desktop.window.placementNotUpdated':
		'Orchbee 无法从早期版本更新窗口位置，已保持其原样。窗口会以默认大小打开，不会记住你上次放置的位置。',
	'desktop.window.recordNoticeClose': '关闭',
	'desktop.window.startFailed': '请重新启动 Orchbee。如果仍无法启动，请重新安装。',
	'desktop.window.startFailedTitle': 'Orchbee 无法启动',
	'desktop.window.systemPermission.automation': '终端里的程序想控制另一个应用。',
	'desktop.window.systemPermission.camera': '网页或终端里的程序想使用摄像头。',
	'desktop.window.systemPermission.microphone': '网页或终端里的程序想使用麦克风。',
	'desktop.window.updating': '正在更新到 Orchbee {version}…',
} as const satisfies Readonly<Record<DesktopWindowMessageId, string>>;
