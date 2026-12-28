import type { DesktopWindowMessageId } from '../en-US';

export const koKRDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': '전체 화면 시작 / 종료',
	'desktop.window.action.toggleMaximized': '창 최대화 / 복원',
	'desktop.window.category': '창',
	'desktop.window.crashedClose': '닫기',
	'desktop.window.crashedDetail':
		'창이 1분 안에 두 번 중지되어 Orchbee가 다시 열지 않았습니다. 터미널은 계속 실행됩니다.',
	'desktop.window.crashedReopen': '다시 열기',
	'desktop.window.crashedTitle': '창이 예기치 않게 중지되었습니다',
	'desktop.window.dataFolderLayoutNewer':
		'{root}은(는) 마지막으로 Orchbee {version}에서 사용되었으며, 이 버전에서 폴더 구조가 변경되었습니다. 현재 버전에서는 이 폴더를 열 수 없습니다. Orchbee {version} 이상을 사용하세요.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root}은(는) 마지막으로 최신 버전의 Orchbee에서 사용되었으며, 그 버전에서 폴더 구조가 변경되었습니다. 현재 버전에서는 이 폴더를 열 수 없습니다. 해당 버전 이상을 사용하세요.',
	'desktop.window.dataFolderNotCreated': 'Orchbee에서 데이터 폴더 {root}을(를) 설정할 수 없습니다.',
	'desktop.window.dataFolderRefused': 'Orchbee에서 데이터 폴더를 열 수 없습니다',
	'desktop.window.dataFolderUnreadable':
		'Orchbee에서 {record}을(를) 읽을 수 없으므로 {root}을(를) 열지 않습니다. 파일을 복원하거나, 폴더를 다른 곳으로 옮긴 후 처음부터 다시 시작하세요.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME에 Orchbee에서 사용할 수 있는 경로가 없습니다. {system, select, windows {드라이브 문자로 시작하는 전체 경로(예: C:\\Users\\you\\.orchbee)} macos {/로 시작하는 전체 경로(예: /Users/you/.orchbee)} other {/로 시작하는 전체 경로(예: /home/you/.orchbee)}}로 설정한 후 Orchbee를 다시 시작하세요.',
	'desktop.window.homeVariableInvalid':
		'{variable}에 Orchbee에서 사용할 수 있는 경로가 없습니다. 홈 폴더의 전체 경로를 {system, select, windows {드라이브 문자로 시작하도록(예: C:\\Users\\you)} macos {/로 시작하도록(예: /Users/you)} other {/로 시작하도록(예: /home/you)}} 설정한 후 Orchbee를 다시 시작하세요.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {이 창을 닫으려면 Return 키를 누르세요.} other {이 창을 닫으려면 Enter 키를 누르세요.}}',
	'desktop.window.placementNewer':
		'창 배치가 최신 버전의 Orchbee에서 저장되었으므로 현재 버전에서는 변경하지 않습니다. 창은 기본 크기로 열리며 마지막으로 둔 위치를 기억하지 않습니다.',
	'desktop.window.placementNotUpdated':
		'Orchbee에서 이전 버전의 창 배치를 업데이트할 수 없어 그대로 두었습니다. 창은 기본 크기로 열리며 마지막으로 둔 위치를 기억하지 않습니다.',
	'desktop.window.recordNoticeClose': '닫기',
	'desktop.window.startFailed':
		'Orchbee를 다시 시작하세요. 그래도 시작되지 않으면 다시 설치하세요.',
	'desktop.window.startFailedTitle': 'Orchbee를 시작할 수 없습니다',
	'desktop.window.systemPermission.automation':
		'터미널의 프로그램에서 다른 앱을 제어하려고 합니다.',
	'desktop.window.systemPermission.camera':
		'웹 페이지 또는 터미널의 프로그램에서 카메라를 사용하려고 합니다.',
	'desktop.window.systemPermission.microphone':
		'웹 페이지 또는 터미널의 프로그램에서 마이크를 사용하려고 합니다.',
	'desktop.window.updating': 'Orchbee {version}(으)로 업데이트하는 중…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
