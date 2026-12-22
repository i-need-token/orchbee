import type { DesktopTrayMessageId } from '../en-US';

export const koKRDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount': '{count, plural, other {확인이 필요한 에이전트 #개}}',
	'desktop.tray.notice.body':
		'{terminals, plural, other {터미널 #개가 계속 작동합니다.}} 다시 열려면 오른쪽 아래의 Orchbee 아이콘을 클릭하고, 모든 세션을 중지하고 종료하려면 아이콘을 마우스 오른쪽 단추로 클릭하세요.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, other {터미널 #개가 계속 작동합니다.}} 다시 열려면 Dock에서 Orchbee를 클릭하고, 모든 세션을 중지하고 종료하려면 메뉴 막대의 Orchbee 아이콘을 클릭하세요.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, other {터미널 #개가 계속 작동합니다.}} 돌아가려면 Orchbee를 다시 열고, 모든 세션을 중지하고 종료하려면 패널의 Orchbee 아이콘을 사용하세요.',
	'desktop.tray.notice.title': '{application}이(가) 백그라운드에서 계속 실행 중입니다',
	'desktop.tray.open': 'Orchbee 열기',
	'desktop.tray.quitAll': '모든 세션 중지 후 종료…',
	'desktop.tray.quitAll.cancel': '취소',
	'desktop.tray.quitAll.confirm': '모두 중지 후 종료',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {실행 중인 터미널이 없습니다} other {터미널 #개가 중지됩니다}}{agents, plural, =0 {.} other {(작업 중인 에이전트 #개 포함).}} 레이아웃과 작업 디렉터리는 유지되지만, 화면 내용과 에이전트가 진행 중인 작업은 유지되지 않습니다.',
	'desktop.tray.quitAll.failure.busy': '이 세션을 중지하는 다른 작업이 이미 진행 중입니다.',
	'desktop.tray.quitAll.failure.close': '닫기',
	'desktop.tray.quitAll.failure.notSent': '세션에 연결할 수 없어 세션을 중지하지 못했습니다.',
	'desktop.tray.quitAll.failure.refused': '세션이 중지를 거부하여 계속 실행 중입니다.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': '모든 세션을 중지할 수 없습니다',
	'desktop.tray.quitAll.failure.stopFailed':
		'세션 중지를 시작했지만 완료할 수 없어 일부 터미널이 아직 실행 중일 수 있습니다.',
	'desktop.tray.quitAll.failure.title': '세션을 중지할 수 없습니다',
	'desktop.tray.quitAll.failure.unconfirmed':
		'완료되었는지 확실하지 않습니다. 확인한 후 다시 시도하세요.',
	'desktop.tray.quitAll.failure.unmanaged': '이 세션은 Orchbee에서 중지할 수 없습니다.',
	'desktop.tray.quitAll.stopping': '모든 세션을 중지하는 중…',
	'desktop.tray.quitAll.title': '모든 세션을 중지하고 Orchbee를 종료하시겠습니까?',
	'desktop.tray.quitKeepRunning': 'Orchbee 종료',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
