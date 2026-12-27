import { defineMessages } from 'react-intl';

import { enUSWebsiteShellMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSWebsiteShellMessages);

export const websiteShellMessages = defineMessages({
	notFoundMetaTitle: message('website.shell.notFound.metaTitle', 'Document title of the 404 page.'),
	notFoundTitle: message('website.shell.notFound.title', 'Headline of the 404 page.'),
	notFoundBody: message('website.shell.notFound.body', 'Explanation under the 404 headline.'),
	notFoundHome: message(
		'website.shell.notFound.home',
		'Button on the 404 page that leads to the home page.',
	),
	skip: message('website.shell.skip', 'Keyboard link that jumps past the navigation bar.'),
	menu: message(
		'website.shell.menu',
		'Accessible name of the button that opens the navigation menu on narrow screens.',
	),
	footerNavigation: message(
		'website.shell.footerNavigation',
		'Accessible name of the footer links.',
	),
	navDownload: message(
		'website.shell.nav.download',
		"Button that opens the download dialog once a release is published: in the navigation bar and in the home page's bar and head.",
	),
	navInstall: message(
		'website.shell.nav.install',
		'Navigation button to the install section while no release is published.',
	),
	language: message(
		'website.shell.language',
		'Name of the button that shows the page’s language, {language}, by its own name, and opens the list of every language.',
	),
	languages: message(
		'website.shell.languages',
		'Accessible name of the list of links in the footer that lead to the page in each language.',
	),
	downloadForWindows: message(
		'website.shell.downloadForWindows',
		'Main button of the Windows desktop app: downloads the Windows installer.',
	),
	platformWindows: message(
		'website.shell.platform.windows',
		'Name of the Windows platform: its choice in the download options.',
	),
	platformMacos: message(
		'website.shell.platform.macos',
		'Name of the macOS platform: its choice in the download options.',
	),
	platformLinux: message(
		'website.shell.platform.linux',
		'Name of the Linux platform: its choice in the download options.',
	),
	downloadTitle: message('website.shell.download.title', 'Heading of the download dialog.'),
	downloadHandheld: message(
		'website.shell.download.handheld',
		'Note above the download options, shown only to a visitor on a phone or tablet.',
	),
	downloadClose: message(
		'website.shell.download.close',
		'Accessible name of the button that closes the download dialog.',
	),
	downloadNpm: message(
		'website.shell.download.npm',
		'Label of the npm command in the command line block of the download options.',
	),
	downloadScriptCli: message(
		'website.shell.download.scriptCli',
		'Label of the install script command, when a release offers it for macOS only.',
	),
	downloadScriptCliLinux: message(
		'website.shell.download.scriptCliLinux',
		'Label of the install script command, when a release offers it for Linux only.',
	),
	downloadScriptCliShared: message(
		'website.shell.download.scriptCliShared',
		'Label of the install script command, when a release offers it for both macOS and Linux.',
	),
	downloadScriptCliWindows: message(
		'website.shell.download.scriptCliWindows',
		'Label of the Windows install command, which runs in PowerShell.',
	),
	downloadReleaseNotes: message(
		'website.shell.download.releaseNotes',
		'Link in the download dialog to the notes of the published release; {version} is its version.',
	),
	downloadPlatform: message(
		'website.shell.download.platform',
		'Accessible name of the row of platform choices in the download options.',
	),
	downloadRecommended: message(
		'website.shell.download.recommended',
		"Tag beside the heading of a platform's desktop app in the download options.",
	),
	downloadIncludes: message(
		'website.shell.download.includes',
		"Line under the heading of a platform's desktop app: what it installs besides itself.",
	),
	downloadUnavailable: message(
		'website.shell.download.unavailable',
		'Shown for a platform the current release has no installer for; {platform} is its name.',
	),
	downloadCommandLine: message(
		'website.shell.download.commandLine',
		'Heading of the block of install commands in the download options.',
	),
	downloadCommandLineLead: message(
		'website.shell.download.commandLineLead',
		'Line under the command line heading: what every install command installs.',
	),
	downloadStart: message(
		'website.shell.download.start',
		'Line under the install commands; <code> marks the command.',
	),
	getSource: message(
		'website.shell.getSource',
		'Button to the build instructions while no release is published.',
	),
	installWindowsTitle: message(
		'website.shell.install.windows.title',
		'Heading of the Windows desktop app in the download options.',
	),
	installWindowsDetail: message(
		'website.shell.install.windows.detail',
		'What the Windows installer does; <code> marks a command and a variable name.',
	),
	installWindowsNote: message(
		'website.shell.install.windows.note',
		'Note under the Windows desktop app: the installer is not code-signed yet.',
	),
	installMacosTitle: message(
		'website.shell.install.macos.title',
		'Heading of the macOS desktop app in the download options.',
	),
	installMacosDetail: message(
		'website.shell.install.macos.detail',
		'How to install from the macOS disk image.',
	),
	installDownloadAppleSilicon: message(
		'website.shell.install.downloadAppleSilicon',
		'Main button of the macOS desktop app: downloads the disk image for Macs with Apple silicon.',
	),
	installDownloadIntel: message(
		'website.shell.install.downloadIntel',
		'Button beside it that downloads the disk image for Macs with an Intel processor.',
	),
	installLinuxTitle: message(
		'website.shell.install.linux.title',
		'Heading of the Linux desktop app in the download options.',
	),
	installLinuxDetail: message(
		'website.shell.install.linux.detail',
		'How to install from the Linux AppImage or Debian package.',
	),
	installDownloadAppImageX64: message(
		'website.shell.install.downloadAppImageX64',
		'Main button of the Linux desktop app: downloads the AppImage for x86_64 processors.',
	),
	installDownloadDebX64: message(
		'website.shell.install.downloadDebX64',
		'Button that downloads the Debian package for x86_64 processors.',
	),
	installDownloadAppImageArm: message(
		'website.shell.install.downloadAppImageArm',
		'Button that downloads the Linux AppImage for ARM64 processors.',
	),
	installDownloadDebArm: message(
		'website.shell.install.downloadDebArm',
		'Button that downloads the Debian package for ARM64 processors.',
	),
	copyCommand: message(
		'website.shell.copyCommand',
		'Accessible name of the button that copies a command.',
	),
	footerName: message(
		'website.shell.footer.name',
		'Where the name comes from; <b> marks the two parts of the word.',
	),
	footerReleases: message(
		'website.shell.footer.releases',
		'Footer link to the release list; shown in lowercase.',
	),
	footerLicense: message(
		'website.shell.footer.license',
		'Footer link to the license; shown in lowercase.',
	),
});
