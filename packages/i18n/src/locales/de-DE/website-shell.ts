import type { WebsiteShellMessageId } from '../en-US';

export const deDEWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Seite nicht gefunden — Orchbee',
	'website.shell.notFound.title': 'Seite nicht gefunden.',
	'website.shell.notFound.body':
		'Unter dieser Adresse gibt es nichts. Die Seite wurde vielleicht verschoben, oder die Adresse ist falsch geschrieben.',
	'website.shell.notFound.home': 'Zurück zur Startseite',
	'website.shell.skip': 'Zum Inhalt springen',
	'website.shell.menu': 'Menü',
	'website.shell.footerNavigation': 'Projekt',
	'website.shell.nav.download': 'Download',
	'website.shell.nav.install': 'Installation',
	'website.shell.language': 'Sprache: {language}',
	'website.shell.languages': 'Sprachen',
	'website.shell.downloadForWindows': 'Für Windows herunterladen',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Orchbee herunterladen',
	'website.shell.download.handheld':
		'Orchbee läuft auf einem Computer. Öffnen Sie diese Seite auf Ihrem Computer, um es herunterzuladen.',
	'website.shell.download.close': 'Schließen',
	'website.shell.download.npm': 'npm, auf jeder Plattform (Node.js 22 oder neuer)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS und Linux',
	'website.shell.download.scriptCliWindows': 'Windows, in PowerShell',
	'website.shell.download.releaseNotes': '{version} · Versionshinweise',
	'website.shell.download.platform': 'Plattform',
	'website.shell.download.recommended': 'Empfohlen',
	'website.shell.download.includes': 'Enthält die Terminaloberfläche und die CLI.',
	'website.shell.download.unavailable':
		'Orchbee für {platform} ist noch nicht erschienen. Daran wird gearbeitet.',
	'website.shell.download.commandLine': 'Befehlszeile',
	'website.shell.download.commandLineLead':
		'Jeder Befehl installiert die Terminaloberfläche und die CLI.',
	'website.shell.download.start':
		'Führen Sie dann <code>orchbee</code> aus, um die Terminaloberfläche zu öffnen.',
	'website.shell.getSource': 'Quellcode holen',
	'website.shell.install.windows.title': 'Windows-Desktop-App',
	'website.shell.install.windows.detail':
		'Wird nur für den aktuellen Benutzer installiert, ohne Administratorrechte. Fügt den Befehl <code>orchbee</code> zu Ihrem <code>Path</code> hinzu.',
	'website.shell.install.windows.note':
		'Das Installationsprogramm ist noch nicht codesigniert, daher fragt Windows SmartScreen möglicherweise nach einer Bestätigung.',
	'website.shell.install.macos.title': 'macOS-Desktop-App',
	'website.shell.install.macos.detail':
		'Öffnen Sie das Disk-Image, und ziehen Sie Orchbee in den Ordner „Programme“. Wählen Sie die Version für den Chip Ihres Mac.',
	'website.shell.install.downloadAppleSilicon': 'Für Apple Silicon herunterladen',
	'website.shell.install.downloadIntel': 'Für Intel-Mac herunterladen',
	'website.shell.install.linux.title': 'Linux-Desktop-App',
	'website.shell.install.linux.detail':
		'Machen Sie das AppImage ausführbar und öffnen Sie es, oder installieren Sie das .deb-Paket unter Debian oder Ubuntu. Wählen Sie die Version für Ihren Prozessor.',
	'website.shell.install.downloadAppImageX64': 'x86_64-AppImage herunterladen',
	'website.shell.install.downloadDebX64': 'x86_64-.deb herunterladen',
	'website.shell.install.downloadAppImageArm': 'ARM64-AppImage herunterladen',
	'website.shell.install.downloadDebArm': 'ARM64-.deb herunterladen',
	'website.shell.copyCommand': 'Befehl kopieren',
	'website.shell.footer.name':
		'Der Name verbindet <b>orch</b>estrator (Dirigent) mit <b>bee</b> (Biene) – unabhängige Arbeiterinnen, die wie eine Einheit zusammenwirken.',
	'website.shell.footer.releases': 'Releases',
	'website.shell.footer.license': 'Lizenz',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
