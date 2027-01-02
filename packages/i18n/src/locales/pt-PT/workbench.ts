import type { WorkbenchMessageId } from '../en-US';

export const ptPTWorkbenchMessages = {
	'workbench.launch.machineDisconnected':
		'A máquina deste espaço de trabalho está desligada. Para a ligar, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'workbench.launch.requestTooLarge':
		'Não foi possível iniciar o terminal; encurte os argumentos ou as variáveis de ambiente do programa nas Definições.',
	'workbench.launch.terminalLimitReached':
		'Esta sessão atingiu o limite de 1024 terminais. Feche alguns terminais para abrir novos.',
	'workbench.machines.change': 'Mudar de máquina',
	'workbench.machines.changeDisconnected':
		'Essa máquina está desligada. Para a ligar, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'workbench.machines.changeDisconnectedNoFolder':
		'Essa máquina está desligada e este espaço de trabalho ainda não tem uma pasta lá. Para a ligar, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'workbench.machines.changeDisconnectedNoFolderNamed':
		'A máquina {machine} está desligada e este espaço de trabalho ainda não tem uma pasta lá. Para a ligar, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'workbench.machines.disconnectedNamed':
		'A máquina {machine} está desligada. Para a ligar, selecione Ligar na respetiva página em Definições › Máquinas ou execute «orchbee machine connect».',
	'workbench.machines.changeFailed': 'Não foi possível mudar de máquina.',
	'workbench.machines.moveAlong':
		'Mover também {terminals, plural, =0 {} one {# terminal inativo} other {# terminais inativos}}{both, select, true { e } other {}}{pages, plural, =0 {} one {# página Web} other {# páginas Web}}',
	'workbench.machines.moveAlongUntold':
		'Mover também os terminais inativos{pages, plural, =0 {} one { e # página Web} other { e # páginas Web}}',
	'workbench.machines.moveConfirm': 'Mover',
	'workbench.machines.moveLeft':
		'{failed, plural, =0 {} other {Não foi possível mover {failedNames}{reason, select, disconnected {; a máquina {machine} está desligada} limit {; esta sessão atingiu o limite de terminais} other {}}.}}{running, plural, =0 {} one {{failed, plural, =0 {} other { }}{runningNames} está agora a executar algo, por isso fica onde está.} other {{failed, plural, =0 {} other { }}{runningNames} estão agora a executar algo, por isso ficam onde estão.}}',
	'workbench.machines.moveName': '«{name}»{count, plural, =1 {} other { (#)}}',
	'workbench.machines.moveNamesMore': '{count, plural, one {mais #} other {mais #}}',
	'workbench.machines.moveNewTerminals': 'Os novos terminais vão abrir lá.',
	'workbench.machines.movePages':
		'{count, plural, one {{names} volta a carregar lá.} other {{names} voltam a carregar lá.}}',
	'workbench.machines.moveReading': 'A verificar que terminais estão inativos…',
	'workbench.machines.moveRunning':
		'{count, plural, one {{names} está a executar algo e fica onde está.} other {{names} estão a executar algo e ficam onde estão.}}',
	'workbench.machines.moveTerminals':
		'{count, plural, one {{names} volta a iniciar lá, sem a saída até agora.} other {{names} voltam a iniciar lá, sem a saída até agora.}}',
	'workbench.machines.moveTitle': 'Mover «{workspace}» para {machine}?',
	'workbench.machines.moveTitleHere': 'Mover «{workspace}» para este computador?',
	'workbench.machines.moveUnknown':
		'{count, plural, one {Não foi possível saber se {names} está inativo, por isso fica onde está.} other {Não foi possível saber se {names} estão inativos, por isso ficam onde estão.}}',
	'workbench.machines.moveUntold':
		'Os terminais que estejam a executar algo ficam onde estão; os restantes voltam a iniciar lá, sem a saída até agora.',
	'workbench.machines.restart': 'Reiniciar',
	'workbench.machines.restartStops':
		'O programa {program} será terminado. Os ficheiros não são movidos.',
	'workbench.machines.restartStopsProgram':
		'O programa em execução nele será terminado. Os ficheiros não são movidos.',
	'workbench.machines.restartTitle': 'Reiniciar este terminal em {machine}?',
	'workbench.machines.restartTitleHere': 'Reiniciar este terminal neste computador?',
	'workbench.machines.terminals': '{count, plural, one {# terminal} other {# terminais}}',
	'workbench.workspaces.moveToProject': 'Mover para projeto',
	'workbench.workspaces.createProject': 'Novo projeto e mover',
	'workbench.workspaces.ungroup': 'Remover do projeto',
	'workbench.workspaces.menu.close': 'Fechar',
	'workbench.workspaces.menu.newProject': 'Novo projeto…',
	'workbench.workspaces.menu.rename': 'Mudar o nome',
	'workbench.workspaces.rename.title': 'Mudar o nome do espaço de trabalho',
	'workbench.projects.menu.dissolve': 'Desagrupar',
	'workbench.projects.menu.rename': 'Mudar o nome',
	'workbench.projects.rename.title': 'Mudar o nome do projeto',
	'workbench.names.required': 'Introduza um nome.',
	'workbench.names.tooLong': 'Utilize no máximo 512 carateres.',
	'workbench.names.renameSubmit': 'Mudar o nome',
	'workbench.panels.rename.title': 'Mudar o nome do painel',
	'workbench.panels.rename.menu': 'Mudar o nome',
	'workbench.panels.rename.help': 'Deixe em branco para usar o nome original.',
	'workbench.projects.closeAll': 'Fechar todos os espaços de trabalho',
	'workbench.projects.close.closing': 'A fechar os espaços de trabalho do projeto · {label}',
	'workbench.projects.closeAll.description':
		'Termina todos os terminais dos espaços de trabalho de «{name}». O projeto, os ramos e os checkouts são mantidos.',
	'workbench.projects.closeAll.title':
		'{count, plural, =0 {Fechar os espaços de trabalho?} =1 {Fechar o espaço de trabalho?} other {Fechar # espaços de trabalho?}}',
	'workbench.sidebar.items.newWorkspace': 'Novo espaço de trabalho',
	'workbench.projects.new.name': 'Nome',
	'workbench.projects.new.title': 'Novo projeto',
	'workbench.actions.categories.navigation': 'Navegação',
	'workbench.actions.categories.panels': 'Painéis',
	'workbench.actions.categories.projects': 'Projetos',
	'workbench.actions.categories.search': 'Pesquisar',
	'workbench.actions.categories.terminal': 'Terminal',
	'workbench.actions.categories.tabs': 'Separadores',
	'workbench.actions.categories.view': 'Ver',
	'workbench.focus.actions.activeTerminal': 'Focar o terminal ativo',
	'workbench.focus.actions.nextRegion': 'Focar a região seguinte',
	'workbench.focus.actions.previousRegion': 'Focar a região anterior',
	'workbench.focus.actions.sidebar': 'Focar a barra lateral',
	'workbench.focus.actions.tabStrip': 'Focar a barra de separadores',
	'workbench.terminal.actions.closeActive': 'Fechar o terminal ativo',
	'workbench.terminal.actions.fontSize.decrease': 'Diminuir o tamanho do tipo de letra do terminal',
	'workbench.terminal.actions.fontSize.increase': 'Aumentar o tamanho do tipo de letra do terminal',
	'workbench.terminal.actions.fontSize.reset': 'Repor o tamanho do tipo de letra do terminal',
	'workbench.rail.label': 'Projetos',
	'workbench.rail.new': 'Novo',
	'workbench.rail.allWorkspaces': 'Todos os espaços de trabalho',
	'workbench.rail.recents': 'Espaços de trabalho fora de projetos',
	'workbench.rail.scopeState': '{scope}, {state}',
	'workbench.rail.more': 'Definições e mais',
	'workbench.rail.more.inBrowser': '{name}, abre no browser do sistema',
	'workbench.rail.more.shortcuts': 'Atalhos de teclado',
	'workbench.rail.more.whatsNew': 'Novidades',
	'workbench.rail.more.x': 'X (Twitter)',
	'workbench.sidebar.productName': 'Orchbee',
	'workbench.sidebar.label': 'Navegação do Workbench',
	'workbench.sidebar.actions.hide': 'Ocultar a barra lateral',
	'workbench.sidebar.actions.show': 'Mostrar a barra lateral',
	'workbench.sidebar.actions.toggle': 'Alternar a barra lateral',
	'workbench.sidebar.items.newTerminal': 'Novo terminal',
	'workbench.sidebar.items.search': 'Pesquisar',
	'workbench.sidebar.items.settings': 'Definições',
	'workbench.settings.actions.openSetting': 'Abrir definição',
	'workbench.settings.actions.openFile': 'Abrir ficheiro de definições',
	'workbench.sidebar.items.shortcuts': 'Atalhos',
	'workbench.sidebar.items.update': 'Atualizar',
	'workbench.sidebar.items.updateTooltip':
		'Mudar para o Orchbee {version}. Os terminais continuam em execução.',
	'workbench.repository.star': 'Dar uma estrela no GitHub',
	'workbench.repository.starButton': 'Dar uma estrela',
	'workbench.repository.starHint':
		'Está a gostar do Orchbee? Uma estrela no GitHub ajuda outras pessoas a encontrá-lo.',
	'workbench.update.downloading': 'A transferir o Orchbee {version}…',
	'workbench.update.downloadingProgress':
		'A transferir o Orchbee {version}… {progress, number, percent}',
	'workbench.update.keepsRunning': 'Os terminais e os agentes continuam em execução.',
	'workbench.update.name': 'Atualizar para o Orchbee {version}',
	'workbench.update.newVersionAt': '{place}, nova versão disponível',
	'workbench.update.notice.session': 'A sessão precisa de ser atualizada',
	'workbench.update.notice.title': 'Nova versão disponível',
	'workbench.update.stopped.backgroundPrograms':
		'A aguardar que termine um comando configurado ou uma tarefa de plug-in.',
	'workbench.update.stopped.busy': 'A aguardar que termine outra atualização da sessão.',
	'workbench.update.stopped.checkFailed': 'Não foi possível procurar atualizações.',
	'workbench.update.stopped.clients': 'A aguardar que um Orchbee mais antigo feche.',
	'workbench.update.stopped.downloadFailed': 'A transferência falhou.',
	'workbench.update.stopped.hostRequired':
		'À sua espera: esta atualização reinicia todos os terminais.',
	'workbench.update.stopped.installFailed': 'Não foi possível instalar a atualização.',
	'workbench.update.stopped.launchFailed': 'Não foi possível abrir a nova versão.',
	'workbench.update.stopped.other': 'A atualização da sessão não foi concluída.',
	'workbench.update.switching': 'A mudar para o Orchbee {version}…',
	'workbench.update.unavailable': 'De momento, não há nada para atualizar.',
	'workbench.update.installing': 'A instalar a atualização…',
	'workbench.update.installFailed':
		'Não foi possível instalar a atualização. Tente novamente ou execute orchbee update.',
	'workbench.update.failed':
		'Não foi possível abrir a nova versão. Prima Atualizar para tentar novamente.',
	'workbench.update.failedSessionStopped':
		'Não foi possível abrir a nova versão depois de a sessão parar. Prima Restabelecer ligação para a iniciar novamente.',
	'workbench.update.hostReplacementWithdrawn':
		'Entretanto, a sessão foi atualizada. Nenhum terminal é reiniciado.',
	'workbench.update.waiting.backgroundPrograms':
		'A sessão executa um Orchbee mais antigo enquanto um comando configurado ou uma tarefa de plug-in está em execução nela. Prima Atualizar quando terminar.',
	'workbench.update.waiting.backgroundProgramsByItself':
		'A sessão executa um Orchbee mais antigo enquanto um comando configurado ou uma tarefa de plug-in está em execução nela. Quando terminar, a sessão atualiza-se sozinha.',
	'workbench.update.waiting.busy':
		'A sessão executa um Orchbee mais antigo enquanto outra atualização da mesma ainda está em curso. Prima Atualizar quando terminar.',
	'workbench.update.waiting.busyByItself':
		'A sessão executa um Orchbee mais antigo enquanto outra atualização da mesma ainda está em curso. Quando terminar, a sessão atualiza-se sozinha.',
	'workbench.update.waiting.clients':
		'A sessão executa um Orchbee mais antigo porque está ligado a ela um Orchbee mais antigo. Feche esse Orchbee e, em seguida, prima Atualizar.',
	'workbench.update.waiting.clientsByItself':
		'A sessão executa um Orchbee mais antigo porque está ligado a ela um Orchbee mais antigo. Quando fechar esse Orchbee, a sessão atualiza-se sozinha.',
	'workbench.update.waiting.hostRequired':
		'Atualizar a sessão reinicia todos os terminais, por isso aguarda por si: prima Atualizar quando estiver pronto.',
	'workbench.update.waiting.other':
		'A sessão ainda executa um Orchbee mais antigo porque a atualização não terminou. Prima Atualizar para tentar novamente.',
	'workbench.update.machines':
		'A atualizar o Orchbee em {count, plural, one {# máquina} other {# máquinas}}…',
	'workbench.update.session.updating':
		'A atualizar a sessão para o Orchbee {version}. Os terminais continuam em execução.',
	'workbench.update.session.backgroundPrograms':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto um comando configurado ou uma tarefa de plug-in está em execução nela. Prima Atualizar quando terminar.',
	'workbench.update.session.backgroundProgramsByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto um comando configurado ou uma tarefa de plug-in está em execução nela. Quando terminar, a sessão atualiza-se sozinha.',
	'workbench.update.session.busy':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto outra atualização da mesma ainda está em curso. Prima Atualizar quando terminar.',
	'workbench.update.session.busyByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto outra atualização da mesma ainda está em curso. Quando terminar, a sessão atualiza-se sozinha.',
	'workbench.update.session.clients':
		'A sessão ainda executa o Orchbee {sessionVersion} porque está ligado a ela um Orchbee mais antigo. Feche esse Orchbee e, em seguida, prima Atualizar.',
	'workbench.update.session.clientsByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} porque está ligado a ela um Orchbee mais antigo. Quando fechar esse Orchbee, a sessão atualiza-se sozinha.',
	'workbench.update.session.hostRequired':
		'A sessão ainda executa o Orchbee {sessionVersion}. Atualizá-la reinicia todos os terminais, por isso aguarda por si: prima Atualizar quando estiver pronto.',
	'workbench.update.session.other':
		'A sessão ainda executa o Orchbee {sessionVersion} porque a atualização não terminou. Prima Atualizar para tentar novamente.',
	'workbench.update.terminalsLeft.notice':
		'{count, plural, offset:1 =1 {Não foi possível passar «{title}» ({workspace}) para a nova versão. Continua em execução na versão antiga.} one {Não foi possível passar «{title}» ({workspace}) e mais # terminal para a nova versão. Continuam em execução na versão antiga.} other {Não foi possível passar «{title}» ({workspace}) e mais # terminais para a nova versão. Continuam em execução na versão antiga.}}',
	'workbench.update.terminalsLeft.action':
		'{count, plural, =1 {Mostrar terminal} other {Mostrar terminais}}',
	'workbench.update.terminalsLeft.title': 'Terminais na versão antiga',
	'workbench.update.terminalsLeft.description':
		'Continuam em execução tal como estão. Reiniciar um deles termina o programa nele. Um novo terminal inicia no seu lugar, na mesma pasta, com a nova versão. Com a opção Restaurar terminais após reiniciar ativada, mostra a saída anterior. Um agente suportado continua a respetiva conversa.',
	'workbench.update.terminalsLeft.goTo': 'Ir para',
	'workbench.update.terminalsLeft.restart': 'Reiniciar',
	'workbench.update.terminalsLeft.restarting': 'A reiniciar…',
	'workbench.update.terminalsLeft.restartFailed':
		'Não foi possível reiniciar. Continua em execução na versão antiga.',
	'workbench.update.terminalsLeft.restartAll': 'Reiniciar todos',
	'workbench.update.terminalsLeft.close': 'Fechar',
	'workbench.update.hostReplacement.title': 'Reiniciar os terminais para atualizar?',
	'workbench.update.hostReplacement.description':
		'Esta atualização não consegue manter os terminais em execução. Cada terminal reinicia na respetiva pasta e os programas em execução nos terminais terminam.',
	'workbench.update.hostReplacement.confirm': 'Reiniciar',
	'workbench.actions.unavailable': 'Isto não está disponível de momento.',
	'workbench.tabs.rename.notApplied': 'Não foi possível mudar o nome do separador.',
	'workbench.tabs.move.notApplied': 'Não foi possível mover o separador.',
	'workbench.tabs.move.menu': 'Mover para',
	'workbench.tabs.move.action': 'Mover separador para…',
	'workbench.tabs.switch.notApplied': 'Não foi possível mudar de separador.',
	'workbench.panels.move.notApplied': 'Não foi possível mover o painel.',
	'workbench.panels.split.notApplied': 'Não foi possível dividir o painel.',
	'workbench.panels.split.limit':
		'Não foi possível dividir aqui: já há demasiadas divisões. Escolha outro local ou um novo separador.',
	'workbench.terminal.paths.notInserted': 'Não foi possível inserir os caminhos no terminal.',
	'workbench.projects.create.notApplied': 'Não foi possível criar o projeto.',
	'workbench.projects.rename.notApplied': 'Não foi possível mudar o nome do projeto.',
	'workbench.workspaces.rename.notApplied': 'Não foi possível mudar o nome do espaço de trabalho.',
	'workbench.workspaces.create.notApplied': 'Não foi possível criar o espaço de trabalho.',
	'workbench.tab.close.notApplied': 'Não foi possível fechar o separador.',
	'workbench.panel.close.notApplied': 'Não foi possível fechar o painel.',
	'workbench.sidebar.environment.development': 'Dev',
	'workbench.sidebar.environment.test': 'Teste',
	'workbench.sidebar.environment.developmentCheckout':
		'Compilação de desenvolvimento a partir do checkout {checkout}',
	'workbench.sidebar.environment.testCheckout':
		'Compilação de teste a partir do checkout {checkout}',
	'workbench.sidebar.sections.project': 'Espaços de trabalho',
	'workbench.sidebar.sections.recents': 'Espaços de trabalho',
	'workbench.recents.actions.collapse': 'Reduzir espaços de trabalho',
	'workbench.recents.actions.expand': 'Expandir espaços de trabalho',
	'workbench.recents.actions.toggleExpansion': 'Alternar a expansão dos espaços de trabalho',
	'workbench.sidebar.drop.endOfProjects': 'Fim dos projetos',
	'workbench.projects.actions.collapse': 'Reduzir projeto',
	'workbench.projects.actions.create': 'Criar projeto',
	'workbench.projects.actions.createWorkspace': 'Novo espaço de trabalho',
	'workbench.projects.actions.expand': 'Expandir projeto',
	'workbench.projects.actions.manage': 'Gerir projeto…',
	'workbench.projects.actions.new': 'Novo projeto…',
	'workbench.projects.actions.options': 'Opções do projeto',
	'workbench.projects.actions.remove': 'Desagrupar',
	'workbench.projects.actions.reorder': 'Reordenar projeto',
	'workbench.sidebar.actions.chooseScope': 'Escolher o projeto que a barra lateral lista',
	'workbench.projects.actions.toggleExpansion': 'Alternar a expansão do projeto',
	'workbench.projects.create.description': 'Abre-se um terminal nesta pasta.',
	'workbench.projects.create.path': 'Caminho da pasta',
	'workbench.projects.create.pathDescription':
		'Introduza um caminho absoluto. O browser não consegue verificar se existe.',
	'workbench.projects.create.pathOnMachine':
		'Uma pasta em {machine}.{home, select, known { ~ é a respetiva pasta pessoal.} other {}}',
	'workbench.projects.create.pathPlaceholder': '/caminho/para/projeto',
	'workbench.projects.create.title': 'Abrir pasta',
	'workbench.projects.folderAcquisition.failure.busy': 'Já está em curso outra seleção de pasta.',
	'workbench.projects.folderAcquisition.failure.controlUnavailable':
		'A seleção de pastas do ambiente de trabalho já não está disponível. Tente novamente depois de a janela voltar a ligar-se.',
	'workbench.projects.folderAcquisition.failure.dialogFailed':
		'Não foi possível abrir o seletor de pastas do sistema.',
	'workbench.projects.folderAcquisition.failure.dismiss': 'OK',
	'workbench.projects.folderAcquisition.failure.title': 'Não foi possível adicionar a pasta',
	'workbench.projects.folderAcquisition.failure.validationFailed':
		'Não foi possível verificar a pasta selecionada.',
	'workbench.resource.actions.cancel': 'Cancelar',
	'workbench.resource.actions.close': 'Fechar',
	'workbench.resource.actions.create': 'Criar',
	'workbench.workspaces.actions.delete': 'Fechar espaço de trabalho',
	'workbench.workspaces.actions.activate': 'Ativar espaço de trabalho',
	'workbench.workspaces.actions.manage': 'Gerir espaço de trabalho…',
	'workbench.workspaces.actions.options': 'Opções do espaço de trabalho',
	'workbench.workspaces.actions.reorder': 'Reordenar espaço de trabalho',
	'workbench.workspaces.agents.actions.collapse':
		'Ocultar {count, plural, one {# agente} other {# agentes}} em {workspace}',
	'workbench.workspaces.agents.actions.expand':
		'Mostrar {count, plural, one {# agente} other {# agentes}} em {workspace}',
	'workbench.workspaces.agents.actions.navigate': 'Abrir agente',
	'workbench.workspaces.agents.count':
		'{count, plural, one {# agente ativo} other {# agentes ativos}}',
	'workbench.workspaces.agents.location': '{tab} · Painel {panel} · {terminal}',
	'workbench.workspaces.agents.location.childTerminal': 'Terminal {position}',
	'workbench.workspaces.agents.location.primaryTerminal': 'Terminal principal',
	'workbench.workspaces.agents.navigationLabel': '{provider}, {status}, {location}',
	'workbench.workspaces.agents.navigationUnavailable': 'Este agente já não está disponível',
	'workbench.workspaces.close.changed':
		'Não foi possível fechar o espaço de trabalho; foi alterado.',
	'workbench.workspaces.close.closing': 'A fechar o espaço de trabalho · {label}',
	'workbench.workspaces.confirmDelete.description':
		'Termina todos os terminais de «{name}». Os ramos e os checkouts são mantidos.',
	'workbench.workspaces.confirmDelete.title': 'Fechar o espaço de trabalho?',
	'workbench.workspaces.empty.directory': 'Diretório: {path}',
	'workbench.workspaces.empty.noDirectory': 'Nenhum diretório configurado.',
	'workbench.workspaces.empty.startAgent': 'Iniciar agente',
	'workbench.workspaces.git.added':
		'{count, plural, one {# linha adicionada} other {# linhas adicionadas}}',
	'workbench.workspaces.git.removed':
		'{count, plural, one {# linha removida} other {# linhas removidas}}',
	'workbench.workspaces.machineBlocked': 'Bloqueada',
	'workbench.workspaces.machineDisconnected': 'Desligada',
	'workbench.workspaces.names.default': 'Espaço de trabalho',
	'workbench.workspaces.setup.directoryRefused.inaccessible': 'Não é possível aceder a esta pasta.',
	'workbench.workspaces.setup.directoryRefused.missing': 'Esta pasta não existe.',
	'workbench.workspaces.setup.directoryRefused.notADirectory': 'Este caminho não é uma pasta.',
	'workbench.workspaces.setup.directoryRefused.unavailable': 'Não é possível usar esta pasta.',
	'workbench.workspaces.setup.directoryRefusedNotice.inaccessible':
		'Não foi possível usar {path}: não é possível aceder à pasta.',
	'workbench.workspaces.setup.directoryRefusedNotice.missing':
		'Não foi possível usar {path}: a pasta não existe.',
	'workbench.workspaces.setup.directoryRefusedNotice.notADirectory':
		'Não foi possível usar {path}: não é uma pasta.',
	'workbench.workspaces.setup.directoryRefusedNotice.unavailable': 'Não foi possível usar {path}.',
	'workbench.workspaces.setup.notApplied': 'Não foi possível aplicar a alteração.',
	'workbench.workspaces.setup.outcomeUnknown':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'workbench.workspaces.setup.stale':
		'Não foi possível aplicar a alteração porque outra coisa mudou primeiro.',
	'workbench.search.dialog.title': 'Pesquisar no Orchbee',
	'workbench.search.dialog.description':
		'Encontre agentes, espaços de trabalho, ações, definições e ficheiros e, em seguida, abra ou execute o resultado selecionado.',
	'workbench.search.filters.label': 'Filtros de pesquisa',
	'workbench.search.filters.all': 'Tudo',
	'workbench.search.filters.agents': 'Agentes',
	'workbench.search.filters.workspaces': 'Espaços de trabalho',
	'workbench.search.filters.actions': 'Ações',
	'workbench.search.filters.settings': 'Definições',
	'workbench.search.filters.files': 'Ficheiros',
	'workbench.search.input.all':
		'Pesquisar agentes, espaços de trabalho, ações, definições e ficheiros…',
	'workbench.search.input.agents': 'Pesquisar agentes…',
	'workbench.search.input.workspaces': 'Pesquisar espaços de trabalho…',
	'workbench.search.input.actions': 'Pesquisar ações…',
	'workbench.search.input.settings': 'Pesquisar definições…',
	'workbench.search.input.files': 'Pesquisar ficheiros por nome…',
	'workbench.search.results.label': 'Resultados da pesquisa',
	'workbench.search.results.count':
		'{count, plural, =0 {Sem resultados} one {# resultado} other {# resultados}}',
	'workbench.search.searching': 'A pesquisar…',
	'workbench.search.groups.top': 'Melhor resultado',
	'workbench.search.groups.recent': 'Recentes',
	'workbench.search.groups.suggested': 'Sugestões',
	'workbench.search.groups.waiting': 'À sua espera',
	'workbench.search.showAll.agents': 'Mostrar todos os {count} agentes',
	'workbench.search.showAll.workspaces': 'Mostrar todos os {count} espaços de trabalho',
	'workbench.search.showAll.actions': 'Mostrar todas as {count} ações',
	'workbench.search.showAll.settings': 'Mostrar todas as {count} definições',
	'workbench.search.showAll.files': 'Mostrar todos os {count} ficheiros',
	'workbench.search.noMatch.all': 'Nada corresponde a «{query}»',
	'workbench.search.noMatch.agents': 'Nenhum agente corresponde a «{query}»',
	'workbench.search.noMatch.workspaces': 'Nenhum espaço de trabalho corresponde a «{query}»',
	'workbench.search.noMatch.actions': 'Nenhuma ação corresponde a «{query}»',
	'workbench.search.noMatch.settings': 'Nenhuma definição corresponde a «{query}»',
	'workbench.search.noMatch.files': 'Nenhum ficheiro corresponde a «{query}»',
	'workbench.search.noMatch.options': 'Nenhuma opção corresponde a «{query}»',
	'workbench.search.searchAll':
		'{count, plural, =0 {Pesquisar «{query}» em tudo} one {Pesquisar «{query}» em tudo (# resultado)} other {Pesquisar «{query}» em tudo (# resultados)}}',
	'workbench.search.find.terminal': 'Localizar «{query}» no terminal',
	'workbench.search.find.files': 'Localizar «{query}» nos ficheiros',
	'workbench.search.empty.all': 'Ainda não há nada para mostrar',
	'workbench.search.empty.agents': 'Sem agentes',
	'workbench.search.empty.workspaces': 'Sem espaços de trabalho',
	'workbench.search.empty.actions': 'Sem ações',
	'workbench.search.empty.settings': 'Sem definições',
	'workbench.search.empty.files': 'Escreva um nome de ficheiro para o encontrar',
	'workbench.search.empty.filesIn': 'Escreva um nome de ficheiro para pesquisar em {workspace}',
	'workbench.search.goToLine.noEditor': 'Abra primeiro um editor de texto para ir para uma linha.',
	'workbench.search.providers.loading': 'A pesquisar {provider}…',
	'workbench.search.providers.failed': 'Não foi possível pesquisar {provider}.',
	'workbench.search.providers.retry': 'Tentar novamente',
	'workbench.search.providers.files': 'ficheiros',
	'workbench.search.files.offline':
		'A máquina {machine} não está ligada, por isso não é possível pesquisar os respetivos ficheiros.',
	'workbench.search.files.limited':
		'A mostrar os primeiros {count} ficheiros. Continue a escrever para restringir os resultados.',
	'workbench.search.workspace.current': 'Atual',
	'workbench.search.machine.notConnected': 'Não ligada',
	'workbench.notifications.close': 'Fechar notificação',
	'workbench.quickInput.busy': 'A trabalhar…',
	'workbench.quickInput.cancel': 'Cancelar',
	'workbench.quickInput.label': 'Entrada rápida',
	'workbench.quickInput.noMatches': 'Nenhum item correspondente',
	'workbench.quickInput.ok': 'OK',
	'workbench.quickInput.selectedCount': '{count} selecionados',
	'workbench.quickInput.step': 'Passo {current} de {total}',
	'workbench.search.actions.needsContext': 'Abra o item relevante antes de executar esta ação.',
	'workbench.search.arguments.prompt': 'Escolha uma opção para {action}',
	'workbench.search.arguments.placeholder': 'Pesquisar opções…',
	'workbench.search.footer.select': 'Selecionar',
	'workbench.search.footer.run': 'Executar',
	'workbench.search.footer.openSetting': 'Abrir nas Definições',
	'workbench.search.footer.openFile': 'Abrir ficheiro',
	'workbench.search.footer.goToAgent': 'Ir para o agente',
	'workbench.search.footer.switchWorkspace': 'Mudar para o espaço de trabalho',
	'workbench.search.footer.showAll': 'Mostrar tudo',
	'workbench.search.footer.searchAll': 'Pesquisar em tudo',
	'workbench.search.footer.find': 'Localizar',
	'workbench.search.footer.filter': 'Filtrar',
	'workbench.search.footer.back': 'Voltar',
	'workbench.search.footer.close': 'Fechar',
	'workbench.search.footer.confirm': 'Confirmar',
	'workbench.search.footer.toggle': 'Alternar',
	'workbench.panels.actions.cancel': 'Cancelar',
	'workbench.panels.actions.close': 'Fechar',
	'workbench.panels.actions.equalize': 'Igualar painéis',
	'workbench.panels.actions.maximize': 'Maximizar / Restaurar',
	'workbench.panels.actions.activateChild': 'Mostrar terminal',
	'workbench.panels.actions.showMainTerminal': 'Mostrar o terminal principal',
	'workbench.panels.actions.selectNextChildTerminal': 'Selecionar o terminal filho seguinte',
	'workbench.panels.actions.selectPreviousChildTerminal': 'Selecionar o terminal filho anterior',
	'workbench.panels.actions.toggleChildTerminal': 'Alternar terminal filho',
	'workbench.panels.actions.focus': 'Focar painel',
	'workbench.panels.actions.focusDown': 'Focar o painel abaixo',
	'workbench.panels.actions.focusLeft': 'Focar o painel à esquerda',
	'workbench.panels.actions.focusByPosition': 'Focar painel por posição',
	'workbench.panels.actions.focusNext': 'Focar o painel seguinte',
	'workbench.panels.actions.focusPrevious': 'Focar o painel anterior',
	'workbench.panels.actions.focusLast': 'Voltar ao último painel focado',
	'workbench.panels.actions.focusRight': 'Focar o painel à direita',
	'workbench.panels.actions.focusUp': 'Focar o painel acima',
	'workbench.panels.actions.focusVisible': 'Focar painel visualmente',
	'workbench.panels.actions.move': 'Mover painel',
	'workbench.panels.actions.moveDown': 'Mover painel para baixo',
	'workbench.panels.actions.moveLeft': 'Mover painel para a esquerda',
	'workbench.panels.actions.moveRight': 'Mover painel para a direita',
	'workbench.panels.actions.moveUp': 'Mover painel para cima',
	'workbench.panels.actions.resize': 'Redimensionar painel',
	'workbench.panels.actions.resizeChild': 'Redimensionar terminal filho',
	'workbench.panels.actions.resizeDown': 'Mover o divisor do painel para baixo',
	'workbench.panels.actions.resizeLeft': 'Mover o divisor do painel para a esquerda',
	'workbench.panels.actions.resizeRight': 'Mover o divisor do painel para a direita',
	'workbench.panels.actions.resizeUp': 'Mover o divisor do painel para cima',
	'workbench.panels.actions.more': 'Opções do painel',
	'workbench.panels.actions.split': 'Dividir painel',
	'workbench.panels.actions.splitAbove': 'Dividir para cima',
	'workbench.panels.actions.splitBelow': 'Dividir para baixo',
	'workbench.panels.actions.splitLeft': 'Dividir para a esquerda',
	'workbench.panels.actions.splitRight': 'Dividir para a direita',
	'workbench.panels.actions.swapVisible': 'Trocar painel visualmente',
	'workbench.panels.actions.toggleMaximization': 'Maximizar / Restaurar',
	'workbench.panels.menu.maximize': 'Maximizar',
	'workbench.panels.menu.restore': 'Restaurar',
	'workbench.panels.visualSelection.focusLabel':
		'Escolha um painel para focar. Escreva a respetiva etiqueta ou prima Escape para cancelar.',
	'workbench.panels.visualSelection.focusTarget': 'Focar o painel {label}',
	'workbench.panels.visualSelection.start': 'Selecionar painel visualmente',
	'workbench.panels.visualSelection.swapLabel':
		'Escolha um painel para trocar. Escreva a respetiva etiqueta ou prima Escape para cancelar.',
	'workbench.panels.visualSelection.swapTarget': 'Trocar com o painel {label}',
	'workbench.panels.close.lastPanel':
		'Este é o último painel do separador, por isso o separador também fecha.',
	'workbench.panels.close.tab': 'Separador: {tab}',
	'workbench.panels.close.title': 'Fechar o painel?',
	'workbench.panels.update.notApplied': 'Não foi possível alterar o painel.',
	'workbench.panels.resize.failed': 'Não foi possível redimensionar o painel.',
	'workbench.panels.resize.outcomeUnknown':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'workbench.panels.childTerminals.label': 'Terminais filhos deste painel',
	'workbench.tabs.close.cancelled': 'Não foi possível fechar o separador; foi alterado.',
	'workbench.tabs.close.closing': '{label} · A fechar',
	'workbench.tabs.close.failed': 'Não foi possível fechar {label}.',
	'workbench.close.warning':
		'{impact, select, running {Termina {running, plural, one {# terminal} other {# terminais}}.} ended {Descarta a saída de {ended, plural, one {# terminal já encerrado} other {# terminais já encerrados}}.} mixed {Termina {running, plural, one {# terminal} other {# terminais}} e descarta a saída de {ended, plural, one {# terminal já encerrado} other {# terminais já encerrados}}.} other {Termina os respetivos terminais.}}',
	'workbench.close.stopAsking': 'Não perguntar novamente',
	'workbench.close.stopAsking.effect':
		'Os separadores e os painéis fecham de imediato. Pode alterar isto nas Definições.',
	'workbench.close.stopAsking.notSaved':
		'Não foi possível guardar a definição. A pergunta volta a aparecer ao fechar.',
	'workbench.tabs.close.description':
		'{names}{more, plural, =0 {} =1 { … e mais 1 separador} other { … e mais # separadores}}\n{warning}',
	'workbench.tabs.close.notApplied': 'Não foi possível fechar os separadores.',
	'workbench.tabs.create.notCreated': 'Não foi possível criar o separador.',
	'workbench.tabs.create.profileUnavailable':
		'Não foi possível criar o terminal; verifique o respetivo perfil nas Definições.',
	'workbench.tabs.duplicate.notCreated': 'Não foi possível duplicar os separadores.',
	'workbench.tabs.update.notApplied': 'Não foi possível alterar os separadores.',
	'workbench.tabs.close.setProgress': 'A fechar os separadores…',
	'workbench.tabs.close.setStopped': 'Não foi possível fechar todos os separadores.',
	'workbench.tabs.close.title':
		'{count, plural, =1 {Fechar o separador?} other {Fechar # separadores?}}',
	'workbench.tabs.label': 'Separadores do terminal',
	'workbench.tabs.mobile.all': 'Separadores',
	'workbench.tabs.mobile.allLabel': 'Separadores, {count} abertos',
	'workbench.tabs.mobile.current': '{name}, separador atual; mostrar todos os separadores',
	'workbench.tabs.titles.commandPrompt': 'Linha de Comandos',
	'workbench.tabs.titles.loading': 'A carregar…',
	'workbench.tabs.titles.new': 'Novo separador',
	'workbench.tabs.titles.newConversation': 'Nova conversa',
	'workbench.tabs.titles.position': 'Separador {position}',
	'workbench.tabs.titles.terminal': 'Terminal',
	'workbench.tabs.actions.new': 'Novo separador',
	'workbench.tabs.actions.newCurrentDirectory': 'Novo separador no diretório atual',
	'workbench.tabs.actions.newBelow': 'Novo separador abaixo',
	'workbench.tabs.actions.newFile': 'Novo ficheiro',
	'workbench.tabs.actions.newToRight': 'Novo separador à direita',
	'workbench.tabs.actions.close': 'Fechar',
	'workbench.tabs.actions.closeActive': 'Fechar separador…',
	'workbench.tabs.actions.closeBelow': 'Fechar separadores abaixo…',
	'workbench.tabs.actions.closeToRight': 'Fechar separadores à direita…',
	'workbench.tabs.actions.duplicate': 'Duplicar',
	'workbench.tabs.actions.duplicateActive': 'Duplicar separador',
	'workbench.tabs.actions.select': 'Selecionar separador',
	'workbench.tabs.actions.selectNext': 'Selecionar o separador seguinte',
	'workbench.tabs.actions.selectPrevious': 'Selecionar o separador anterior',
	'workbench.tabs.actions.move': 'Mover separador',
	'workbench.tabs.actions.moveBackward': 'Mover o separador ativo para trás',
	'workbench.tabs.actions.moveForward': 'Mover o separador ativo para a frente',
	'workbench.tabs.actions.rename': 'Mudar o nome do separador',
	'workbench.tabs.actions.moveGroup': 'Mover grupo de separadores',
	'workbench.tabs.actions.setGroupCollapsed': 'Definir o estado reduzido do grupo de separadores',
	'workbench.tabs.actions.pin': 'Afixar',
	'workbench.tabs.actions.moveToGroup': 'Mover separadores para o grupo',
	'workbench.tabs.actions.updateGroup': 'Atualizar grupo de separadores',
	'workbench.tabs.actions.newGroup': 'Novo grupo',
	'workbench.tabs.actions.newInGroup': 'Novo separador no grupo',
	'workbench.tabs.actions.ungroup': 'Desagrupar',
	'workbench.tabs.actions.more': 'Mais opções',
	'workbench.tabs.menu.addToGroup':
		'{count, plural, =1 {Adicionar ao grupo} other {Adicionar os # separadores selecionados ao grupo}}',
	'workbench.tabs.menu.close':
		'{count, plural, =1 {Fechar} other {Fechar os # separadores selecionados…}}',
	'workbench.tabs.menu.closeOthers':
		'{count, plural, one {Fechar o outro separador…} other {Fechar os outros # separadores…}}',
	'workbench.tabs.menu.newGroup': 'Novo grupo…',
	'workbench.tabs.menu.pin':
		'{count, plural, =1 {Afixar} other {Afixar os # separadores selecionados}}',
	'workbench.tabs.menu.removeFromGroup':
		'{count, plural, =1 {Remover do grupo} other {Remover os # separadores selecionados dos grupos}}',
	'workbench.tabs.menu.rename': 'Mudar o nome',
	'workbench.tabs.menu.ungroup':
		'{count, plural, one {Desagrupar, manter # separador} other {Desagrupar, manter # separadores}}',
	'workbench.tabs.menu.unpin':
		'{count, plural, =1 {Desafixar} other {Desafixar os # separadores selecionados}}',
	'workbench.tabs.menus.tab': 'Opções do separador',
	'workbench.tabs.menus.group': 'Opções do grupo',
	'workbench.tabs.menus.new': 'Menu Novo separador',
	'workbench.tabs.profiles.customExecutable': 'Executável personalizado',
	'workbench.tabs.profiles.default': 'Predefinido',
	'workbench.tabs.profiles.systemShell': 'Shell do sistema',
	'workbench.tabs.groups.collection': 'Grupos de separadores',
	'workbench.tabs.groups.unnamed': 'Grupo sem nome',
	'workbench.tabs.groupName.createTitle': 'Novo grupo de separadores',
	'workbench.tabs.groupName.help': 'Deixe em branco para um grupo sem nome.',
	'workbench.tabs.groupName.renameTitle': 'Mudar o nome do grupo de separadores',
	'workbench.tabs.groups.color': 'Cor do grupo',
	'workbench.tabs.groups.colors.grey': 'Cinzento',
	'workbench.tabs.groups.colors.blue': 'Azul',
	'workbench.tabs.groups.colors.red': 'Vermelho',
	'workbench.tabs.groups.colors.yellow': 'Amarelo',
	'workbench.tabs.groups.colors.green': 'Verde',
	'workbench.tabs.groups.colors.pink': 'Rosa',
	'workbench.tabs.groups.colors.purple': 'Roxo',
	'workbench.tabs.groups.colors.cyan': 'Ciano',
	'workbench.tabs.groups.colors.orange': 'Laranja',
	'workbench.tabs.states.previewUnavailable': 'Pré-visualização indisponível',
	'workbench.tabs.announcements.closed': '{title} fechado',
	'workbench.tabs.announcements.closedMany':
		'{count, plural, one {# separador fechado} other {# separadores fechados}}',
	'workbench.tabs.announcements.dragComplete':
		'{label} movido para a posição {position} de {count}',
	'workbench.tabs.announcements.tabMoveCanceled': 'Movimento do separador cancelado',
	'workbench.tabs.announcements.groupMoveCanceled': 'Movimento do grupo cancelado',
	'workbench.tabs.announcements.groupMoved':
		'{direction, select, left {Grupo movido para a esquerda} right {Grupo movido para a direita} up {Grupo movido para cima} other {Grupo movido para baixo}}',
	'workbench.tabs.announcements.movedFirst': 'Separador movido para a primeira posição',
	'workbench.tabs.announcements.movedLast': 'Separador movido para a última posição',
	'workbench.tabs.announcements.movedLeft': 'Separador movido para a esquerda',
	'workbench.tabs.announcements.movedRight': 'Separador movido para a direita',
	'workbench.tabs.announcements.movedUp': 'Separador movido para cima',
	'workbench.tabs.announcements.movedDown': 'Separador movido para baixo',
	'workbench.tabs.accessibility.groupContent':
		'{firstTitle}{remaining, plural, =0 {} one { e mais # separador} other { e mais # separadores}}',
	'workbench.tabs.accessibility.groupTooltip':
		'{hasTitle, select, true {{groupTitle} - {contents}} other {{contents}}}',
	'workbench.tabs.accessibility.groupName':
		'{groupTitle}, {tabCount, plural, one {# separador} other {# separadores}}{tabTitles}{overflow}{state, select, collapsed {, reduzido} other {, expandido}}{activity, select, true {, nova atividade} other {}}',
	'workbench.tabs.accessibility.groupOverflow': ', e mais {count}',
	'workbench.tabs.accessibility.groupTabTitle': ', •  {title}',
	'workbench.tabs.accessibility.tabName':
		'{title}{groupKind, select, named {, no grupo {groupTitle}} unnamed {, num grupo sem nome} other {}}{pinned, select, true {, afixado} other {}}{state, select, discarded {, separador inativo} other {}}',
	'workbench.tabs.accessibility.preview': 'pré-visualização',
	'workbench.tabs.accessibility.unsaved': 'alterações não guardadas',
	'workbench.tabs.announcements.groupMembership':
		'Separador {action, select, added {adicionado ao} other {removido do}} {groupKind, select, named {grupo {groupTitle}} other {grupo sem nome}}, {contents}',
	'workbench.branches.new': 'Novo ramo (árvore de trabalho)…',
	'workbench.branches.open': 'Abrir ramo existente',
	'workbench.branches.onDisk': 'Já no disco',
	'workbench.branches.others': 'Outros ramos',
	'workbench.branches.opened': 'já aberto',
	'workbench.branches.search': 'Pesquisar ramos',
	'workbench.branches.noMatch': 'Nenhum ramo corresponde',
	'workbench.branches.more': 'Há mais ramos: escreva para os encontrar',
	'workbench.branches.reading': 'A ler os ramos…',
	'workbench.branches.none': 'Não há outros ramos',
	'workbench.workspaces.actions.openFolder': 'Abrir pasta…',
	'workbench.workspaces.actions.addRepository': 'Adicionar repositório…',
	'workbench.worktrees.form.title': 'Novo ramo em {place}',
	'workbench.worktrees.form.titleUnplaced': 'Novo ramo',
	'workbench.worktrees.form.addTitle': 'Adicionar um repositório a {name}',
	'workbench.worktrees.form.name': 'Nome',
	'workbench.worktrees.form.nameHelp':
		'Dá nome ao ramo, à respetiva pasta e ao espaço de trabalho.',
	'workbench.worktrees.form.nameTakes': 'Fica {branch}, porque o nome de um ramo não tem espaços.',
	'workbench.worktrees.form.branchExists': 'Este ramo já existe. É aberto tal como está.',
	'workbench.worktrees.form.repositories': 'Repositórios',
	'workbench.worktrees.form.from': 'a partir de {base}',
	'workbench.worktrees.form.hasBranch': 'já tem este ramo',
	'workbench.worktrees.form.included': 'já incluído',
	'workbench.worktrees.form.anotherRepository': 'Outro repositório…',
	'workbench.worktrees.form.repositoryFolder': 'Pasta do repositório',
	'workbench.worktrees.form.noRepository': 'Não há nenhum repositório Git em {path}.',
	'workbench.worktrees.form.open': 'Abrir',
	'workbench.worktrees.form.add': 'Adicionar',
	'workbench.worktrees.form.branchInvalid': 'Utilize um nome de ramo válido.',
	'workbench.worktrees.form.base': 'Base',
	'workbench.worktrees.form.baseDefault': 'Base predefinida ou HEAD',
	'workbench.worktrees.form.baseNamed': '{base} ou HEAD',
	'workbench.worktrees.form.baseInvalid': 'Utilize um ramo, uma etiqueta ou um commit válido.',
	'workbench.worktrees.form.options': 'Base e localização',
	'workbench.worktrees.form.summary': '{base} · {location}',
	'workbench.worktrees.form.path': 'Localização',
	'workbench.worktrees.form.pathDefault': 'Caminho absoluto apenas para esta árvore de trabalho',
	'workbench.worktrees.form.settings': 'Alterar predefinições',
	'workbench.worktrees.form.repositorySettings': 'Definições deste repositório',
	'workbench.worktrees.form.keep': 'Definir como predefinição deste repositório',
	'workbench.worktrees.form.keepTogether': 'Definir como predefinição destes repositórios',
	'workbench.worktrees.form.keepLocation': 'As novas árvores de trabalho ficarão em {location}',
	'workbench.worktrees.defaultsNotSaved':
		'Não foi possível guardar a predefinição deste repositório.',
	'workbench.worktrees.form.locationUnavailable':
		'Este repositório não pode usar a localização das árvores de trabalho. Altere-a nas Definições.',
	'workbench.worktrees.form.pathInvalid':
		'Introduza o caminho absoluto completo da nova pasta (até 4096 bytes).',
	'workbench.worktrees.form.tooLong': 'Utilize no máximo 1024 bytes.',
	'workbench.worktrees.remove': 'Fechar e remover árvore de trabalho…',
	'workbench.worktrees.reading': 'A ler o repositório…',
	'workbench.worktrees.notRepository': 'Não está num repositório Git',
	'workbench.worktrees.listingUnavailable': 'Ramos indisponíveis',
	'workbench.worktrees.failure.branchCheckedOut': '{branch} está aberto em {path}.',
	'workbench.worktrees.createRefusedIn':
		'Não foi possível criar a árvore de trabalho de {repository}. Git: {reason}',
	'workbench.worktrees.failure.folderTaken': 'A pasta {path} não está vazia.',
	'workbench.worktrees.folderKept':
		'Árvores de trabalho removidas. A pasta {path} tem outro conteúdo, por isso foi mantida.',
	'workbench.worktrees.checkingOutFilesOf':
		'{repository}: a fazer checkout dos ficheiros… {share, number, percent}',
	'workbench.worktrees.deletingFilesOf':
		'{repository}: a eliminar ficheiros… {share, number, percent}',
	'workbench.worktrees.removeTitle':
		'{count, plural, one {Remover a árvore de trabalho?} other {Remover # árvores de trabalho?}}',
	'workbench.worktrees.removeTogether':
		'O Orchbee fecha «{workspace}»{terminals, plural, =0 {} one { e o respetivo terminal} other { e os respetivos # terminais}} e, em seguida, elimina {path} com estas árvores de trabalho.',
	'workbench.worktrees.removeBranchKept': 'O ramo {branch} é mantido.',
	'workbench.worktrees.removeDescription':
		'O Orchbee fecha «{workspace}»{terminals, plural, =0 {} one { e o respetivo terminal} other { e os respetivos # terminais}} e, em seguida, elimina o checkout em {path}.{kept, select, true { O ramo {branch} é mantido.} other {}}',
	'workbench.worktrees.removeConfirm': 'Remover',
	'workbench.worktrees.removeAnyway': 'Remover mesmo assim',
	'workbench.worktrees.removeReading': 'A verificar o checkout e o respetivo ramo…',
	'workbench.worktrees.removeUncommitted':
		'{kind, select, changed {{changed, plural, one {Será perdido # ficheiro alterado do checkout.} other {Serão perdidos # ficheiros alterados do checkout.}}} untracked {{untracked, plural, one {Será perdido # ficheiro não controlado do checkout.} other {Serão perdidos # ficheiros não controlados do checkout.}}} both {Serão perdidos {changed, plural, one {# ficheiro alterado} other {# ficheiros alterados}} e {untracked, plural, one {# ficheiro não controlado} other {# ficheiros não controlados}} do checkout.} many {Serão perdidos muitos ficheiros do checkout sem commit.} other {Serão perdidas as alterações do checkout sem commit.}}',
	'workbench.worktrees.removeDeleteBranch': 'Eliminar também o ramo {branch}',
	'workbench.worktrees.removeBranchState':
		'{state, select, merged {Integrado em {target}.} unique {{count, plural, one {# commit não está} other {# commits não estão}} em {target} e {count, plural, one {será perdido} other {serão perdidos}} se o ramo for eliminado.} uniqueUntargeted {{count, plural, one {# commit só existe} other {# commits só existem}} neste ramo e {count, plural, one {será perdido} other {serão perdidos}} se o ramo for eliminado.} held {Não integrado em {target}, mas os respetivos commits também estão noutros ramos ou etiquetas.} heldUntargeted {Os respetivos commits também estão noutros ramos ou etiquetas.} unknown {Não integrado em {target}. Os respetivos commits podem perder-se se o ramo for eliminado.} other {Os respetivos commits podem perder-se se o ramo for eliminado.}}',
	'workbench.worktrees.left': '{name} foi fechado. Os ficheiros continuam no disco.',
	'workbench.worktrees.leftReopen': 'Reabrir',
	'workbench.worktrees.leftDelete': 'Eliminar…',
	'workbench.worktrees.deleteTitle': 'Eliminar os ficheiros de «{workspace}»?',
	'workbench.worktrees.deleteDescription':
		'O Orchbee elimina o checkout em {path}.{kept, select, true { O ramo {branch} é mantido.} other {}}',
	'workbench.worktrees.deleteTogether': 'O Orchbee elimina {path} com estas árvores de trabalho.',
	'workbench.worktrees.deleteConfirm': 'Eliminar',
	'workbench.worktrees.deleteAnyway': 'Eliminar mesmo assim',
	'workbench.worktrees.branchMoved':
		'Árvore de trabalho removida. O ramo {branch} mudou depois da confirmação, por isso foi mantido.',
	'workbench.worktrees.branchFailed':
		'Árvore de trabalho removida, mas o Git não conseguiu eliminar o ramo {branch}.',
	'workbench.worktrees.branchUnknown':
		'Árvore de trabalho removida. Não é certo que o ramo {branch} tenha sido eliminado; verifique-o.',
	'workbench.workspaces.creating': 'A criar o espaço de trabalho…',
	'workbench.workspaces.closing': 'A fechar o espaço de trabalho…',
	'workbench.workspaces.updating': 'A atualizar o espaço de trabalho…',
	'workbench.projects.updating': 'A atualizar o projeto…',
	'workbench.terminals.starting': 'A iniciar o terminal…',
	'workbench.worktrees.creating': 'A criar a árvore de trabalho…',
	'workbench.worktrees.opening': 'A abrir a árvore de trabalho…',
	'workbench.worktrees.removing': 'A remover a árvore de trabalho…',
	'workbench.worktrees.deleting': 'A eliminar a árvore de trabalho…',
	'workbench.worktrees.checkingOutFiles':
		'A fazer checkout dos ficheiros… {share, number, percent}',
	'workbench.worktrees.deletingFiles': 'A eliminar ficheiros… {share, number, percent}',
	'workbench.worktrees.outcomeUnknown':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'workbench.worktrees.createFailed': 'Não foi possível criar a árvore de trabalho.',
	'workbench.worktrees.openFailed': 'Não foi possível abrir a árvore de trabalho.',
	'workbench.worktrees.createRefused': 'Não foi possível criar a árvore de trabalho. Git: {reason}',
	'workbench.worktrees.openRefused': 'Não foi possível abrir a árvore de trabalho. Git: {reason}',
	'workbench.worktrees.failure.checkoutInUse':
		'Outro espaço de trabalho usa este checkout. Feche primeiro esse espaço de trabalho.',
	'workbench.worktrees.failure.checkoutNotFound':
		'O Git já não lista este checkout como árvore de trabalho.',
	'workbench.worktrees.failure.closeIncomplete':
		'Não foi possível fechar todos os terminais. Verifique os separadores afixados e os grupos de separadores.',
	'workbench.worktrees.failure.configurationUnavailable':
		'Não foi possível ler a configuração das árvores de trabalho. Execute orchbee config check.',
	'workbench.worktrees.failure.denied': 'Esta janela não pode alterar árvores de trabalho.',
	'workbench.worktrees.failure.directoryInUse':
		'O diretório do checkout está em uso ou não pode ser eliminado. Feche os programas que o estão a usar.',
	'workbench.worktrees.failure.fileInUse':
		'Não foi possível remover a árvore de trabalho: {program} está a usar {path}. Feche-o e tente novamente.',
	'workbench.worktrees.failure.fileInUseUnnamed':
		'Não foi possível remover a árvore de trabalho: um programa está a usar {path}. Feche-o e tente novamente.',
	'workbench.worktrees.failure.folderUnknown':
		'Não foi possível remover a árvore de trabalho: o Git não reconhece este diretório como árvore de trabalho, pelo que foi mantido. Ainda é possível fechar o espaço de trabalho.',
	'workbench.worktrees.failure.folderInUse':
		'Não foi possível remover a árvore de trabalho: o respetivo diretório está em uso, por exemplo, por um terminal ou editor aberto nele. Feche-o e tente novamente.',
	'workbench.worktrees.failure.dirty':
		'O checkout tem alterações ou ficheiros não controlados. Faça commit, guarde-os no stash ou limpe-os.',
	'workbench.worktrees.failure.git':
		'Não foi possível remover a árvore de trabalho; o Git parou a meio.',
	'workbench.worktrees.failure.gitFailed':
		'O Git não conseguiu remover o checkout. Se algum programa estiver a usar o respetivo diretório, feche-o.',
	'workbench.worktrees.failure.internal':
		'Não foi possível concluir a alteração da árvore de trabalho.',
	'workbench.worktrees.failure.mainCheckout':
		'O checkout principal está protegido e não pode ser removido.',
	'workbench.worktrees.failure.notSubmitted':
		'Não foi possível contactar o Orchbee. Nada foi alterado.',
	'workbench.worktrees.failure.sessionStopping':
		'A sessão está a parar. Tente novamente depois de reiniciar.',
	'workbench.worktrees.failure.sourceChanged':
		'O checkout ou o espaço de trabalho foi alterado. Verifique-o antes de continuar.',
	'workbench.worktrees.failure.unsupported':
		'O Orchbee nesta máquina não suporta árvores de trabalho.',
	'workbench.worktrees.failure.workerUnavailable':
		'O Orchbee está ocupado ou indisponível. Tente novamente daqui a pouco.',
	'workbench.configuredCommands.category': 'Comandos configurados',
	'workbench.configuredCommands.title': '{command}',
	'workbench.configuredCommands.unnamed': 'Comando configurado {number}',
	'workbench.configuredCommands.key.took': 'Fica com {shortcut} de {action}',
	'workbench.configuredCommands.key.yielded': '{shortcut} é o seu atalho de {action}',
	'workbench.configuredCommands.key.tuiOnly': '{shortcut} só funciona na TUI',
	'workbench.configuredCommands.failed': 'Não foi possível executar {command}.',
	'workbench.configuredCommands.unknown':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'workbench.configuredCommands.refused.busy':
		'Não foi possível executar {command}: o Orchbee está ocupado.',
	'workbench.configuredCommands.refused.conflict':
		'Não foi possível executar {command}: a configuração mudou.',
	'workbench.configuredCommands.refused.denied':
		'Não foi possível executar {command}: esta janela não tem permissão para o fazer.',
	'workbench.configuredCommands.refused.invalidIntent':
		'Não foi possível executar {command}: a respetiva configuração é inválida.',
	'workbench.configuredCommands.refused.notFound':
		'Não foi possível executar {command}: o comando foi alterado.',
	'workbench.configuredCommands.refused.sessionMismatch':
		'Não foi possível executar {command}: a sessão mudou.',
	'workbench.configuredCommands.refused.sourceExited':
		'Não foi possível executar {command}: o terminal deste painel terminou. Foque um painel em execução.',
	'workbench.configuredCommands.refused.staleSource':
		'Não foi possível executar {command}: outra coisa mudou primeiro.',
	'workbench.configuredCommands.refused.unavailable':
		'Não foi possível executar {command}: o Orchbee está indisponível.',
	'workbench.heldRestore.directoryUnavailable':
		'Não foi possível iniciar o terminal: a respetiva pasta continua indisponível.',
	'workbench.heldRestore.agentNotResumed': 'Não foi possível retomar a conversa do agente.',
	'workbench.heldRestore.notStarted': 'Não foi possível iniciar o terminal.',
	'workbench.agentResume.promptUnconfirmed':
		'Não foi possível retomar a conversa do {agent}: a shell não estava no prompt, por isso nada foi escrito.',
	'workbench.agentResume.terminalTooOld':
		'Não foi possível retomar a conversa do {agent}: este terminal foi iniciado por um Orchbee mais antigo, por isso nada foi escrito.',
	'workbench.agentStart.notFound':
		'Não foi possível encontrar o {product}. Prima {key} para escolher outro.',
	'workbench.agentStart.notFoundUnbound': 'Não foi possível encontrar o {product}.',
	'workbench.agentStart.exited': 'O {product} terminou · veja o respetivo separador',
	'workbench.agentStart.unsupportedShell':
		'Não foi possível iniciar o {product}: o Orchbee não consegue iniciar agentes nesta shell. Execute-o você mesmo nela ou use como predefinido um perfil de início de PowerShell, zsh, bash ou fish 3.1+.',
	'workbench.agentStart.notAtPrompt':
		'Nada foi escrito: a shell não está num prompt vazio. Termine o comando em execução ou limpe a linha e prima Enter para obter um novo prompt e, em seguida, tente novamente.',
	'workbench.agentStart.terminalTooOld':
		'Nada foi escrito: este terminal foi iniciado por um Orchbee mais antigo. Abra um novo terminal.',
	'workbench.agentStart.notTaken':
		'Não foi possível iniciar o agente. Consulte o respetivo painel.',
	'workbench.agentConfirmation.offer':
		'Permitir que o Orchbee aceite as confirmações de rotina do {agent}?',
	'workbench.agentConfirmation.run': 'Apenas este agente',
	'workbench.agentConfirmation.agentType': 'Sempre para o {agent}',
	'workbench.agentConfirmation.no': 'Não',
	'workbench.agentConfirmation.menu': 'Permitir confirmações',
	'workbench.agentConfirmation.off': 'Desativado',
	'workbench.agentConfirmation.allowedCommand': 'Permitido: {command}',
	'workbench.agentConfirmation.allowedCreate': 'Permitido: criar {path}',
	'workbench.agentConfirmation.allowedEdit': 'Permitido: editar {path}',
	'workbench.agentConfirmation.stopped':
		'Deixou de permitir: a mesma confirmação continua a reaparecer.',
	'workbench.agentConfirmation.notChanged': 'Não foi possível aplicar a alteração.',
	'workbench.panels.actions.newChildTerminal': 'Novo terminal filho',
	'workbench.panels.actions.newChildTerminalMenu': 'Menu de novo terminal filho',
	'workbench.panels.actions.startAgentInTerminal': 'Iniciar agente neste terminal',
	'workbench.panels.childTerminals.close': 'Fechar {name}',
	'workbench.panels.childTerminals.collapse': 'Reduzir',
	'workbench.panels.childTerminals.closeTitle': 'Fechar o terminal filho {name}?',
	'workbench.panels.childTerminals.closeBusy':
		'Outro terminal deste painel ainda está a fechar. Feche {name} novamente quando terminar.',
	'workbench.panels.childTerminals.notCreated': 'Não foi possível criar o terminal filho.',
	'workbench.panels.childTerminals.notClosed': 'Não foi possível fechar o terminal filho.',
	'workbench.panels.childTerminals.overflow': '+{count}',
	'workbench.panels.childTerminals.overflowLabel':
		'{count, plural, one {mais # terminal} other {mais # terminais}}',
	'workbench.floating.label': 'Janela flutuante',
	'workbench.floating.expand': 'Expandir',
	'workbench.floating.restore': 'Restaurar',
	'workbench.floating.pictureInPicture': 'Imagem na imagem',
	'workbench.floating.close': 'Fechar janela flutuante',
	'workbench.floating.close.title': 'Fechar a janela flutuante?',
	'workbench.floating.closeCount': 'Fechar janela flutuante ({count} separadores)',
	'workbench.floating.pipCount': '· {count} separadores',
	'workbench.floating.restorePip': 'Restaurar {name}',
	'workbench.panels.contents.closeTitle': 'Fechar {name}?',
	'workbench.panels.contents.notClosed': 'Não foi possível fechar o conteúdo.',
	'workbench.contents.move.notApplied': 'Não foi possível mover o conteúdo.',
	'workbench.areas.merge.notApplied': 'Não foi possível unir a área.',
	'workbench.areas.stale': 'O esquema acabou de mudar, por isso nada foi movido.',
	'workbench.areas.move.notApplied': 'Não foi possível mover a área.',
	'workbench.areas.resize.notApplied': 'Não foi possível redimensionar as áreas.',
	'workbench.areas.menu': 'Mais ações…',
	'workbench.areas.maximize': 'Maximizar',
	'workbench.areas.restore': 'Restaurar',
	'workbench.areas.maximizeToggle': 'Maximizar ou restaurar área',
	'workbench.areas.close': 'Fechar área',
	'workbench.areas.menu.close': 'Fechar',
	'workbench.areas.close.title': 'Fechar a área?',
	'workbench.areas.relocate': 'Mover área',
	'workbench.areas.mergeAction': 'Unir área',
	'workbench.areas.mergeInto':
		'{side, select, right {Unir à área à direita} below {Unir à área abaixo} left {Unir à área à esquerda} above {Unir à área acima} other {Unir ao esquema}}',
	'workbench.areas.splitResize': 'Redimensionar áreas',
	'workbench.contents.move.menu': 'Mover para',
	'workbench.contents.move.action': 'Mover conteúdo para…',
	'workbench.contents.move.side':
		'{side, select, right {Direita} below {Abaixo} left {Esquerda} other {Acima}}',
	'workbench.contents.move.newTab': 'Novo separador',
	'workbench.contents.move.float': 'Janela flutuante',
	'workbench.contents.move.intoTab': 'Para o separador',
	'workbench.contents.move.workspace': 'Outro espaço de trabalho',
	'workbench.contents.move.layout': 'Esquema',
	'workbench.contents.close.unsavedElsewhere':
		'Não foi possível fechar: um ficheiro tem alterações não guardadas noutra janela. Guarde-as ou descarte-as lá primeiro.',
	'workbench.contents.leave.unanswered':
		'Uma página Web não está a responder, por isso não foi possível sair dela. Nada foi alterado.',
	'workbench.areas.pinnedRefused':
		'Um novo separador não pode ficar entre separadores afixados, por isso nada foi movido.',
	'workbench.panels.actions.moveToNewTab': 'Mover painel para um novo separador',
	'workbench.panels.actions.moveToTab': 'Mover painel para um separador',
	'workbench.floating.moveInto': 'Mover para a janela flutuante',
	'workbench.floating.moveOut': 'Tirar da janela flutuante',
	'workbench.floating.dock.back': 'Ancorar de volta no lugar',
	'workbench.floating.dock.right': 'Ancorar à direita',
	'workbench.floating.dock.tabStrip': 'Ancorar na barra de separadores',
	'workbench.floating.dock.layout': 'Ancorar janela flutuante',
	'workbench.floating.newTerminal': 'Novo terminal na janela flutuante',
	'workbench.workspaces.agents.actions.foldSubAgents':
		'Ocultar {count, plural, one {# subagente} other {# subagentes}} de {agent}',
	'workbench.workspaces.agents.actions.unfoldSubAgents':
		'Mostrar {count, plural, one {# subagente} other {# subagentes}} de {agent}',
	'workbench.workspaces.agents.subAgentSummary':
		'{count, plural, one {# subagente} other {# subagentes}}: {states}',
	'workbench.workspaces.agents.terminalNavigationLabel': '{terminal}, {location}',
	'workbench.sidebar.card.agent': 'Agente',
	'workbench.sidebar.card.agents': 'Agentes',
	'workbench.sidebar.card.autoAllow': 'Permissão automática',
	'workbench.sidebar.card.branch': 'Ramo',
	'workbench.sidebar.card.repositories': 'Repositórios',
	'workbench.sidebar.card.folder': 'Pasta',
	'workbench.sidebar.card.machine': 'Máquina',
	'workbench.sidebar.card.services': 'Serviços',
	'workbench.sidebar.card.subAgents': 'Subagentes',
	'workbench.sidebar.card.workspaces': 'Espaços de trabalho',
	'workbench.limits.all': '{count, plural, one {Limites de # conta} other {Limites de # contas}}',
	'workbench.limits.asking': 'A perguntar ao {agent}…',
	'workbench.limits.asOf': 'dados de {when}',
	'workbench.limits.failed': 'O {agent} não respondeu. Tente novamente mais tarde.',
	'workbench.limits.hide': 'Ocultar na barra estreita',
	'workbench.limits.seeAll': 'Todas as {count, number} contas',
	'workbench.limits.noPlan': 'Esta conta não tem um plano com limites.',
	'workbench.limits.openUsage': 'Utilização',
	'workbench.limits.outdated':
		'Este {agent} é demasiado antigo para indicar os limites. Atualize-o primeiro.',
	'workbench.limits.pace': 'A este ritmo, esgota-se {when}',
	'workbench.limits.pastTime': 'Além da linha, pode esgotar cedo',
	'workbench.limits.refresh': 'Atualizar (o {agent} pergunta uma vez, sem gastar tokens)',
	'workbench.limits.resets': 'reposição {when}',
	'workbench.limits.ringHalf':
		'{half, select, left {Metade esquerda do anel} other {Metade direita do anel}}',
	'workbench.limits.scarce': 'Quase esgotado',
	'workbench.limits.share': '{share} usado',
	'workbench.limits.shareAhead': '{share} usado, pode esgotar cedo',
	'workbench.limits.shareEstimated':
		'Cerca de {share} usado, estimado pela última vez que se esgotou',
	'workbench.limits.shareScarce': '{share} usado, quase esgotado',
	'workbench.limits.show': 'Mostrar na barra estreita',
	'workbench.limits.signedOut': 'O {agent} não tem agora a sessão iniciada nesta conta.',
	'workbench.limits.time': 'Tempo decorrido',
	'workbench.limits.timeGone': '{share} do tempo decorrido',
	'workbench.limits.tooSoon': 'Atualizado há instantes. Pode voltar a atualizar às {time}.',
	'workbench.limits.untold': 'Ainda desconhecidos. Atualize para os ver.',
	'workbench.limits.untoldAll': 'Limites ainda desconhecidos',
	'workbench.limits.untoldHint': 'Atualize para os ver. Não gasta tokens.',
	'workbench.limits.justUpdated': 'atualizado agora mesmo',
	'workbench.limits.updated': 'atualizado {when}',
	'workbench.limits.used': '{window}: {share} usado',
	'workbench.sidebar.rowEnd.agent': 'Tipo de agente',
	'workbench.sidebar.rowEnd.agentMachine': 'Máquina do agente',
	'workbench.sidebar.rowEnd.hideAgent': 'Ocultar o tipo de agente na lista',
	'workbench.sidebar.rowEnd.hideMachine': 'Ocultar a máquina na lista',
	'workbench.sidebar.rowEnd.hideTime': 'Ocultar o tempo na lista',
	'workbench.sidebar.rowEnd.label': 'Mostrar no fim da linha',
	'workbench.sidebar.rowEnd.showAgent': 'Mostrar o tipo de agente na lista',
	'workbench.sidebar.rowEnd.showMachine': 'Mostrar a máquina na lista',
	'workbench.sidebar.rowEnd.showTime': 'Mostrar o tempo na lista',
	'workbench.sidebar.rowEnd.time': 'Tempo',
	'workbench.sidebar.rowEnd.workspaceMachine': 'Máquina do espaço de trabalho',
	'workbench.panels.agentView.label': 'Mostrar conversa ou terminal',
	'workbench.panels.agentView.conversation': 'Conversa',
	'workbench.panels.agentView.terminal': 'Terminal',
	'workbench.panels.actions.agentView': 'Alternar entre conversa e terminal',
	'workbench.panels.conversation.locating': 'A procurar a conversa…',
	'workbench.panels.conversation.opening': 'A abrir a conversa…',
	'workbench.panels.conversation.notStarted': 'Ainda não há conversa.',
	'workbench.panels.conversation.notFound':
		'Não foi possível encontrar onde o {agent} guarda esta conversa.',
	'workbench.panels.conversation.sharedDirectory':
		'Há outro {agent} em execução na mesma pasta, por isso o Orchbee não consegue saber qual das conversas é esta.',
	'workbench.panels.conversation.unsupportedAgent':
		'O Orchbee não consegue mostrar conversas do {agent}.',
	'workbench.panels.conversation.noAgent': 'Neste momento, não há nenhum agente em execução aqui.',
	'workbench.panels.conversation.unavailable':
		'Não foi possível ler esta conversa a partir da sessão.',
	'workbench.panels.conversation.unreadable': 'Não foi possível ler o registo desta conversa.',
	'workbench.panels.conversation.showFailed': 'Não foi possível mostrar esta conversa.',
	'workbench.panels.conversation.loadFailed': 'Não foi possível carregar a vista de conversa.',
	'workbench.panels.conversation.retry': 'Tentar novamente',
	'workbench.panels.conversation.notSendable':
		'Ainda não é possível enviar mensagens ao {agent} a partir daqui',
	'workbench.panels.conversation.waiting': 'O {agent} está à sua espera',
	'workbench.panels.conversation.start.busy':
		'O Orchbee está ocupado. Envie novamente daqui a pouco',
	'workbench.panels.conversation.start.exited':
		'O {agent} parou antes de receber a mensagem. Veja o que mostrou e envie novamente',
	'workbench.panels.conversation.start.exitedBlank':
		'O {agent} parou antes de receber a mensagem. Envie novamente para o voltar a iniciar',
	'workbench.panels.conversation.start.failed':
		'O Orchbee não conseguiu iniciar o {agent} nesta pasta. Verifique se a pasta ainda existe e envie novamente',
	'workbench.panels.conversation.start.gone': 'Esta conversa foi iniciada ou fechada noutro local',
	'workbench.panels.conversation.start.late':
		'O {agent} já tem a mensagem, mas o Orchbee ainda não encontrou o registo desta conversa',
	'workbench.panels.conversation.start.neverRan':
		'O {agent} não arrancou. Veja o que o terminal mostrou. Se ainda não estiver instalado, instale-o e envie novamente, ou escolha outro agente',
	'workbench.panels.conversation.start.neverRanBlank':
		'O {agent} não arrancou. Se ainda não estiver instalado, instale-o e envie novamente, ou escolha outro agente',
	'workbench.panels.conversation.start.notSent':
		'O Orchbee perdeu a ligação. Envie novamente quando for restabelecida',
	'workbench.panels.conversation.start.promptUnconfirmed':
		'O {agent} demorou demasiado tempo a iniciar. Envie novamente',
	'workbench.panels.conversation.start.terminalTooOld':
		'Ainda há um Orchbee mais antigo em execução em segundo plano, por isso não foi possível iniciar o {agent}. Reinicie o Orchbee e envie novamente',
	'workbench.panels.conversation.start.unavailable':
		'O Orchbee não consegue iniciar o {agent} neste momento. Envie novamente daqui a pouco',
	'workbench.panels.conversation.start.unknown':
		'O Orchbee perdeu a ligação ao iniciar o {agent}. Se o {agent} não iniciar, envie novamente',
	'workbench.panels.conversation.start.unsupportedShell':
		'Não é possível iniciar o {agent} com o perfil de arranque predefinido. Em {place}, escolha «{button}» num perfil de PowerShell, zsh, bash ou fish 3.1+ e envie novamente',
	'workbench.panels.conversation.toTerminal': 'Mudar para o terminal',
} as const satisfies Readonly<Partial<Record<WorkbenchMessageId, string>>>;
