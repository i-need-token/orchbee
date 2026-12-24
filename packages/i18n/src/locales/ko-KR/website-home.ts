import type { WebsiteHomeMessageId } from '../en-US';

export const koKRWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 모든 에이전트를 한 곳에서 오케스트레이션하세요.',
	'website.home.metaDescription':
		'Claude Code, Codex, Antigravity CLI 등 30여 개의 에이전트를 동시에 실행하고 서로 오케스트레이션하게 하세요. 무료 오픈 소스입니다.',
	'website.home.title':
		'<lead>모든 에이전트를 오케스트레이션하세요.</lead> <rest>한 곳에서.</rest>',
	'website.home.lead':
		'<claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> 등 <more>30여 개</more>의 에이전트를 동시에 실행하고, 서로 오케스트레이션하게 하세요.',
	'website.home.starOnGitHub': 'GitHub에서 Star 누르기',
	'website.home.star': 'Star',
	'website.home.install.lead':
		'Orchbee는 베타 버전입니다. 현재 Windows(x86_64)에서 실행되며, macOS 및 Linux 빌드는 개발 중입니다.',
	'website.home.install.releaseNotes': '{version} · 릴리스 정보',
	'website.home.install.leadMacos':
		'Orchbee는 베타 버전입니다. 현재 Windows(x86_64)와 macOS 13 이상에서 실행되며, Linux 빌드는 개발 중입니다.',
	'website.home.install.leadLinux':
		'Orchbee는 베타 버전입니다. 현재 Windows(x86_64)와 Linux(x86_64 및 ARM64)에서 실행되며, macOS 빌드는 개발 중입니다.',
	'website.home.install.leadAll':
		'Orchbee는 베타 버전입니다. Windows(x86_64), macOS 13 이상, Linux(x86_64 및 ARM64)에서 실행됩니다.',
	'website.home.install.source': '소스 코드를 받고 종속성 설치',
	'website.home.install.sourceRequirements':
		'Windows(x86_64). Git, Node.js 22+, Corepack, Rust 1.97.0, Zig 0.16.0이 필요합니다.',
	'website.home.install.sourceStart': '데스크톱 앱 시작',
	'website.home.install.sourceNote':
		'미리 빌드된 앱은 아직 제공되지 않으며, 이 방법은 소스에서 빌드합니다.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
