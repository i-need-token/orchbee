import type { DesktopTrayMessageId } from '../en-US';

export const jaJPDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount': '{count, plural, other {対応が必要なエージェント: #}}',
	'desktop.tray.notice.body':
		'{terminals, plural, other {#個のターミナルが引き続き動作しています。}}右下のOrchbeeアイコンをクリックすると再度開きます。右クリックすると、すべてのセッションを停止して終了できます。',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, other {#個のターミナルが引き続き動作しています。}}DockのOrchbeeをクリックすると再度開きます。メニューバーのOrchbeeアイコンをクリックすると、すべてのセッションを停止して終了できます。',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, other {#個のターミナルが引き続き動作しています。}}Orchbeeをもう一度開くと戻れます。パネルのOrchbeeアイコンから、すべてのセッションを停止して終了することもできます。',
	'desktop.tray.notice.title': '{application}はバックグラウンドで実行中です',
	'desktop.tray.open': 'Orchbeeを開く',
	'desktop.tray.quitAll': 'すべてのセッションを停止して終了…',
	'desktop.tray.quitAll.cancel': 'キャンセル',
	'desktop.tray.quitAll.confirm': 'すべて停止して終了',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {実行中のターミナルはありません} other {#個のターミナルが停止します}}{agents, plural, =0 {。} other {（作業中のエージェント#個を含む）。}}レイアウトと作業ディレクトリは保持されますが、画面の内容とエージェントの作業途中の内容は保持されません。',
	'desktop.tray.quitAll.failure.busy': 'このセッションの別の停止処理がすでに進行中です。',
	'desktop.tray.quitAll.failure.close': '閉じる',
	'desktop.tray.quitAll.failure.notSent':
		'セッションに接続できなかったため、停止されませんでした。',
	'desktop.tray.quitAll.failure.refused':
		'セッションが停止を拒否したため、引き続き実行されています。',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'すべてのセッションを停止できませんでした',
	'desktop.tray.quitAll.failure.stopFailed':
		'セッションの停止を開始しましたが完了できなかったため、一部のターミナルがまだ実行されている可能性があります。',
	'desktop.tray.quitAll.failure.title': 'セッションを停止できませんでした',
	'desktop.tray.quitAll.failure.unconfirmed':
		'完了したかどうかわかりません。確認してから、もう一度お試しください。',
	'desktop.tray.quitAll.failure.unmanaged': 'このセッションはOrchbeeから停止できません。',
	'desktop.tray.quitAll.stopping': 'すべてのセッションを停止しています…',
	'desktop.tray.quitAll.title': 'すべてのセッションを停止してOrchbeeを終了しますか？',
	'desktop.tray.quitKeepRunning': 'Orchbeeを終了',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
