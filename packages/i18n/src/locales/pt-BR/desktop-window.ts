import type { DesktopWindowMessageId } from '../en-US';

export const ptBRDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Entrar / Sair da Tela Cheia',
	'desktop.window.action.toggleMaximized': 'Maximizar / Restaurar Janela',
	'desktop.window.category': 'Janela',
	'desktop.window.crashedClose': 'Fechar',
	'desktop.window.crashedDetail':
		'Ela parou duas vezes em menos de um minuto, por isso o Orchbee não a reabriu. Seus terminais continuam em execução.',
	'desktop.window.crashedReopen': 'Reabrir',
	'desktop.window.crashedTitle': 'A janela parou inesperadamente',
	'desktop.window.dataFolderLayoutNewer':
		'{root} foi usado pela última vez pelo Orchbee {version}, que mudou a organização da pasta. Esta versão não consegue abri-la; use o Orchbee {version} ou posterior.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'{root} foi usado pela última vez por uma versão mais recente do Orchbee, que mudou a organização da pasta. Esta versão não consegue abri-la; use essa versão ou uma posterior.',
	'desktop.window.dataFolderNotCreated':
		'O Orchbee não conseguiu preparar a pasta de dados {root}.',
	'desktop.window.dataFolderRefused': 'O Orchbee não consegue abrir a pasta de dados',
	'desktop.window.dataFolderUnreadable':
		'O Orchbee não consegue ler {record}, por isso não vai abrir {root}. Restaure o arquivo ou mova a pasta para outro lugar para começar do zero.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME não contém um caminho que o Orchbee possa usar. Defina-a como um caminho completo que comece com {system, select, windows {uma letra de unidade, como C:\\Users\\you\\.orchbee} macos {/, como /Users/you/.orchbee} other {/, como /home/you/.orchbee}} e inicie o Orchbee novamente.',
	'desktop.window.homeVariableInvalid':
		'{variable} não contém um caminho que o Orchbee possa usar. Defina-a como o caminho completo da sua pasta pessoal, começando com {system, select, windows {uma letra de unidade, como C:\\Users\\you} macos {/, como /Users/you} other {/, como /home/you}}, e inicie o Orchbee novamente.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Pressione Return para fechar esta janela.} other {Pressione Enter para fechar esta janela.}}',
	'desktop.window.placementNewer':
		'A posição da janela foi salva por uma versão mais recente do Orchbee, por isso esta versão não vai alterá-la. A janela abre no tamanho padrão e não lembra onde você a colocou.',
	'desktop.window.placementNotUpdated':
		'O Orchbee não conseguiu atualizar a posição da janela salva por uma versão anterior e a deixou como estava. A janela abre no tamanho padrão e não lembra onde você a colocou.',
	'desktop.window.recordNoticeClose': 'Fechar',
	'desktop.window.startFailed':
		'Inicie o Orchbee novamente. Se ele ainda não iniciar, reinstale-o.',
	'desktop.window.startFailedTitle': 'Não foi possível iniciar o Orchbee',
	'desktop.window.systemPermission.automation':
		'Um programa em um terminal quer controlar outro aplicativo.',
	'desktop.window.systemPermission.camera':
		'Uma página web ou um programa em um terminal quer usar a câmera.',
	'desktop.window.systemPermission.microphone':
		'Uma página web ou um programa em um terminal quer usar o microfone.',
	'desktop.window.updating': 'Atualizando para o Orchbee {version}…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
