import type { ProjectedTerminalMessageId } from '../en-US';

export const ptBRProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Limpar terminal',
	'terminal.projected.action.copy': 'Copiar',
	'terminal.projected.action.copyLink': 'Copiar link ou caminho',
	'terminal.projected.action.findNext': 'Localizar próxima correspondência',
	'terminal.projected.action.findOpen': 'Localizar no terminal',
	'terminal.projected.action.findPrevious': 'Localizar correspondência anterior',
	'terminal.projected.action.hintsOpen': 'Seleção Rápida',
	'terminal.projected.action.insertPaths': 'Inserir caminhos',
	'terminal.projected.action.insertText': 'Inserir texto',
	'terminal.projected.action.openLink': 'Abrir link ou arquivo',
	'terminal.projected.action.paste': 'Colar',
	'terminal.projected.action.promptNext': 'Rolar até o próximo prompt do shell',
	'terminal.projected.action.promptPrevious': 'Rolar até o prompt anterior do shell',
	'terminal.projected.action.reset': 'Redefinir terminal',
	'terminal.projected.action.scrollLineDown': 'Rolar uma linha para baixo',
	'terminal.projected.action.scrollLineUp': 'Rolar uma linha para cima',
	'terminal.projected.action.scrollPageDown': 'Rolar uma página para baixo',
	'terminal.projected.action.scrollPageUp': 'Rolar uma página para cima',
	'terminal.projected.action.scrollToBottom': 'Rolar até o fim',
	'terminal.projected.action.scrollToTop': 'Rolar até o início',
	'terminal.projected.action.selectAll': 'Selecionar tudo',
	'terminal.projected.action.takeControl': 'Digitar aqui',
	'terminal.projected.action.quotaResumeDecline': 'Não retomar após a renovação da cota',
	'terminal.projected.action.quotaResumeRequest': 'Retomar após a renovação da cota',
	'terminal.projected.unavailable.disconnected': 'Terminal desconectado',
	'terminal.projected.unavailable.noSelection': 'Selecione o texto primeiro',
	'terminal.projected.accessibility.deleted': 'Excluído: {text}',
	'terminal.projected.accessibility.row': 'Linha {row} do terminal: {text}',
	'terminal.projected.accessibility.screenCursor':
		'Tela do terminal, cursor na linha {row}, coluna {column}',
	'terminal.projected.accessibility.selection': 'Texto selecionado: {text}',
	'terminal.projected.connectionFailure': 'A conexão com o terminal falhou.',
	'terminal.projected.connectionRecovering': 'Reconectando…',
	'terminal.projected.disconnected': 'Desconectado',
	'terminal.projected.exited': 'O terminal foi encerrado',
	'terminal.projected.connectionRetry': 'Tentar novamente',
	'terminal.projected.machine.disconnected': 'Máquina desconectada',
	'terminal.projected.machine.disconnectedDescription':
		"Os programas continuam em execução lá; o que você digitar não será enviado. Para conectar a máquina, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'terminal.projected.machine.givenUpDescription':
		'O Orchbee parou de tentar se reconectar à máquina deste terminal e não consegue alcançar os terminais dela. Um novo terminal na máquina tentará de novo.',
	'terminal.projected.machine.heldBySession': 'Aguardando outra sessão',
	'terminal.projected.machine.heldBySessionDescription':
		'A sessão “{session}” ainda executa o Orchbee {version} e mantém as conexões com as máquinas. Os programas continuam em execução lá; o que você digitar não será enviado. Quando essa sessão for atualizada, as máquinas se conectarão aqui sozinhas. Alternar para ela a atualiza.',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'Outra sessão ainda executa o Orchbee {version} e mantém as conexões com as máquinas. Os programas continuam em execução lá; o que você digitar não será enviado. Quando essa sessão for atualizada, as máquinas se conectarão aqui sozinhas. Alternar para uma sessão mais antiga a atualiza.',
	'terminal.projected.machine.hubElevated': 'Bloqueado pelo Orchbee de administrador',
	'terminal.projected.machine.hubElevatedDescription':
		'Um Orchbee executado como administrador neste computador, como um aberto por SSH ou em um terminal de administrador, mantém as conexões com as máquinas, por isso a máquina deste terminal não consegue se reconectar. Feche esse Orchbee e a máquina se reconectará sozinha. Os programas continuam em execução lá; o que você digitar não será enviado.',
	'terminal.projected.machine.localNeedsUpdate': 'Este computador precisa de atualização',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'O Orchbee na máquina deste terminal é mais recente que o deste computador. Os programas continuam em execução lá; o que você digitar não será enviado. Para atualizar este computador, abra Configurações › Sobre › Atualizações.',
	'terminal.projected.machine.needsUpdate': 'A máquina precisa de atualização',
	'terminal.projected.machine.needsUpdateDescription':
		"O Orchbee na máquina deste terminal é mais antigo que o deste computador. Os programas continuam em execução lá; o que você digitar não será enviado. Para atualizá-lo, selecione Atualizar na página da máquina em Configurações › Máquinas ou execute 'orchbee machine connect --install'.",
	'terminal.projected.machine.reconnectingDescription':
		'O Orchbee perdeu o contato com a máquina deste terminal e está se reconectando. Os programas continuam em execução lá; o que você digitar até lá não será enviado.',
	'terminal.projected.machine.removed': 'Máquina removida',
	'terminal.projected.machine.stopped': 'Parado por {machine}',
	'terminal.projected.machine.stoppedDescription':
		'{machine} recuperou estes terminais, e os programas neles foram encerrados. Um novo terminal em {machine} volta a usá-la.',
	'terminal.projected.machine.stoppedUnnamed': 'Parado pela máquina',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'A máquina deles recuperou estes terminais, e os programas neles foram encerrados. Um novo terminal nessa máquina volta a usá-la.',
	'terminal.projected.machine.switchToSession': 'Alternar para {session}',
	'terminal.projected.machine.update': 'Atualizar',
	'terminal.projected.machine.updateThisComputer': 'Atualizar este computador',
	'terminal.projected.machine.updating': 'Atualizando a máquina…',
	'terminal.projected.machine.updatingDescription':
		'O Orchbee está atualizando a máquina deste terminal para a versão deste computador. Os programas continuam em execução lá; o que você digitar até lá não será enviado.',
	'terminal.projected.runtime.givenUp': 'Não é possível reconectar',
	'terminal.projected.runtime.givenUpDescription':
		'Os programas continuam em execução, mas o Orchbee não consegue alcançá-los e continua tentando. Parar Todas as Sessões e Sair os encerra; a próxima inicialização reabre seu layout.',
	'terminal.projected.runtime.reconnectingDescription':
		'O Orchbee perdeu o contato com seus terminais e está se reconectando. Os programas continuam em execução; o que você digitar até lá não será enviado.',
	'terminal.projected.control.busy':
		'Não foi possível digitar aqui: as janelas do Orchbee mostram terminais demais ao mesmo tempo. Mostre menos e tente novamente.',
	'terminal.projected.control.outcomeUnknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'terminal.projected.control.refused': 'Não foi possível passar a digitação para esta janela.',
	'terminal.projected.control.take': 'Digitar aqui',
	'terminal.projected.control.taking': 'Alternando…',
	'terminal.projected.control.viewOnly': 'Somente visualizar',
	'terminal.projected.control.viewOnlyCropped': 'Somente visualizar · Apenas uma parte é exibida',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Envie o que você digita para este terminal. Até lá, só é exibida a parte em volta do cursor; role para cima para ler o restante.',
	'terminal.projected.control.viewOnlyReason': 'Envie o que você digita para este terminal.',
	'terminal.projected.quotaResume.accept': 'Retomar',
	'terminal.projected.quotaResume.decline': 'Não retomar',
	'terminal.projected.quotaResume.dismiss': 'Ignorar',
	'terminal.projected.quotaResume.due':
		'Retomando agora · {sends, select, prompt {envia: {prompt}} other {envia seu rascunho}}',
	'terminal.projected.quotaResume.failed': 'Não foi possível retomar',
	'terminal.projected.quotaResume.held':
		'Retoma quando você terminar · {sends, select, prompt {envia: {prompt}} other {envia seu rascunho}}',
	'terminal.projected.quotaResume.inUse': 'Não retomado: o terminal estava em uso',
	'terminal.projected.quotaResume.notChanged': 'Não foi possível aplicar a alteração.',
	'terminal.projected.quotaResume.now': 'Retomar agora',
	'terminal.projected.quotaResume.offered': 'Retomar na renovação ({time})?',
	'terminal.projected.quotaResume.waiting':
		'Retomada: {time} · {sends, select, prompt {envia: {prompt}} other {envia seu rascunho}}',
	'terminal.projected.failure.control':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'terminal.projected.failure.input': 'Não foi possível enviar a entrada.',
	'terminal.projected.failure.request': 'Não foi possível concluir a ação do terminal.',
	'terminal.projected.failure.resize': 'Não foi possível redimensionar o terminal.',
	'terminal.projected.failure.selection': 'Não foi possível atualizar a seleção.',
	'terminal.projected.runtimeFailure': 'O terminal falhou',
	'terminal.projected.copy.failed': 'Não foi possível copiar a seleção.',
	'terminal.projected.clipboard.writeFailed':
		'Não foi possível copiar o texto para a área de transferência.',
	'terminal.projected.commandCompleted.body':
		'Comando concluído em {duration, number} segundos com código de saída {exitCode, number}.',
	'terminal.projected.commandCompleted.title': 'Comando do terminal concluído',
	'terminal.projected.find.close': 'Fechar localização',
	'terminal.projected.find.idle': 'Pesquise a saída retida do terminal.',
	'terminal.projected.find.invalidRegex': 'Insira uma expressão regular válida.',
	'terminal.projected.find.label': 'Localizar no terminal',
	'terminal.projected.find.matchCase': 'Diferenciar maiúsculas de minúsculas',
	'terminal.projected.find.next': 'Próxima correspondência',
	'terminal.projected.find.noResults': 'Nenhuma correspondência',
	'terminal.projected.find.placeholder': 'Localizar',
	'terminal.projected.find.previous': 'Correspondência anterior',
	'terminal.projected.find.result': '{current, number} de {total, number} correspondências',
	'terminal.projected.find.resultLimit': 'Mostrando as primeiras {total, number} correspondências.',
	'terminal.projected.find.searching': 'Pesquisando a saída retida do terminal…',
	'terminal.projected.find.timeout': 'A pesquisa parou depois de atingir o tempo limite.',
	'terminal.projected.find.unavailable': 'Não foi possível pesquisar a saída do terminal.',
	'terminal.projected.find.useRegex': 'Usar expressão regular',
	'terminal.projected.find.wholeWord': 'Coincidir palavra inteira',
	'terminal.projected.history.evicted':
		'A saída anterior do terminal foi removida do histórico retido.',
	'terminal.projected.history.range': 'Mostrando as linhas {start} a {end} de {total} do terminal.',
	'terminal.projected.history.unavailable':
		'O histórico retido do terminal não está disponível para esta conexão.',
	'terminal.projected.hints.active':
		'{count, plural, one {# dica do terminal está ativa.} other {# dicas do terminal estão ativas.}} Digite um rótulo ou pressione Escape para cancelar.',
	'terminal.projected.hints.failed': 'Não foi possível usar o destino selecionado.',
	'terminal.projected.hints.loading': 'Procurando dicas do terminal…',
	'terminal.projected.hints.noMatches': 'Nenhum destino com suporte está visível no terminal.',
	'terminal.projected.hints.stale': 'Não foi possível selecionar o destino: a saída mudou.',
	'terminal.projected.hints.unavailable': 'Não foi possível procurar destinos na saída visível.',
	'terminal.projected.input': 'Entrada do terminal',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Seta para baixo',
	'terminal.projected.mobile.arrowLeft': 'Seta para a esquerda',
	'terminal.projected.mobile.arrowRight': 'Seta para a direita',
	'terminal.projected.mobile.arrowUp': 'Seta para cima',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Controles móveis do terminal',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Ocultar teclado',
	'terminal.projected.mobile.keyboard.show': 'Mostrar teclado',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Progresso da tarefa do terminal',
	'terminal.projected.link.actions': 'Ações do link',
	'terminal.projected.link.blocked':
		'Não foi possível abrir o link: links deste tipo estão bloqueados.',
	'terminal.projected.link.copied': 'Copiado',
	'terminal.projected.link.copy': 'Copiar link',
	'terminal.projected.link.copyEmail': 'Copiar endereço de e-mail',
	'terminal.projected.link.copyFailed': 'Não foi possível copiar o link.',
	'terminal.projected.link.copyPath': 'Copiar caminho',
	'terminal.projected.link.failed': 'Não foi possível abrir o link ou o arquivo.',
	'terminal.projected.link.fileMissing': 'Não foi possível abrir o arquivo: ele não existe.',
	'terminal.projected.link.fileOutside':
		'Não foi possível abrir o arquivo: ele está fora do diretório atual do espaço de trabalho.',
	'terminal.projected.link.folder': 'Não é possível visualizar pastas.',
	'terminal.projected.link.onlyOn': 'Acessível somente em {machine}',
	'terminal.projected.link.openEmail': 'Escrever e-mail',
	'terminal.projected.link.openFile': 'Abrir arquivo',
	'terminal.projected.link.openInOrchbee': 'Abrir no Orchbee',
	'terminal.projected.link.openInSystemBrowser': 'Abrir no navegador do sistema',
	'terminal.projected.link.openUrl': 'Abrir link',
	'terminal.projected.link.shortcut': '{modifier} + Clique',
	'terminal.projected.link.stale': 'Não foi possível abrir o destino: ele mudou.',
	'terminal.projected.paste.failed': 'Não foi possível colar o texto da área de transferência.',
	'terminal.projected.paste.sendFailed':
		'Não foi possível colar: os arquivos não chegaram à máquina deste terminal.',
	'terminal.projected.paste.sending': 'Enviando para a máquina deste terminal…',
	'terminal.projected.paste.sendNoSpace':
		'Não foi possível colar: a máquina deste terminal está sem espaço em disco.',
	'terminal.projected.paste.sendTooLarge':
		'Não foi possível colar: uma colagem para outra máquina leva no máximo 64 MB.',
	'terminal.projected.paste.sendUnreadable':
		'Não foi possível colar: não foi possível ler um arquivo. Não é possível colar pastas em outra máquina.',
	'terminal.projected.pasteReview.cancel': 'Cancelar',
	'terminal.projected.pasteReview.confirm': 'Colar',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# caractere de controle será substituído} other {# caracteres de controle serão substituídos}} por espaços.',
	'terminal.projected.pasteReview.description': 'Revise este texto antes de enviá-lo ao terminal.',
	'terminal.projected.pasteReview.multiline':
		'Esta colagem contém várias linhas e pode executar vários comandos.',
	'terminal.projected.pasteReview.original': 'Texto original colado',
	'terminal.projected.pasteReview.title': 'Revisar colagem no terminal',
	'terminal.projected.pasteReview.truncated': 'Visualização truncada.',
	'terminal.projected.screen': 'Tela do terminal',
	'terminal.projected.selection.evicted': 'A seleção do terminal foi removida do histórico retido.',
	'terminal.projected.launch.close': 'Fechar',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {Não é possível acessar esta pasta.} named {Não é possível acessar esta pasta em {machine}.} other {Não é possível acessar esta pasta na máquina deste terminal.}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {Esta pasta não existe.} named {Esta pasta não existe em {machine}.} other {Esta pasta não existe na máquina deste terminal.}}',
	'terminal.projected.launch.executableFailed':
		'Não foi possível iniciar o programa. Verifique se o arquivo existe e está acessível.',
	'terminal.projected.launch.failed': 'Não foi possível criar o terminal',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {Este caminho não é uma pasta.} named {Este caminho não é uma pasta em {machine}.} other {Este caminho não é uma pasta na máquina deste terminal.}}',
	'terminal.projected.newTab': 'Nova Aba',
	'terminal.projected.newChildTerminal': 'Novo terminal filho',
	'terminal.projected.launch.shellFailed':
		'Não foi possível iniciar o shell. Verifique o perfil de inicialização e o diretório de trabalho dele.',
	'terminal.projected.launch.unavailable': 'Terminal indisponível',
	'terminal.projected.heldRestore.title': 'Pasta indisponível',
	'terminal.projected.heldRestore.retry': 'Tentar novamente',
	'terminal.projected.heldRestore.startInHome': 'Iniciar na pasta pessoal',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {O terminal foi encerrado antes da reinicialização · código {code}} signaled {O terminal terminou antes da reinicialização · sinal {signal}} failed {O terminal parou antes da reinicialização após uma falha de execução} other {O terminal terminou antes da reinicialização · código de saída indisponível}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Reabrir',
	'terminal.projected.display.failed': 'Não foi possível mostrar este terminal',
	'terminal.projected.display.failedDescription':
		'O terminal continua em execução. Tente novamente para mostrá-lo de novo.',
	'terminal.projected.display.retry': 'Tentar novamente',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
