import type { WebsiteShellMessageId } from '../en-US';

export const ptBRWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Página não encontrada — Orchbee',
	'website.shell.notFound.title': 'Página não encontrada.',
	'website.shell.notFound.body':
		'Não há nada neste endereço. A página pode ter mudado de lugar, ou o endereço pode ter sido digitado errado.',
	'website.shell.notFound.home': 'Voltar para a página inicial',
	'website.shell.skip': 'Pular para o conteúdo',
	'website.shell.menu': 'Menu',
	'website.shell.footerNavigation': 'Projeto',
	'website.shell.nav.download': 'Baixar',
	'website.shell.nav.install': 'Instalar',
	'website.shell.language': 'Idioma: {language}',
	'website.shell.languages': 'Idiomas',
	'website.shell.downloadForWindows': 'Baixar para Windows',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Baixar o Orchbee',
	'website.shell.download.handheld':
		'O Orchbee roda em computador. Abra esta página no seu computador para baixá-lo.',
	'website.shell.download.close': 'Fechar',
	'website.shell.download.npm': 'npm, em qualquer plataforma (Node.js 22 ou posterior)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS e Linux',
	'website.shell.download.scriptCliWindows': 'Windows, no PowerShell',
	'website.shell.download.releaseNotes': '{version} · Notas da versão',
	'website.shell.download.platform': 'Plataforma',
	'website.shell.download.recommended': 'Recomendado',
	'website.shell.download.includes': 'Inclui a interface de terminal e a CLI.',
	'website.shell.download.unavailable':
		'O Orchbee para {platform} ainda não foi lançado. Ele está em desenvolvimento.',
	'website.shell.download.commandLine': 'Linha de comando',
	'website.shell.download.commandLineLead': 'Cada comando instala a interface de terminal e a CLI.',
	'website.shell.download.start':
		'Depois, execute <code>orchbee</code> para abrir a interface de terminal.',
	'website.shell.getSource': 'Obter o código-fonte',
	'website.shell.install.windows.title': 'App para desktop do Windows',
	'website.shell.install.windows.detail':
		'Instala apenas para o usuário atual, sem precisar de direitos de administrador. Adiciona o comando <code>orchbee</code> ao seu <code>Path</code>.',
	'website.shell.install.windows.note':
		'O instalador ainda não tem assinatura de código, então o Windows SmartScreen pode pedir que você confirme.',
	'website.shell.install.macos.title': 'App para desktop do macOS',
	'website.shell.install.macos.detail':
		'Abra a imagem de disco e arraste o Orchbee para Aplicativos. Escolha a versão para o chip do seu Mac.',
	'website.shell.install.downloadAppleSilicon': 'Baixar para Apple Silicon',
	'website.shell.install.downloadIntel': 'Baixar para Mac com Intel',
	'website.shell.install.linux.title': 'App para desktop do Linux',
	'website.shell.install.linux.detail':
		'Torne o AppImage executável e abra-o, ou instale o .deb no Debian ou no Ubuntu. Escolha a versão para o seu processador.',
	'website.shell.install.downloadAppImageX64': 'Baixar AppImage x86_64',
	'website.shell.install.downloadDebX64': 'Baixar .deb x86_64',
	'website.shell.install.downloadAppImageArm': 'Baixar AppImage ARM64',
	'website.shell.install.downloadDebArm': 'Baixar .deb ARM64',
	'website.shell.copyCommand': 'Copiar comando',
	'website.shell.footer.name':
		'O nome combina <b>orch</b>estrator (orquestrador) com <b>bee</b> (abelha): trabalhadores independentes que se coordenam como um só.',
	'website.shell.footer.releases': 'Versões',
	'website.shell.footer.license': 'Licença',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
