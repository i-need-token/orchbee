import type { WebsiteShellMessageId } from '../en-US';

export const ptPTWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Página não encontrada — Orchbee',
	'website.shell.notFound.title': 'Página não encontrada.',
	'website.shell.notFound.body':
		'Não há nada neste endereço. A página pode ter sido movida ou o endereço pode estar mal escrito.',
	'website.shell.notFound.home': 'Voltar à página inicial',
	'website.shell.skip': 'Saltar para o conteúdo',
	'website.shell.menu': 'Menu',
	'website.shell.footerNavigation': 'Projeto',
	'website.shell.nav.download': 'Transferir',
	'website.shell.nav.install': 'Instalar',
	'website.shell.language': 'Idioma: {language}',
	'website.shell.languages': 'Idiomas',
	'website.shell.downloadForWindows': 'Transferir para Windows',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Transferir o Orchbee',
	'website.shell.download.handheld':
		'O Orchbee funciona num computador. Para o transferir, basta abrir esta página no computador.',
	'website.shell.download.close': 'Fechar',
	'website.shell.download.npm': 'npm, em qualquer plataforma (Node.js 22 ou posterior)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS e Linux',
	'website.shell.download.scriptCliWindows': 'Windows, no PowerShell',
	'website.shell.download.releaseNotes': '{version} · Notas de versão',
	'website.shell.download.platform': 'Plataforma',
	'website.shell.download.recommended': 'Recomendado',
	'website.shell.download.includes': 'Inclui a interface de terminal e a CLI.',
	'website.shell.download.unavailable':
		'O Orchbee para {platform} ainda não foi lançado. Está em desenvolvimento.',
	'website.shell.download.commandLine': 'Linha de comandos',
	'website.shell.download.commandLineLead': 'Cada comando instala a interface de terminal e a CLI.',
	'website.shell.download.start':
		'Depois, basta executar <code>orchbee</code> para abrir a interface de terminal.',
	'website.shell.getSource': 'Obter o código-fonte',
	'website.shell.install.windows.title': 'Aplicação de ambiente de trabalho para Windows',
	'website.shell.install.windows.detail':
		'Instala apenas para o utilizador atual; não são necessários direitos de administrador. Adiciona o comando <code>orchbee</code> ao <code>Path</code>.',
	'website.shell.install.windows.note':
		'O instalador ainda não tem assinatura de código, por isso o Windows SmartScreen pode pedir uma confirmação.',
	'website.shell.install.macos.title': 'Aplicação de ambiente de trabalho para macOS',
	'website.shell.install.macos.detail':
		'Basta abrir a imagem de disco e arrastar o Orchbee para Aplicações. Escolher a versão que corresponde ao chip do Mac.',
	'website.shell.install.downloadAppleSilicon': 'Transferir para Apple silicon',
	'website.shell.install.downloadIntel': 'Transferir para Mac com Intel',
	'website.shell.install.linux.title': 'Aplicação de ambiente de trabalho para Linux',
	'website.shell.install.linux.detail':
		'Basta tornar a AppImage executável e abri-la, ou instalar o .deb em Debian ou Ubuntu. Escolher a versão que corresponde ao processador.',
	'website.shell.install.downloadAppImageX64': 'Transferir AppImage x86_64',
	'website.shell.install.downloadDebX64': 'Transferir .deb x86_64',
	'website.shell.install.downloadAppImageArm': 'Transferir AppImage ARM64',
	'website.shell.install.downloadDebArm': 'Transferir .deb ARM64',
	'website.shell.copyCommand': 'Copiar comando',
	'website.shell.footer.name':
		'O nome junta <b>orch</b>estrator («orquestrador») e <b>bee</b> («abelha»): trabalhadoras independentes que se coordenam como uma só.',
	'website.shell.footer.releases': 'Versões',
	'website.shell.footer.license': 'Licença',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
