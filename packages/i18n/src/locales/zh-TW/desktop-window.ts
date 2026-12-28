import type { DesktopWindowMessageId } from '../en-US';

export const zhTWDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': '進入 / 結束全螢幕',
	'desktop.window.action.toggleMaximized': '最大化 / 還原視窗',
	'desktop.window.category': '視窗',
	'desktop.window.crashedClose': '關閉',
	'desktop.window.crashedDetail':
		'視窗在一分鐘內停止了兩次，因此 Orchbee 沒有重新開啟它。你的終端機仍在執行。',
	'desktop.window.crashedReopen': '重新開啟',
	'desktop.window.crashedTitle': '視窗意外停止',
	'desktop.window.dataFolderLayoutNewer':
		'{root} 上次是由 Orchbee {version} 使用，該版本變更了資料夾的配置方式。此版本無法開啟它；請使用 Orchbee {version} 或更新版本。',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} 上次是由較新版本的 Orchbee 使用，該版本變更了資料夾的配置方式。此版本無法開啟它；請使用該版本或更新版本。',
	'desktop.window.dataFolderNotCreated': 'Orchbee 無法設定其資料資料夾 {root}。',
	'desktop.window.dataFolderRefused': 'Orchbee 無法開啟其資料資料夾',
	'desktop.window.dataFolderUnreadable':
		'Orchbee 無法讀取 {record}，因此不會開啟 {root}。請還原該檔案，或將資料夾移到別處以重新開始。',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME 中沒有 Orchbee 可以使用的路徑。請將它設為{system, select, windows {以磁碟機代號開頭的完整路徑，例如 C:\\Users\\you\\.orchbee} macos {以 / 開頭的完整路徑，例如 /Users/you/.orchbee} other {以 / 開頭的完整路徑，例如 /home/you/.orchbee}}，然後重新啟動 Orchbee。',
	'desktop.window.homeVariableInvalid':
		'{variable} 中沒有 Orchbee 可以使用的路徑。請將它設為你的主資料夾的完整路徑，{system, select, windows {以磁碟機代號開頭，例如 C:\\Users\\you} macos {以 / 開頭，例如 /Users/you} other {以 / 開頭，例如 /home/you}}，然後重新啟動 Orchbee。',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {按 Return 鍵關閉此視窗。} other {按 Enter 鍵關閉此視窗。}}',
	'desktop.window.placementNewer':
		'視窗位置是由較新版本的 Orchbee 儲存的，因此此版本不會變更它。視窗會以預設大小開啟，且不會記住你上次放置的位置。',
	'desktop.window.placementNotUpdated':
		'Orchbee 無法從較早的版本更新視窗位置，因此保持原樣。視窗會以預設大小開啟，且不會記住你上次放置的位置。',
	'desktop.window.recordNoticeClose': '關閉',
	'desktop.window.startFailed': '請重新啟動 Orchbee。如果仍無法啟動，請重新安裝。',
	'desktop.window.startFailedTitle': 'Orchbee 無法啟動',
	'desktop.window.systemPermission.automation': '終端機裡的程式想要控制另一個應用程式。',
	'desktop.window.systemPermission.camera': '網頁或終端機裡的程式想要使用攝影機。',
	'desktop.window.systemPermission.microphone': '網頁或終端機裡的程式想要使用麥克風。',
	'desktop.window.updating': '正在更新至 Orchbee {version}…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
