import type { DesktopWindowMessageId } from '../en-US';

export const ptPTDesktopWindowMessages = {
	'desktop.window.action.toggleFullScreen': 'Entrar / sair do ecrã inteiro',
	'desktop.window.action.toggleMaximized': 'Maximizar / Restaurar janela',
	'desktop.window.category': 'Janela',
	'desktop.window.crashedClose': 'Fechar',
	'desktop.window.crashedDetail':
		'A janela parou duas vezes no espaço de um minuto, por isso o Orchbee não a reabriu. Os terminais continuam em execução.',
	'desktop.window.crashedReopen': 'Reabrir',
	'desktop.window.crashedTitle': 'A janela parou inesperadamente',
	'desktop.window.dataFolderLayoutNewer':
		'A pasta {root} foi usada pela última vez pelo Orchbee {version}, que alterou a organização da pasta. Esta versão não a consegue abrir; é necessário usar o Orchbee {version} ou posterior.',
	'desktop.window.dataFolderLayoutNewerUnnamed':
		'A pasta {root} foi usada pela última vez por uma versão mais recente do Orchbee, que alterou a organização da pasta. Esta versão não a consegue abrir; é necessário usar essa versão ou posterior.',
	'desktop.window.dataFolderNotCreated':
		'O Orchbee não conseguiu preparar a pasta de dados {root}.',
	'desktop.window.dataFolderRefused': 'O Orchbee não consegue abrir a pasta de dados',
	'desktop.window.dataFolderUnreadable':
		'O Orchbee não consegue ler {record}, por isso não vai abrir {root}. Restaurar o ficheiro ou mover a pasta para outro local para recomeçar.',
	'desktop.window.dataFolderVariableInvalid':
		'ORCHBEE_HOME não contém um caminho que o Orchbee possa usar. Definir a variável com um caminho completo que comece por {system, select, windows {uma letra de unidade, como C:\\Users\\you\\.orchbee} macos {/, como /Users/you/.orchbee} other {/, como /home/you/.orchbee}} e, em seguida, iniciar novamente o Orchbee.',
	'desktop.window.homeVariableInvalid':
		'{variable} não contém um caminho que o Orchbee possa usar. Definir a variável com o caminho completo da pasta pessoal, a começar por {system, select, windows {uma letra de unidade, como C:\\Users\\you} macos {/, como /Users/you} other {/, como /home/you}} e, em seguida, iniciar novamente o Orchbee.',
	'desktop.window.olderSessionConsoleClose':
		'{system, select, macos {Premir Return para fechar esta janela.} other {Premir Enter para fechar esta janela.}}',
	'desktop.window.placementNewer':
		'A posição da janela foi guardada por uma versão mais recente do Orchbee, por isso esta versão não a vai alterar. A janela abre com o tamanho predefinido e não memoriza o local onde foi colocada.',
	'desktop.window.placementNotUpdated':
		'O Orchbee não conseguiu atualizar a posição da janela guardada por uma versão anterior e deixou-a inalterada. A janela abre com o tamanho predefinido e não memoriza o local onde foi colocada.',
	'desktop.window.recordNoticeClose': 'Fechar',
	'desktop.window.startFailed':
		'Iniciar novamente o Orchbee. Se continuar a não iniciar, reinstalar a aplicação.',
	'desktop.window.startFailedTitle': 'O Orchbee não conseguiu iniciar',
	'desktop.window.systemPermission.automation':
		'Um programa num terminal quer controlar outra aplicação.',
	'desktop.window.systemPermission.camera':
		'Uma página Web ou um programa num terminal quer usar a câmara.',
	'desktop.window.systemPermission.microphone':
		'Uma página Web ou um programa num terminal quer usar o microfone.',
	'desktop.window.updating': 'A atualizar para o Orchbee {version}…',
} as const satisfies Readonly<Partial<Record<DesktopWindowMessageId, string>>>;
