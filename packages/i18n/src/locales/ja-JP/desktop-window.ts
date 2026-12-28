import type { DesktopWindowMessageId } from '../en-US';

export const jaJPDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': '全画面表示の開始 / 終了',
	'desktop.window.action.toggleMaximized': 'ウィンドウの最大化 / 元に戻す',
	'desktop.window.category': 'ウィンドウ',
	'desktop.window.crashedClose': '閉じる',
	'desktop.window.crashedDetail':
		'ウィンドウが1分以内に2回停止したため、Orchbeeはウィンドウを再度開きませんでした。ターミナルは引き続き実行されています。',
	'desktop.window.crashedReopen': '再度開く',
	'desktop.window.crashedTitle': 'ウィンドウが予期せず停止しました',
	'desktop.window.dataFolderLayoutNewer':
		'{root}は前回Orchbee {version}で使用され、フォルダーの構成が変更されました。このバージョンでは開けません。Orchbee {version}以降を使用してください。',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root}は前回、より新しいバージョンのOrchbeeで使用され、フォルダーの構成が変更されました。このバージョンでは開けません。そのバージョン以降を使用してください。',
	'desktop.window.dataFolderNotCreated': 'Orchbeeはデータ フォルダー{root}を準備できませんでした。',
	'desktop.window.dataFolderRefused': 'Orchbeeはデータ フォルダーを開けません',
	'desktop.window.dataFolderUnreadable':
		'Orchbeeは{record}を読み取れないため、{root}を開きません。ファイルを復元するか、フォルダーを別の場所に移動してやり直してください。',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOMEにOrchbeeが使用できるパスが設定されていません。{system, select, windows {ドライブ文字で始まる完全パス（例: C:\\Users\\you\\.orchbee）} macos {/で始まる完全パス（例: /Users/you/.orchbee）} other {/で始まる完全パス（例: /home/you/.orchbee）}}を設定してから、Orchbeeを再起動してください。',
	'desktop.window.homeVariableInvalid':
		'{variable}にOrchbeeが使用できるパスが設定されていません。ホーム フォルダーの完全パスを{system, select, windows {ドライブ文字から始めて（例: C:\\Users\\you）} macos {/から始めて（例: /Users/you）} other {/から始めて（例: /home/you）}}設定してから、Orchbeeを再起動してください。',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Returnキーを押すと、このウィンドウを閉じます。} other {Enterキーを押すと、このウィンドウを閉じます。}}',
	'desktop.window.placementNewer':
		'ウィンドウの配置は新しいバージョンのOrchbeeで保存されたため、このバージョンでは変更しません。ウィンドウは既定のサイズで開き、配置した位置は記憶されません。',
	'desktop.window.placementNotUpdated':
		'Orchbeeは以前のバージョンのウィンドウの配置を更新できなかったため、変更せずにそのままにしました。ウィンドウは既定のサイズで開き、配置した位置は記憶されません。',
	'desktop.window.recordNoticeClose': '閉じる',
	'desktop.window.startFailed':
		'Orchbeeを再起動してください。それでも起動しない場合は、再インストールしてください。',
	'desktop.window.startFailedTitle': 'Orchbeeを起動できませんでした',
	'desktop.window.systemPermission.automation':
		'ターミナル内のプログラムがほかのアプリの操作を求めています。',
	'desktop.window.systemPermission.camera':
		'Webページまたはターミナル内のプログラムがカメラの使用を求めています。',
	'desktop.window.systemPermission.microphone':
		'Webページまたはターミナル内のプログラムがマイクの使用を求めています。',
	'desktop.window.updating': 'Orchbee {version}に更新中…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
