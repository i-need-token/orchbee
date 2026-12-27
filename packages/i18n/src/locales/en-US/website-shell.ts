export const enUSWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Page not found — Orchbee',
	'website.shell.notFound.title': 'Page not found.',
	'website.shell.notFound.body':
		'There is nothing at this address. The page may have moved, or the address may be mistyped.',
	'website.shell.notFound.home': 'Back to the home page',
	'website.shell.skip': 'Skip to content',
	'website.shell.menu': 'Menu',
	'website.shell.footerNavigation': 'Project',
	'website.shell.nav.download': 'Download',
	'website.shell.nav.install': 'Install',
	'website.shell.language': 'Language: {language}',
	'website.shell.languages': 'Languages',
	'website.shell.downloadForWindows': 'Download for Windows',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Download Orchbee',
	'website.shell.download.handheld':
		'Orchbee runs on a computer. Open this page on your computer to download it.',
	'website.shell.download.close': 'Close',
	'website.shell.download.npm': 'npm, on any platform (Node.js 22 or later)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS and Linux',
	'website.shell.download.scriptCliWindows': 'Windows, in PowerShell',
	'website.shell.download.releaseNotes': '{version} · Release notes',
	'website.shell.download.platform': 'Platform',
	'website.shell.download.recommended': 'Recommended',
	'website.shell.download.includes': 'Includes the terminal interface and the CLI.',
	'website.shell.download.unavailable': 'Orchbee for {platform} is not out yet. It is in progress.',
	'website.shell.download.commandLine': 'Command line',
	'website.shell.download.commandLineLead':
		'Each command installs the terminal interface and the CLI.',
	'website.shell.download.start': 'Then run <code>orchbee</code> to open the terminal interface.',
	'website.shell.getSource': 'Get the source',
	'website.shell.install.windows.title': 'Windows desktop app',
	'website.shell.install.windows.detail':
		'Installs for the current user only; no administrator rights needed. Adds the <code>orchbee</code> command to your <code>Path</code>.',
	'website.shell.install.windows.note':
		'The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm.',
	'website.shell.install.macos.title': 'macOS desktop app',
	'website.shell.install.macos.detail':
		'Open the disk image and drag Orchbee to Applications. Pick the one for your Mac’s chip.',
	'website.shell.install.downloadAppleSilicon': 'Download for Apple silicon',
	'website.shell.install.downloadIntel': 'Download for Intel Mac',
	'website.shell.install.linux.title': 'Linux desktop app',
	'website.shell.install.linux.detail':
		'Make the AppImage executable and open it, or install the .deb on Debian or Ubuntu. Pick the one for your processor.',
	'website.shell.install.downloadAppImageX64': 'Download x86_64 AppImage',
	'website.shell.install.downloadDebX64': 'Download x86_64 .deb',
	'website.shell.install.downloadAppImageArm': 'Download ARM64 AppImage',
	'website.shell.install.downloadDebArm': 'Download ARM64 .deb',
	'website.shell.copyCommand': 'Copy command',
	'website.shell.footer.name':
		'The name combines <b>orch</b>estrator with <b>bee</b>—independent workers coordinating as one.',
	'website.shell.footer.releases': 'Releases',
	'website.shell.footer.license': 'License',
} as const;

export type WebsiteShellMessageId = keyof typeof enUSWebsiteShellMessages;
