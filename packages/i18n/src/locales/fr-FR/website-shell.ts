import type { WebsiteShellMessageId } from '../en-US';

export const frFRWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Page introuvable — Orchbee',
	'website.shell.notFound.title': 'Page introuvable.',
	'website.shell.notFound.body':
		'Il n’y a rien à cette adresse. La page a peut-être été déplacée, ou l’adresse comporte une faute de frappe.',
	'website.shell.notFound.home': 'Retour à l’accueil',
	'website.shell.skip': 'Aller au contenu',
	'website.shell.menu': 'Menu',
	'website.shell.footerNavigation': 'Projet',
	'website.shell.nav.download': 'Télécharger',
	'website.shell.nav.install': 'Installer',
	'website.shell.language': 'Langue : {language}',
	'website.shell.languages': 'Langues',
	'website.shell.downloadForWindows': 'Télécharger pour Windows',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Télécharger Orchbee',
	'website.shell.download.handheld':
		'Orchbee s’exécute sur un ordinateur. Ouvrez cette page sur votre ordinateur pour le télécharger.',
	'website.shell.download.close': 'Fermer',
	'website.shell.download.npm':
		'npm, sur toutes les plateformes (Node.js 22 ou version ultérieure)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS et Linux',
	'website.shell.download.scriptCliWindows': 'Windows, dans PowerShell',
	'website.shell.download.releaseNotes': '{version} · Notes de version',
	'website.shell.download.platform': 'Plateforme',
	'website.shell.download.recommended': 'Recommandé',
	'website.shell.download.includes': 'Inclut l’interface en terminal et la CLI.',
	'website.shell.download.unavailable':
		'Orchbee pour {platform} n’est pas encore disponible. Il est en préparation.',
	'website.shell.download.commandLine': 'Ligne de commande',
	'website.shell.download.commandLineLead':
		'Chaque commande installe l’interface en terminal et la CLI.',
	'website.shell.download.start':
		'Lancez ensuite <code>orchbee</code> pour ouvrir l’interface en terminal.',
	'website.shell.getSource': 'Obtenir le code source',
	'website.shell.install.windows.title': 'Application de bureau Windows',
	'website.shell.install.windows.detail':
		'S’installe pour l’utilisateur actuel uniquement, sans droits d’administrateur. Ajoute la commande <code>orchbee</code> à votre <code>Path</code>.',
	'website.shell.install.windows.note':
		'Le programme d’installation n’est pas encore signé, Windows SmartScreen peut donc vous demander de confirmer.',
	'website.shell.install.macos.title': 'Application de bureau macOS',
	'website.shell.install.macos.detail':
		'Ouvrez l’image disque et faites glisser Orchbee dans Applications. Choisissez la version adaptée à la puce de votre Mac.',
	'website.shell.install.downloadAppleSilicon': 'Télécharger pour puce Apple',
	'website.shell.install.downloadIntel': 'Télécharger pour Mac Intel',
	'website.shell.install.linux.title': 'Application de bureau Linux',
	'website.shell.install.linux.detail':
		'Rendez l’AppImage exécutable et ouvrez-la, ou installez le .deb sur Debian ou Ubuntu. Choisissez la version adaptée à votre processeur.',
	'website.shell.install.downloadAppImageX64': 'Télécharger l’AppImage x86_64',
	'website.shell.install.downloadDebX64': 'Télécharger le .deb x86_64',
	'website.shell.install.downloadAppImageArm': 'Télécharger l’AppImage ARM64',
	'website.shell.install.downloadDebArm': 'Télécharger le .deb ARM64',
	'website.shell.copyCommand': 'Copier la commande',
	'website.shell.footer.name':
		'Le nom associe <b>orch</b>estrator (chef d’orchestre) et <b>bee</b> (abeille) : des ouvrières indépendantes qui agissent comme une seule.',
	'website.shell.footer.releases': 'Versions',
	'website.shell.footer.license': 'Licence',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
