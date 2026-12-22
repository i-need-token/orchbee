import type { SessionConnectionMessageId } from '../en-US';

export const koKRSessionConnectionMessages = {
	'session.connection.disconnected': '연결 끊김',
	'session.connection.editsHeldBack':
		'연결 끊김: 저장되지 않은 편집 내용이 너무 커서 다시 연결할 때 유지할 수 없습니다',
	'session.connection.reconnect': '다시 연결',
	'session.connection.reconnectDescription':
		'이 창을 다시 연결합니다. Orchbee 세션이 중지된 경우 세션을 다시 시작합니다.',
	'session.connection.unavailable.description': '이 창을 Orchbee 세션에 연결할 수 없습니다.',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion}은(는) {hasSessionVersion, select, true {실행 중인 세션({sessionVersion})} other {실행 중인 세션}}에 비해 너무 오래된 버전입니다. <command>orchbee update</command>로 Orchbee를 업데이트한 후 다시 시도하세요.',
	'session.connection.unavailable.developmentBuildMismatch':
		'이 개발 빌드는 실행 중인 세션에 참여할 수 없습니다. <command>orchbee server stop</command>으로 세션을 중지한 후 다시 시도하세요.',
	'session.connection.unavailable.otherEnvironment':
		'이 Orchbee Desktop은 다른 환경에 속해 있어 실행 중인 세션에 참여할 수 없습니다.',
	'session.connection.unavailable.olderSession.command':
		'Orchbee에서 터미널 창을 열 수 없습니다. 터미널에서 이 명령을 실행하고, 묻는 메시지가 표시되면 세션 이름을 입력하세요. Orchbee {sessionVersion}이(가) 세션을 중지하면 이 창에서 세션을 다시 시작합니다.',
	'session.connection.unavailable.olderSession.copied': '복사됨',
	'session.connection.unavailable.olderSession.copy': '명령 복사',
	'session.connection.unavailable.olderSession.offered':
		'이 세션은 Orchbee {sessionVersion}에서 실행 중이며, Orchbee Desktop {desktopVersion}은(는) 이 세션에 참여하거나 세션의 터미널을 계속 실행할 수 없습니다. 터미널 다시 시작을 선택하면 {system, select, windows {콘솔 창} macos {“터미널” 창} other {터미널 창}}이 열리고, 세션 이름을 입력하면 Orchbee {sessionVersion}이(가) 세션을 중지한 후 이 창에서 세션을 다시 시작합니다. 각 터미널은 원래 폴더에서 다시 시작되며, 터미널에서 실행 중이던 프로그램은 종료됩니다.',
	'session.connection.unavailable.olderSession.opened':
		'열린 {system, select, windows {콘솔 창} macos {“터미널” 창} other {터미널 창}}에 세션 이름을 입력하세요. Orchbee {sessionVersion}이(가) 세션을 중지하면 이 창에서 세션을 다시 시작합니다.',
	'session.connection.unavailable.olderSession.restart': '터미널 다시 시작…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbee에서 {path}을(를) 사용할 수 없습니다. 권한에 Orchbee가 확인할 수 없는 항목이 있습니다. 속성 > 보안 > 고급에서 해당 항목을 제거하거나, ORCHBEE_HOME을 본인만 열 수 있는 폴더로 설정하세요.} other {Orchbee에서 {path}을(를) 사용할 수 없습니다. 다른 사용자의 접근을 허용할 수 있는 액세스 제어 목록이 있습니다. <command>chmod -RN {path}</command>을(를) 실행한 후 Orchbee를 다시 시작하세요.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbee에서 {path}에 데이터를 보관할 수 없습니다. 이 파일 시스템은 파일 잠금을 지원하지 않습니다. ORCHBEE_HOME을 이 컴퓨터 자체 디스크의 폴더로 설정하세요.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbee에서 {path}을(를) 사용할 수 없습니다. 소유자가 본인, SYSTEM 또는 Administrators가 아닌 다른 계정입니다. 속성 > 보안 > 고급에서 본인 계정을 소유자로 지정하거나, ORCHBEE_HOME을 본인이 소유한 폴더로 설정하세요.} other {Orchbee에서 {path}을(를) 사용할 수 없습니다. 다른 사용자의 소유입니다. sudo로 Orchbee를 시작했다면 본인 계정으로 실행하거나, ORCHBEE_HOME을 본인이 소유한 폴더로 설정하세요.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbee에서 {path}을(를) 사용할 수 없습니다. 권한이 설정되어 있지 않아 모든 계정이 변경할 수 있습니다. ORCHBEE_HOME을 이 컴퓨터 자체 디스크의 폴더로 설정하세요.} other {Orchbee에서 {path}을(를) 사용할 수 없습니다. 다른 사용자가 변경할 수 있습니다. <command>chmod go-w {path}</command>을(를) 실행한 후 Orchbee를 다시 시작하세요.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbee에서 {path}을(를) 사용할 수 없습니다. 권한이 본인, SYSTEM, Administrators 이외의 계정에 액세스를 허용합니다. 속성 > 보안 > 고급에서 해당 액세스를 제거하거나, ORCHBEE_HOME을 본인만 열 수 있는 폴더로 설정하세요.} other {Orchbee에서 {path}을(를) 사용할 수 없습니다. 다른 사용자가 읽을 수 있습니다. <command>chmod -R go-rwx {path}</command>을(를) 실행한 후 Orchbee를 다시 시작하세요.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbee에서 {path}에 데이터를 보관할 수 없습니다. 이 파일 시스템은 파일 권한을 유지하지 않습니다. ORCHBEE_HOME을 이 컴퓨터 자체 디스크의 폴더로 설정하세요.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbee에서 {path}을(를) 사용할 수 없습니다. 링크 또는 정션입니다. Orchbee는 실제 폴더에만 데이터를 보관하므로 ORCHBEE_HOME을 실제 폴더로 설정하세요.} other {Orchbee에서 {path}을(를) 사용할 수 없습니다. 심볼릭 링크입니다. 데이터 폴더 자체와 config.toml만 링크일 수 있습니다.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbee에서 소켓용으로 {path}을(를) 사용할 수 없습니다. 다른 사용자의 소유이거나 다른 사용자에게 열려 있습니다. 해당 항목을 제거한 후 Orchbee를 다시 시작하세요.',
	'session.connection.unavailable.recoveryBlocked':
		'이전 시작에서 실행된 {role, select, server {Server} worker {Worker} other {Terminal Host}}이(가) 아직 실행 중이므로({program}, 프로세스 {processId}) Orchbee에서 이 세션을 시작할 수 없습니다. {system, select, linux {<command>kill {processId}</command>로 해당 프로세스를 종료} macos {활성 상태 보기에서 해당 프로세스를 종료} other {작업 관리자에서 해당 프로세스를 종료}}하거나 컴퓨터를 다시 시작하세요. 그러면 다음에 시작할 때 세션이 자동으로 복구됩니다.',
	'session.connection.unavailable.recoveryRequired':
		'세션을 시작하려면 먼저 복구해야 합니다. 상태를 검사하려면 터미널에서 <command>orchbee doctor</command>를 실행하세요.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbee에서 이 세션을 시작할 수 없습니다. 시스템에서 프로그램 파일을 찾을 수 없습니다. Orchbee를 다시 설치하거나, 보안 소프트웨어가 파일을 제거했는지 확인하세요.} denied {Orchbee에서 이 세션을 시작할 수 없습니다. 시스템에서 프로그램 파일에 대한 액세스를 거부했습니다. 보안 소프트웨어나 시스템 정책이 차단하고 있을 수 있습니다.} code {Orchbee에서 이 세션을 시작할 수 없습니다. 시스템에서 프로그램 실행을 거부했습니다(오류 {code}).} other {Orchbee에서 이 세션을 시작할 수 없습니다. 시스템에서 프로그램 실행을 거부했습니다.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {실행 중인 세션({sessionVersion})이 Orchbee Desktop {desktopVersion}에 비해 너무 오래되었으며, Orchbee에서 세션을 업데이트할 수 없습니다. 잠시 후 다시 시도하세요. 그래도 실패하면 세션을 시작한 Orchbee로} other {실행 중인 세션은 버전 검사가 도입되기 전의 Orchbee에서 시작되었습니다. 세션을 시작한 Orchbee로}} <command>server stop</command>을(를) 실행한 후 다시 시도하세요. 세션의 터미널은 원래 폴더에서 다시 시작됩니다.',
	'session.connection.unavailable.storeUnavailable':
		'이 컴퓨터에 Orchbee를 설치할 수 없어 이 AppImage에서 시작할 수 없습니다. 디스크 여유 공간과 <command>ORCHBEE_INSTALL_DIR</command>을(를) 확인한 후 다시 시도하세요.',
	'session.connection.unavailable.title': 'Orchbee 세션을 사용할 수 없습니다',
	'session.connection.unavailable.tryAgain': '다시 시도',
	'session.connection.workbenchFailed.description':
		'터미널은 Orchbee 세션에서 계속 실행 중입니다. 다시 표시하려면 창을 다시 로드하세요.',
	'session.connection.workbenchFailed.reload': '다시 로드',
	'session.connection.workbenchFailed.title': '이 창에 문제가 발생했습니다',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
