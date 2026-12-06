import type { websiteShellMessages } from '@orchbee/i18n';

import type { IconName } from './components/icon/Icon';

// The only switch between the "no release yet" and "released" install content. After a release is
// published, `pnpm website:release <version>` sets `release` to its version and to the download of
// each platform the release published, together with the update feeds under public/update/, so the
// download buttons and the update channel always name the same version. Keep the block's shape:
// the command rewrites it.
//
// Every section that offers Orchbee or names its platforms reads this value. A platform's downloads
// and commands appear only while the release publishes one of its installers, and until then its
// choice says it is not out yet; PLATFORMS below says which copy and which downloads each platform
// brings. Sentences that name platforms are copy, not data: apps/website/README.md lists the ones to
// update when a platform is added.

export const REPOSITORY_URL = 'https://github.com/i-need-token/orchbee';

export const BUILD_GUIDE_URL = `${REPOSITORY_URL}#install`;

const NPM_INSTALL_COMMAND = 'npm install -g orchbee@next';

// The install scripts, served at the site root: public/install.sh for macOS and Linux, and
// public/install.ps1 for Windows, which installs the terminal interface and CLI only.
const INSTALL_SCRIPT_COMMAND = 'curl -fsSL https://orchbee.com/install.sh | sh';

const INSTALL_SCRIPT_DESKTOP_COMMAND = `${INSTALL_SCRIPT_COMMAND} -s -- --desktop`;

const INSTALL_POWERSHELL_COMMAND = 'irm https://orchbee.com/install.ps1 | iex';

export const SOURCE_COMMANDS = [
	'git clone https://github.com/i-need-token/orchbee.git',
	'cd orchbee',
	'corepack enable',
	'pnpm install',
] as const;

// The downloads of each platform a release published: the Windows setup file, which every release
// has, each macOS disk image, and each Linux AppImage and Debian package. A platform added to
// PLATFORMS adds its download keys here too.
interface ReleaseDownloads {
	readonly 'windows-x86_64': string;
	readonly 'macos-aarch64'?: string;
	readonly 'macos-x86_64'?: string;
	readonly 'linux-x86_64-appimage'?: string;
	readonly 'linux-x86_64-deb'?: string;
	readonly 'linux-aarch64-appimage'?: string;
	readonly 'linux-aarch64-deb'?: string;
}

export type Release =
	| { readonly published: false }
	| { readonly published: true; readonly version: string; readonly downloads: ReleaseDownloads };

export const release: Release = {
	published: true,
	version: '0.1.0-beta.28',
	downloads: {
		'windows-x86_64': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-windows-x86_64-setup.exe`,
		'macos-aarch64': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-macos-aarch64.dmg`,
		'macos-x86_64': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-macos-x86_64.dmg`,
		'linux-x86_64-appimage': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-linux-x86_64.AppImage`,
		'linux-x86_64-deb': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-linux-x86_64.deb`,
		'linux-aarch64-appimage': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-linux-aarch64.AppImage`,
		'linux-aarch64-deb': `${REPOSITORY_URL}/releases/download/v0.1.0-beta.28/Orchbee-0.1.0-beta.28-linux-aarch64.deb`,
	},
};

/** Whether the release offers macOS, that is, publishes a macOS installer. */
export function offersMacos(offered: Release): boolean {
	return publishedPlatforms(offered).some(({ platform }) => platform.id === 'macos');
}

/** Whether the release offers Linux, that is, publishes a Linux installer. */
export function offersLinux(offered: Release): boolean {
	return publishedPlatforms(offered).some(({ platform }) => platform.id === 'linux');
}

/** The platforms besides Windows a release offers, by which a sentence that names platforms is chosen. */
export type OfferedPlatforms = 'windows' | 'macos' | 'linux' | 'all';

export function offeredPlatforms(offered: Release): OfferedPlatforms {
	const macos = offersMacos(offered);
	const linux = offersLinux(offered);
	if (macos && linux) return 'all';
	if (macos) return 'macos';
	return linux ? 'linux' : 'windows';
}

export function releaseNotesUrl(version: string): string {
	return `${REPOSITORY_URL}/releases/tag/v${version}`;
}

type ShellMessageKey = keyof typeof websiteShellMessages;

// One installer of a platform: `download` is its key in ReleaseDownloads, and `label` is its button. A platform's
// first published installer is its main button.
interface PlatformVariant {
	readonly download: keyof ReleaseDownloads;
	readonly label: ShellMessageKey;
}

