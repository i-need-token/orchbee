import type { WebsiteHomeMessageId } from '../en-US';

export const zhTWWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — 所有代理程式，一處編排。',
	'website.home.metaDescription':
		'讓 Claude Code、Codex、Antigravity CLI 等 30 多種代理程式同時開工，還能互相調度。免費且開放原始碼。',
	'website.home.title': '<lead>所有代理程式，</lead><rest>一處編排。</rest>',
	'website.home.lead':
		'讓 <claude>Claude Code</claude>、<codex>Codex</codex>、<agy>Antigravity CLI</agy> 等 <more>30 多種</more>代理程式同時開工，還能互相調度。',
	'website.home.starOnGitHub': '在 GitHub 上按 Star',
	'website.home.star': 'Star',
	'website.home.install.lead':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）；macOS 和 Linux 版本正在開發中。',
	'website.home.install.releaseNotes': '{version} · 版本資訊',
	'website.home.install.leadMacos':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）和 macOS 13 或更新版本；Linux 版本正在開發中。',
	'website.home.install.leadLinux':
		'Orchbee 目前為測試版，現已支援 Windows（x86_64）和 Linux（x86_64 與 ARM64）；macOS 版本正在開發中。',
	'website.home.install.leadAll':
		'Orchbee 目前為測試版，支援 Windows（x86_64）、macOS 13 或更新版本，以及 Linux（x86_64 與 ARM64）。',
	'website.home.install.source': '取得原始碼並安裝相依套件',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。需要 Git、Node.js 22+、Corepack、Rust 1.97.0 和 Zig 0.16.0。',
	'website.home.install.sourceStart': '啟動桌面應用程式',
	'website.home.install.sourceNote': '目前還沒有預先建置的應用程式；這裡是從原始碼建置。',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
