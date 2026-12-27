import type { WebsiteShellMessageId } from '../en-US';

export const koKRWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': '페이지를 찾을 수 없음 — Orchbee',
	'website.shell.notFound.title': '페이지를 찾을 수 없습니다.',
	'website.shell.notFound.body':
		'이 주소에는 아무것도 없습니다. 페이지가 이동했거나 주소를 잘못 입력했을 수 있습니다.',
	'website.shell.notFound.home': '홈페이지로 돌아가기',
	'website.shell.skip': '본문으로 건너뛰기',
	'website.shell.menu': '메뉴',
	'website.shell.footerNavigation': '프로젝트',
	'website.shell.nav.download': '다운로드',
	'website.shell.nav.install': '설치',
	'website.shell.language': '언어: {language}',
	'website.shell.languages': '언어',
	'website.shell.downloadForWindows': 'Windows용 다운로드',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Orchbee 다운로드',
	'website.shell.download.handheld':
		'Orchbee는 컴퓨터에서 실행됩니다. 다운로드하려면 컴퓨터에서 이 페이지를 여세요.',
	'website.shell.download.close': '닫기',
	'website.shell.download.npm': 'npm, 모든 플랫폼(Node.js 22 이상)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS 및 Linux',
	'website.shell.download.scriptCliWindows': 'Windows, PowerShell에서 실행',
	'website.shell.download.releaseNotes': '{version} · 릴리스 정보',
	'website.shell.download.platform': '플랫폼',
	'website.shell.download.recommended': '권장',
	'website.shell.download.includes': '터미널 인터페이스와 CLI가 포함되어 있습니다.',
	'website.shell.download.unavailable':
		'{platform}용 Orchbee는 아직 출시되지 않았습니다. 현재 개발 중입니다.',
	'website.shell.download.commandLine': '명령줄',
	'website.shell.download.commandLineLead': '각 명령은 터미널 인터페이스와 CLI를 설치합니다.',
	'website.shell.download.start':
		'그런 다음 <code>orchbee</code>를 실행해 터미널 인터페이스를 여세요.',
	'website.shell.getSource': '소스 코드 받기',
	'website.shell.install.windows.title': 'Windows 데스크톱 앱',
	'website.shell.install.windows.detail':
		'현재 사용자에게만 설치되며 관리자 권한이 필요 없습니다. <code>orchbee</code> 명령을 <code>Path</code>에 추가합니다.',
	'website.shell.install.windows.note':
		'설치 관리자에 아직 코드 서명이 되어 있지 않아 Windows SmartScreen에서 확인을 요청할 수 있습니다.',
	'website.shell.install.macos.title': 'macOS 데스크톱 앱',
	'website.shell.install.macos.detail':
		'디스크 이미지를 열고 Orchbee를 응용 프로그램 폴더로 드래그하세요. Mac의 칩에 맞는 버전을 고르세요.',
	'website.shell.install.downloadAppleSilicon': 'Apple Silicon용 다운로드',
	'website.shell.install.downloadIntel': 'Intel Mac용 다운로드',
	'website.shell.install.linux.title': 'Linux 데스크톱 앱',
	'website.shell.install.linux.detail':
		'AppImage에 실행 권한을 주고 열거나, Debian 또는 Ubuntu에서는 .deb를 설치하세요. 프로세서에 맞는 버전을 고르세요.',
	'website.shell.install.downloadAppImageX64': 'x86_64 AppImage 다운로드',
	'website.shell.install.downloadDebX64': 'x86_64 .deb 다운로드',
	'website.shell.install.downloadAppImageArm': 'ARM64 AppImage 다운로드',
	'website.shell.install.downloadDebArm': 'ARM64 .deb 다운로드',
	'website.shell.copyCommand': '명령 복사',
	'website.shell.footer.name':
		'이름은 <b>orch</b>estrator(오케스트레이터)와 <b>bee</b>(벌)를 합친 것으로, 독립된 일꾼들이 하나처럼 협력한다는 뜻을 담고 있습니다.',
	'website.shell.footer.releases': '릴리스',
	'website.shell.footer.license': '라이선스',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