// One install command a platform offers: its label, its label when another published platform offers the same
// command (the command line lists it once), and whether it installs the desktop application too.
interface PlatformCommand {
	readonly label: ShellMessageKey;
	readonly sharedLabel?: ShellMessageKey;
	readonly command: string;
	readonly desktop: boolean;
}

// The copy of a platform's desktop application: its heading, how to install it, and a note on what a user will
// find unusual, when there is one.
interface PlatformInstall {
	readonly title: ShellMessageKey;
	readonly detail: ShellMessageKey;
	readonly note?: ShellMessageKey;
}

interface Platform {
	/** The platform's key on the page: its choice and its downloads. */
	readonly id: string;
	readonly name: ShellMessageKey;
	readonly icon: IconName;
	/** Matches the browser's platform string, which names the visitor's operating system. */
	readonly visitor: RegExp;
	readonly variants: readonly PlatformVariant[];
	readonly commands: readonly PlatformCommand[];
	readonly install: PlatformInstall;
}

// Every surface that offers Orchbee reads this catalog through the download options, which the install section
// and the download dialog both show: first the choice of platform, every platform here in this order, opening on
// the visitor's own (activateDownloadOptions); then the chosen platform's desktop application, its first published
// installer the main button; then one command line block, npm first and then the install commands of every
// published platform together. A platform the release did not publish stays a choice and says that it is not out
// yet.
//
// To add a platform, in this order (the "Release state" section of apps/website/README.md lists the same steps):
// 1. Its download key: in ReleaseDownloads above, and in the `downloads` table of scripts/website-release.mjs,
//    which refuses a release that publishes a platform missing from that table. `pnpm website:release` then
//    writes its download into the release block under that key, once a release publishes that installer.
// 2. Its entry here: `id`, `name` (its copy key), `icon`, the `visitor` pattern (it must not match Android, whose
//    platform string also starts with "Linux"), `variants` (one per installer, the main one first: its `download`
//    key and its `label`), `commands` (its install commands, if any, each with `desktop` set when it installs the
//    desktop application too, and `sharedLabel` when another platform offers the same command), and `install` (the
//    copy of its desktop application: `title`, `detail` and, for what a user will find unusual, `note`).
// 3. Its icon: a PATHS entry in components/icon/Icon.tsx, under the name `icon` gives.
// 4. Its copy keys: every key the entry references, in packages/i18n/src/descriptors/website-shell.ts with a
//    description for translators, and in both locales (en-US and zh-CN). The typecheck names a key that a locale
//    lacks or the catalog does not know; then run `pnpm --filter @orchbee/i18n build`.
// 5. The sentences that name platforms. They are copy, not generated: the install lead (installLead* in
//    website-home), the home head's line of facts (facts* in website-home), and the desktop sections that describe
//    macOS and Linux (DesktopBackground, DesktopHighlights, DesktopKeys). They read offeredPlatforms, offersMacos or
//    offersLinux, so each names a platform only while it is published.
// 6. The checks: `pnpm --filter @orchbee/website typecheck` and `pnpm --filter @orchbee/website test`. Then the
//    install section and the download dialog at 400 and 1440 pixels in both locales, with a visitor of each
//    platform.
// Nothing else needs a change: the choices, the desktop applications, the command line and the visitor's opening
// choice all read PLATFORMS.
const PLATFORMS = [
	{
		id: 'macos',
		name: 'platformMacos',
		icon: 'apple',
		visitor: /Mac|iPhone|iPad|iPod/iu,
		variants: [
			{ download: 'macos-aarch64', label: 'installDownloadAppleSilicon' },
			{ download: 'macos-x86_64', label: 'installDownloadIntel' },
		],
		commands: [
			{
				label: 'downloadScriptCli',
				sharedLabel: 'downloadScriptCliShared',
				command: INSTALL_SCRIPT_COMMAND,
				desktop: false,
			},
			{
				label: 'downloadScriptDesktop',
				sharedLabel: 'downloadScriptDesktopShared',
				command: INSTALL_SCRIPT_DESKTOP_COMMAND,
				desktop: true,
			},
		],
		install: { title: 'installMacosTitle', detail: 'installMacosDetail' },
	},
	{
		id: 'windows',
		name: 'platformWindows',
		icon: 'windows',
		visitor: /Win/iu,
		variants: [{ download: 'windows-x86_64', label: 'downloadForWindows' }],
		commands: [
			{
				label: 'downloadScriptCliWindows',
				command: INSTALL_POWERSHELL_COMMAND,
				desktop: false,
			},
		],
		install: {
			title: 'installWindowsTitle',
			detail: 'installWindowsDetail',
			note: 'installWindowsNote',
		},
	},
	{
		id: 'linux',
		name: 'platformLinux',
		icon: 'linux',
		// A desktop browser's platform string, or an X11 user agent. Android's platform string also starts
		// with "Linux" but names an ARM processor, as an ARM desktop's does, so neither is matched.
		visitor: /^Linux x86_64|X11/u,
		variants: [
			{ download: 'linux-x86_64-appimage', label: 'installDownloadAppImageX64' },
			{ download: 'linux-x86_64-deb', label: 'installDownloadDebX64' },
			{ download: 'linux-aarch64-appimage', label: 'installDownloadAppImageArm' },
			{ download: 'linux-aarch64-deb', label: 'installDownloadDebArm' },
		],
		commands: [
			{
				label: 'downloadScriptCliLinux',
				sharedLabel: 'downloadScriptCliShared',
				command: INSTALL_SCRIPT_COMMAND,
				desktop: false,
			},
			{
				label: 'downloadScriptDesktopLinux',
				sharedLabel: 'downloadScriptDesktopShared',
				command: INSTALL_SCRIPT_DESKTOP_COMMAND,
				desktop: true,
			},
		],
		install: { title: 'installLinuxTitle', detail: 'installLinuxDetail' },
	},
] as const satisfies readonly Platform[];

