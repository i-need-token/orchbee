import type { ProjectedTerminalMessageId } from '../en-US';

export const ptPTProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Limpar terminal',
	'terminal.projected.action.copy': 'Copiar',
	'terminal.projected.action.copyLink': 'Copiar ligação ou caminho',
	'terminal.projected.action.findNext': 'Localizar correspondência seguinte',
	'terminal.projected.action.findOpen': 'Localizar no terminal',
	'terminal.projected.action.findPrevious': 'Localizar correspondência anterior',
	'terminal.projected.action.hintsOpen': 'Seleção rápida',
	'terminal.projected.action.insertPaths': 'Inserir caminhos',
	'terminal.projected.action.insertText': 'Inserir texto',
	'terminal.projected.action.openLink': 'Abrir ligação ou ficheiro',
	'terminal.projected.action.paste': 'Colar',
	'terminal.projected.action.promptNext': 'Deslocar para o prompt da shell seguinte',
	'terminal.projected.action.promptPrevious': 'Deslocar para o prompt da shell anterior',
	'terminal.projected.action.reset': 'Repor terminal',
	'terminal.projected.action.scrollLineDown': 'Deslocar uma linha para baixo',
	'terminal.projected.action.scrollLineUp': 'Deslocar uma linha para cima',
	'terminal.projected.action.scrollPageDown': 'Deslocar uma página para baixo',
	'terminal.projected.action.scrollPageUp': 'Deslocar uma página para cima',
	'terminal.projected.action.scrollToBottom': 'Deslocar até ao fim',
	'terminal.projected.action.scrollToTop': 'Deslocar até ao início',
	'terminal.projected.action.selectAll': 'Selecionar tudo',
	'terminal.projected.action.takeControl': 'Escrever aqui',
	'terminal.projected.action.quotaResumeDecline': 'Não retomar após a reposição da quota',
	'terminal.projected.action.quotaResumeRequest': 'Retomar após a reposição da quota',
	'terminal.projected.unavailable.disconnected': 'Terminal desligado',
	'terminal.projected.unavailable.noSelection': 'Selecionar primeiro o texto',
	'terminal.projected.accessibility.deleted': 'Eliminado: {text}',
	'terminal.projected.accessibility.row': 'Linha {row} do terminal: {text}',
	'terminal.projected.accessibility.screenCursor':
		'Ecrã do terminal, cursor na linha {row}, coluna {column}',
	'terminal.projected.accessibility.selection': 'Texto selecionado: {text}',
	'terminal.projected.connectionFailure': 'A ligação ao terminal falhou.',
	'terminal.projected.connectionRecovering': 'A restabelecer a ligação…',
	'terminal.projected.disconnected': 'Desligado',
	'terminal.projected.exited': 'O terminal terminou',
	'terminal.projected.connectionRetry': 'Tentar novamente',
	'terminal.projected.machine.disconnected': 'Máquina desligada',
	'terminal.projected.machine.disconnectedDescription':
		'Os programas continuam a ser executados lá; o que for escrito não é enviado. Para ligar a máquina, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'terminal.projected.machine.givenUpDescription':
		'O Orchbee deixou de tentar restabelecer a ligação à máquina deste terminal e não consegue aceder aos respetivos terminais. Um novo terminal nessa máquina volta a tentar.',
	'terminal.projected.machine.heldBySession': 'A aguardar outra sessão',
	'terminal.projected.machine.heldBySessionDescription':
		'A sessão «{session}» ainda executa o Orchbee {version} e mantém as ligações às máquinas. Os programas continuam a ser executados lá; o que for escrito não é enviado. Quando essa sessão for atualizada, as máquinas ligam-se aqui automaticamente. Mudar para essa sessão atualiza-a.',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'Outra sessão ainda executa o Orchbee {version} e mantém as ligações às máquinas. Os programas continuam a ser executados lá; o que for escrito não é enviado. Quando essa sessão for atualizada, as máquinas ligam-se aqui automaticamente. Mudar para uma sessão mais antiga atualiza-a.',
	'terminal.projected.machine.hubElevated': 'Bloqueado por um Orchbee de administrador',
	'terminal.projected.machine.hubElevatedDescription':
		'Um Orchbee executado como administrador neste computador, por exemplo aberto por SSH ou num terminal de administrador, mantém as ligações às máquinas, pelo que a máquina deste terminal não consegue restabelecer a ligação. Ao fechar esse Orchbee, a máquina volta a ligar-se automaticamente. Os programas continuam a ser executados lá; o que for escrito não é enviado.',
	'terminal.projected.machine.localNeedsUpdate': 'Este computador precisa de ser atualizado',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'O Orchbee na máquina deste terminal é mais recente do que o deste computador. Os programas continuam a ser executados lá; o que for escrito não é enviado. Para atualizar este computador, abra Definições › Acerca de › Atualizações.',
	'terminal.projected.machine.needsUpdate': 'A máquina precisa de ser atualizada',
	'terminal.projected.machine.needsUpdateDescription':
		'O Orchbee na máquina deste terminal é mais antigo do que o deste computador. Os programas continuam a ser executados lá; o que for escrito não é enviado. Para a atualizar, selecione Atualizar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect --install».',
	'terminal.projected.machine.reconnectingDescription':
		'O Orchbee perdeu o contacto com a máquina deste terminal e está a restabelecer a ligação. Os programas continuam a ser executados lá; o que for escrito até lá não é enviado.',
	'terminal.projected.machine.removed': 'Máquina removida',
	'terminal.projected.machine.stopped': 'Parado por {machine}',
	'terminal.projected.machine.stoppedDescription':
		'{machine} recuperou estes terminais e os programas que neles corriam terminaram. Um novo terminal em {machine} volta a requisitá-la.',
	'terminal.projected.machine.stoppedUnnamed': 'Parado pela respetiva máquina',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'A máquina destes terminais recuperou-os e os programas que neles corriam terminaram. Um novo terminal nessa máquina volta a requisitá-la.',
	'terminal.projected.machine.switchToSession': 'Mudar para {session}',
	'terminal.projected.machine.update': 'Atualizar',
	'terminal.projected.machine.updateThisComputer': 'Atualizar este computador',
	'terminal.projected.machine.updating': 'A atualizar a máquina…',
	'terminal.projected.machine.updatingDescription':
		'O Orchbee está a atualizar a máquina deste terminal para a versão deste computador. Os programas continuam a ser executados lá; o que for escrito até lá não é enviado.',
	'terminal.projected.runtime.givenUp': 'Não foi possível restabelecer a ligação',
	'terminal.projected.runtime.givenUpDescription':
		'Os programas continuam a ser executados, mas o Orchbee não consegue aceder-lhes e continua a tentar. Parar todas as sessões e sair para-os; o próximo arranque reabre a disposição.',
	'terminal.projected.runtime.reconnectingDescription':
		'O Orchbee perdeu o contacto com os respetivos terminais e está a restabelecer a ligação. Os programas continuam a ser executados; o que for escrito até lá não é enviado.',
	'terminal.projected.control.busy':
		'Não foi possível escrever aqui: as janelas do Orchbee mostram demasiados terminais ao mesmo tempo. Mostre menos e tente novamente.',
	'terminal.projected.control.outcomeUnknown':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'terminal.projected.control.refused': 'Não foi possível passar a escrita para esta janela.',
	'terminal.projected.control.take': 'Escrever aqui',
	'terminal.projected.control.taking': 'A mudar…',
	'terminal.projected.control.viewOnly': 'Apenas ver',
	'terminal.projected.control.viewOnlyCropped': 'Apenas ver · Só é mostrada uma parte',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Enviar a escrita para este terminal. Até lá, só é mostrada a parte à volta do cursor; deslocar para cima para ler o resto.',
	'terminal.projected.control.viewOnlyReason': 'Enviar a escrita para este terminal.',
	'terminal.projected.quotaResume.accept': 'Retomar',
	'terminal.projected.quotaResume.decline': 'Não retomar',
	'terminal.projected.quotaResume.dismiss': 'Dispensar',
	'terminal.projected.quotaResume.due':
		'A retomar agora · {sends, select, prompt {envia: {prompt}} other {envia o seu rascunho}}',
	'terminal.projected.quotaResume.failed': 'Não foi possível retomar',
	'terminal.projected.quotaResume.held':
		'Retoma quando acabar de escrever · {sends, select, prompt {envia: {prompt}} other {envia o seu rascunho}}',
	'terminal.projected.quotaResume.inUse': 'Não retomado: o terminal estava a ser usado',
	'terminal.projected.quotaResume.notChanged': 'Não foi possível aplicar a alteração.',
	'terminal.projected.quotaResume.now': 'Retomar agora',
	'terminal.projected.quotaResume.offered': 'Retomar na reposição ({time})?',
	'terminal.projected.quotaResume.waiting':
		'Retoma na reposição ({time}) · {sends, select, prompt {envia: {prompt}} other {envia o seu rascunho}}',
	'terminal.projected.failure.control':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'terminal.projected.failure.input': 'Não foi possível enviar a entrada.',
	'terminal.projected.failure.request': 'Não foi possível concluir a ação do terminal.',
	'terminal.projected.failure.resize': 'Não foi possível redimensionar o terminal.',
	'terminal.projected.failure.selection': 'Não foi possível atualizar a seleção.',
	'terminal.projected.runtimeFailure': 'O terminal falhou',
	'terminal.projected.copy.failed': 'Não foi possível copiar a seleção.',
	'terminal.projected.clipboard.writeFailed':
		'Não foi possível copiar o texto para a área de transferência.',
	'terminal.projected.commandCompleted.body':
		'Comando concluído em {duration, number} segundos com o código de saída {exitCode, number}.',
	'terminal.projected.commandCompleted.title': 'Comando do terminal concluído',
	'terminal.projected.find.close': 'Fechar localização',
	'terminal.projected.find.idle': 'Pesquisar na saída retida do terminal.',
	'terminal.projected.find.invalidRegex': 'Introduzir uma expressão regular válida.',
	'terminal.projected.find.label': 'Localizar no terminal',
	'terminal.projected.find.matchCase': 'Maiúsculas e minúsculas',
	'terminal.projected.find.next': 'Correspondência seguinte',
	'terminal.projected.find.noResults': 'Sem correspondências',
	'terminal.projected.find.placeholder': 'Localizar',
	'terminal.projected.find.previous': 'Correspondência anterior',
	'terminal.projected.find.result': '{current, number} de {total, number} correspondências',
	'terminal.projected.find.resultLimit': 'A mostrar as primeiras {total, number} correspondências.',
	'terminal.projected.find.searching': 'A pesquisar na saída retida do terminal…',
	'terminal.projected.find.timeout': 'A pesquisa parou ao atingir o limite de tempo.',
	'terminal.projected.find.unavailable': 'Não foi possível pesquisar na saída do terminal.',
	'terminal.projected.find.useRegex': 'Usar expressão regular',
	'terminal.projected.find.wholeWord': 'Palavra inteira',
	'terminal.projected.history.evicted':
		'A saída anterior do terminal foi removida do histórico retido.',
	'terminal.projected.history.range': 'A mostrar as linhas {start} a {end} de {total} do terminal.',
	'terminal.projected.history.unavailable':
		'O histórico retido do terminal não está disponível para esta ligação.',
	'terminal.projected.hints.active':
		'{count, plural, one {Está ativa uma sugestão do terminal.} other {Estão ativas # sugestões do terminal.}} Escrever uma etiqueta ou premir Escape para cancelar.',
	'terminal.projected.hints.failed': 'Não foi possível usar o destino selecionado.',
	'terminal.projected.hints.loading': 'A procurar sugestões do terminal…',
	'terminal.projected.hints.noMatches': 'Não há destinos suportados visíveis no terminal.',
	'terminal.projected.hints.stale': 'Não foi possível selecionar o destino: a saída mudou.',
	'terminal.projected.hints.unavailable': 'Não foi possível procurar destinos na saída visível.',
	'terminal.projected.input': 'Entrada do terminal',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Seta para baixo',
	'terminal.projected.mobile.arrowLeft': 'Seta para a esquerda',
	'terminal.projected.mobile.arrowRight': 'Seta para a direita',
	'terminal.projected.mobile.arrowUp': 'Seta para cima',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Controlos móveis do terminal',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Ocultar teclado',
	'terminal.projected.mobile.keyboard.show': 'Mostrar teclado',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Progresso da tarefa do terminal',
	'terminal.projected.link.actions': 'Ações da ligação',
	'terminal.projected.link.blocked':
		'Não foi possível abrir a ligação: as ligações deste tipo estão bloqueadas.',
	'terminal.projected.link.copied': 'Copiado',
	'terminal.projected.link.copy': 'Copiar ligação',
	'terminal.projected.link.copyEmail': 'Copiar endereço de email',
	'terminal.projected.link.copyFailed': 'Não foi possível copiar a ligação.',
	'terminal.projected.link.copyPath': 'Copiar caminho',
	'terminal.projected.link.failed': 'Não foi possível abrir a ligação ou o ficheiro.',
	'terminal.projected.link.fileMissing': 'Não foi possível abrir o ficheiro: não existe.',
	'terminal.projected.link.fileOutside':
		'Não foi possível abrir o ficheiro: está fora do diretório atual do espaço de trabalho.',
	'terminal.projected.link.folder': 'Não é possível pré-visualizar pastas.',
	'terminal.projected.link.onlyOn': 'Só acessível em {machine}',
	'terminal.projected.link.openEmail': 'Escrever email',
	'terminal.projected.link.openFile': 'Abrir ficheiro',
	'terminal.projected.link.openInOrchbee': 'Abrir no Orchbee',
	'terminal.projected.link.openInSystemBrowser': 'Abrir no browser do sistema',
	'terminal.projected.link.openUrl': 'Abrir ligação',
	'terminal.projected.link.shortcut': '{modifier} + clique',
	'terminal.projected.link.stale': 'Não foi possível abrir o destino: mudou.',
	'terminal.projected.paste.failed': 'Não foi possível colar o texto da área de transferência.',
	'terminal.projected.paste.sendFailed':
		'Não foi possível colar: os ficheiros não chegaram à máquina deste terminal.',
	'terminal.projected.paste.sending': 'A enviar para a máquina deste terminal…',
	'terminal.projected.paste.sendNoSpace':
		'Não foi possível colar: a máquina deste terminal não tem espaço em disco.',
	'terminal.projected.paste.sendTooLarge':
		'Não foi possível colar: uma colagem para outra máquina leva no máximo 64 MB.',
	'terminal.projected.paste.sendUnreadable':
		'Não foi possível colar: não foi possível ler um ficheiro. Não é possível colar pastas noutra máquina.',
	'terminal.projected.pasteReview.cancel': 'Cancelar',
	'terminal.projected.pasteReview.confirm': 'Colar',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# carácter de controlo será substituído} other {# caracteres de controlo serão substituídos}} por espaços.',
	'terminal.projected.pasteReview.description':
		'Rever este texto antes de o enviar para o terminal.',
	'terminal.projected.pasteReview.multiline':
		'Esta colagem contém várias linhas e pode executar vários comandos.',
	'terminal.projected.pasteReview.original': 'Texto original da colagem',
	'terminal.projected.pasteReview.title': 'Rever colagem no terminal',
	'terminal.projected.pasteReview.truncated': 'Pré-visualização truncada.',
	'terminal.projected.screen': 'Ecrã do terminal',
	'terminal.projected.selection.evicted': 'A seleção do terminal foi removida do histórico retido.',
	'terminal.projected.launch.close': 'Fechar',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {Não é possível aceder a esta pasta.} named {Não é possível aceder a esta pasta em {machine}.} other {Não é possível aceder a esta pasta na máquina deste terminal.}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {Esta pasta não existe.} named {Esta pasta não existe em {machine}.} other {Esta pasta não existe na máquina deste terminal.}}',
	'terminal.projected.launch.executableFailed':
		'Não foi possível iniciar o programa. Verificar se o ficheiro existe e está acessível.',
	'terminal.projected.launch.failed': 'Não foi possível criar o terminal',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {Este caminho não é uma pasta.} named {Este caminho não é uma pasta em {machine}.} other {Este caminho não é uma pasta na máquina deste terminal.}}',
	'terminal.projected.newTab': 'Novo separador',
	'terminal.projected.newChildTerminal': 'Novo terminal filho',
	'terminal.projected.launch.shellFailed':
		'Não foi possível iniciar a shell. Verificar o perfil de arranque e o diretório de trabalho.',
	'terminal.projected.launch.unavailable': 'Terminal indisponível',
	'terminal.projected.heldRestore.title': 'Pasta indisponível',
	'terminal.projected.heldRestore.retry': 'Tentar novamente',
	'terminal.projected.heldRestore.startInHome': 'Iniciar na pasta pessoal',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {O terminal terminou antes do reinício · código {code}} signaled {O terminal terminou antes do reinício · sinal {signal}} failed {O terminal parou antes do reinício após uma falha de execução} other {O terminal terminou antes do reinício · código de saída indisponível}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Reabrir',
	'terminal.projected.display.failed': 'Não foi possível mostrar este terminal',
	'terminal.projected.display.failedDescription':
		'O terminal continua em execução. Tentar novamente para o voltar a mostrar.',
	'terminal.projected.display.retry': 'Tentar novamente',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
