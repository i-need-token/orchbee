import type { DesktopTrayMessageId } from '../en-US';

export const zhTWDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount': '{count, plural, other {# 個代理程式需要處理}}',
	'desktop.tray.notice.body':
		'{terminals, plural, other {# 個終端機會繼續運作。}}按一下右下角的 Orchbee 圖示即可重新開啟，按一下滑鼠右鍵則可停止所有工作階段並結束。',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, other {# 個終端機會繼續運作。}}按一下 Dock 中的 Orchbee 即可重新開啟，按一下選單列中的 Orchbee 圖示則可停止所有工作階段並結束。',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, other {# 個終端機會繼續運作。}}再次開啟 Orchbee 即可回到視窗，也可以使用面板中的 Orchbee 圖示停止所有工作階段並結束。',
	'desktop.tray.notice.title': '{application} 仍在背景執行',
	'desktop.tray.open': '開啟 Orchbee',
	'desktop.tray.quitAll': '停止所有工作階段並結束…',
	'desktop.tray.quitAll.cancel': '取消',
	'desktop.tray.quitAll.confirm': '全部停止並結束',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {沒有執行中的終端機} other {# 個終端機將會停止}}{agents, plural, =0 {。} other {，其中有 # 個代理程式正在工作。}}版面配置和工作目錄會保留；螢幕內容和代理程式進行中的工作則不會保留。',
	'desktop.tray.quitAll.failure.busy': '此工作階段已有另一個停止作業正在進行。',
	'desktop.tray.quitAll.failure.close': '關閉',
	'desktop.tray.quitAll.failure.notSent': '無法連線到工作階段，因此未將它停止。',
	'desktop.tray.quitAll.failure.refused': '工作階段拒絕停止，仍在執行中。',
	'desktop.tray.quitAll.failure.session': '{session}：{reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': '無法停止所有工作階段',
	'desktop.tray.quitAll.failure.stopFailed':
		'工作階段已開始停止但未能完成，部分終端機可能仍在執行。',
	'desktop.tray.quitAll.failure.title': '無法停止工作階段',
	'desktop.tray.quitAll.failure.unconfirmed': '不確定是否已完成，請先檢查再重試。',
	'desktop.tray.quitAll.failure.unmanaged': '無法從 Orchbee 停止此工作階段。',
	'desktop.tray.quitAll.stopping': '正在停止所有工作階段…',
	'desktop.tray.quitAll.title': '要停止所有工作階段並結束 Orchbee 嗎？',
	'desktop.tray.quitKeepRunning': '結束 Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