const catalog: readonly Platform[] = PLATFORMS;

export type PlatformId = (typeof PLATFORMS)[number]['id'];

interface PublishedVariant extends PlatformVariant {
	readonly url: string;
}

interface ReleasePlatform {
	readonly platform: Platform;
	/** Its installers the release published; none when the release did not publish the platform. */
	readonly variants: readonly PublishedVariant[];
}

/** Every platform of the catalog, in catalog order, each with the installers a release published. */
export function releasePlatforms(offered: Release): readonly ReleasePlatform[] {
	return catalog.map((platform) => ({
		platform,
		variants: offered.published
			? platform.variants.flatMap((variant) => {
					const url = offered.downloads[variant.download];
					return url === undefined ? [] : [{ ...variant, url }];
				})
			: [],
	}));
}

/** The platforms a release published, in catalog order, each with its published installers; empty before a release. */
function publishedPlatforms(offered: Release): readonly ReleasePlatform[] {
	return releasePlatforms(offered).filter(({ variants }) => variants.length > 0);
}

/** One line of the command line block: what it installs where, and the command. */
interface ReleaseCommand {
	readonly label: ShellMessageKey;
	readonly command: string;
}

/**
 * The command line block of a release: the npm package first, which installs on every platform, then each install
 * command of the published platforms once, under the label that names every platform offering it, those that
 * install the terminal interface and CLI before those that add the desktop application.
 */
export function releaseCommands(offered: Release): readonly ReleaseCommand[] {
	const commands = publishedPlatforms(offered).flatMap(({ platform }) => platform.commands);
	const listed = (desktop: boolean): ReleaseCommand[] =>
		commands.flatMap(({ label, sharedLabel, command, desktop: adds }, index) => {
			if (adds !== desktop) return [];
			if (commands.findIndex((other) => other.command === command) !== index) return [];
			const shared = commands.some((other, at) => at !== index && other.command === command);
			return [{ label: shared && sharedLabel !== undefined ? sharedLabel : label, command }];
		});
	return [
		{ label: 'downloadNpm', command: NPM_INSTALL_COMMAND },
		...listed(false),
		...listed(true),
	];
}

/** The platform whose pattern matches a browser's platform string, or undefined when none does. */
export function visitorPlatform(platformString: string): PlatformId | undefined {
	return PLATFORMS.find((platform) => platform.visitor.test(platformString))?.id;
}

/**
 * Whether the visitor is on a phone or a tablet, where Orchbee does not run: an iPhone, iPad, iPod or
 * Android device by its user agent, or an iPad that reports a Mac platform but has a touch screen.
 */
export function visitorHandheld({
	userAgent,
	platform,
	maxTouchPoints,
}: {
	readonly userAgent: string;
	readonly platform: string;
	readonly maxTouchPoints: number;
}): boolean {
	return (
		/iPhone|iPad|iPod|Android/iu.test(userAgent) ||
		(platform.startsWith('Mac') && maxTouchPoints > 1)
	);
}
