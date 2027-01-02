import type { WorkbenchMessageId } from '../en-US';

export const ptBRWorkbenchMessages = {
	'workbench.launch.machineDisconnected':
		"A máquina deste espaço de trabalho está desconectada. Para conectá-la, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'workbench.launch.requestTooLarge':
		'Não foi possível iniciar o terminal; encurte os argumentos ou as variáveis de ambiente do programa em Configurações.',
	'workbench.launch.terminalLimitReached':
		'Esta sessão atingiu o limite de 1.024 terminais. Feche alguns terminais para abrir novos.',
	'workbench.machines.change': 'Trocar de máquina',
	'workbench.machines.changeDisconnected':
		"Essa máquina está desconectada. Para conectá-la, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'workbench.machines.changeDisconnectedNoFolder':
		"Essa máquina está desconectada e este espaço de trabalho ainda não tem uma pasta nela. Para conectá-la, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'workbench.machines.changeDisconnectedNoFolderNamed':
		"{machine} está desconectada e este espaço de trabalho ainda não tem uma pasta nela. Para conectá-la, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'workbench.machines.disconnectedNamed':
		"{machine} está desconectada. Para conectá-la, selecione Conectar na página dela em Configurações › Máquinas ou execute 'orchbee machine connect'.",
	'workbench.machines.changeFailed': 'Não foi possível trocar de máquina.',
	'workbench.machines.moveAlong':
		'Mover também {terminals, plural, =0 {} one {# terminal ocioso} other {# terminais ociosos}}{both, select, true { e } other {}}{pages, plural, =0 {} one {# página web} other {# páginas web}}',
	'workbench.machines.moveAlongUntold':
		'Mover também os terminais ociosos{pages, plural, =0 {} one { e # página web} other { e # páginas web}}',
	'workbench.machines.moveConfirm': 'Mover',
	'workbench.machines.moveLeft':
		'{failed, plural, =0 {} other {Não foi possível mover {failedNames}{reason, select, disconnected {; sem conexão com {machine}} limit {; esta sessão atingiu o limite de terminais} other {}}.}}{running, plural, =0 {} one {{failed, plural, =0 {} other { }}{runningNames} está executando algo agora, então fica onde está.} other {{failed, plural, =0 {} other { }}{runningNames} estão executando algo agora, então ficam onde estão.}}',
	'workbench.machines.moveName': '“{name}”{count, plural, =1 {} other { (#)}}',
	'workbench.machines.moveNamesMore': '{count, plural, one {mais #} other {mais #}}',
	'workbench.machines.moveNewTerminals': 'Novos terminais serão abertos lá.',
	'workbench.machines.movePages':
		'{count, plural, one {{names} carrega de novo lá.} other {{names} carregam de novo lá.}}',
	'workbench.machines.moveReading': 'Verificando quais terminais estão ociosos…',
	'workbench.machines.moveRunning':
		'{count, plural, one {{names} está executando algo e fica onde está.} other {{names} estão executando algo e ficam onde estão.}}',
	'workbench.machines.moveTerminals':
		'{count, plural, one {{names} reinicia lá, sem a saída até agora.} other {{names} reiniciam lá, sem a saída até agora.}}',
	'workbench.machines.moveTitle': 'Mover “{workspace}” para {machine}?',
	'workbench.machines.moveTitleHere': 'Mover “{workspace}” para este computador?',
	'workbench.machines.moveUnknown':
		'{count, plural, one {Não foi possível saber se {names} está ocioso, então fica onde está.} other {Não foi possível saber se {names} estão ociosos, então ficam onde estão.}}',
	'workbench.machines.moveUntold':
		'Os terminais que executam algo ficam onde estão; os outros reiniciam lá, sem a saída até agora.',
	'workbench.machines.restart': 'Reiniciar',
	'workbench.machines.restartStops': '{program} será interrompido. Os arquivos não são movidos.',
	'workbench.machines.restartStopsProgram':
		'O programa em execução nele será interrompido. Os arquivos não são movidos.',
	'workbench.machines.restartTitle': 'Reiniciar este terminal em {machine}?',
	'workbench.machines.restartTitleHere': 'Reiniciar este terminal neste computador?',
	'workbench.machines.terminals': '{count, plural, one {# terminal} other {# terminais}}',
	'workbench.workspaces.moveToProject': 'Mover para projeto',
	'workbench.workspaces.createProject': 'Novo projeto e mover',
	'workbench.workspaces.ungroup': 'Remover do projeto',
	'workbench.workspaces.menu.close': 'Fechar',
	'workbench.workspaces.menu.newProject': 'Novo projeto…',
	'workbench.workspaces.menu.rename': 'Renomear',
	'workbench.workspaces.rename.title': 'Renomear espaço de trabalho',
	'workbench.projects.menu.dissolve': 'Desagrupar',
	'workbench.projects.menu.new': 'Novo projeto',
	'workbench.projects.menu.rename': 'Renomear',
	'workbench.projects.rename.title': 'Renomear projeto',
	'workbench.names.required': 'Digite um nome.',
	'workbench.names.tooLong': 'Use no máximo 512 caracteres.',
	'workbench.names.renameSubmit': 'Renomear',
	'workbench.panels.rename.title': 'Renomear painel',
	'workbench.panels.rename.menu': 'Renomear',
	'workbench.panels.rename.help': 'Deixe em branco para usar o nome original.',
	'workbench.projects.closeAll': 'Fechar todos os espaços de trabalho',
	'workbench.projects.close.closing': 'Fechando os espaços de trabalho do projeto · {label}',
	'workbench.projects.closeAll.description':
		'Encerra todos os terminais nos espaços de trabalho de “{name}”. O projeto, os branches e os checkouts são mantidos.',
	'workbench.projects.closeAll.title':
		'{count, plural, =0 {Fechar espaços de trabalho?} =1 {Fechar espaço de trabalho?} other {Fechar # espaços de trabalho?}}',
	'workbench.sidebar.items.newWorkspace': 'Novo espaço de trabalho',
	'workbench.projects.newFolder.title': 'Nova pasta',
	'workbench.projects.newFolder.description':
		'Crie uma pasta dentro da pasta pai selecionada e abra-a como um projeto.',
	'workbench.projects.newFolder.parent': 'Pasta pai',
	'workbench.projects.newFolder.name': 'Nome da pasta',
	'workbench.projects.newFolder.nameHint':
		'Digite um único nome novo, sem caminho e sem pontos ou espaços no final.',
	'workbench.projects.newFolder.creating': 'Criando pasta…',
	'workbench.projects.newFolder.opening': 'Abrindo projeto…',
	'workbench.projects.newFolder.retained':
		'A pasta foi criada e mantida. A abertura do projeto não foi confirmada. Se o projeto não aparecer na barra lateral, use Selecionar pasta para abrir a pasta existente.',
	'workbench.projects.newFolder.unknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'workbench.projects.folderAcquisition.failure.alreadyExists':
		'Já existe um item com este nome. Digite outro nome.',
	'workbench.projects.folderAcquisition.failure.invalidName':
		'Use um nome de pasta único e válido, com no máximo 255 bytes, sem separadores de caminho nem nomes de dispositivo reservados.',
	'workbench.projects.folderAcquisition.failure.staleParent':
		'A pasta pai selecionada não está mais disponível. Feche esta caixa de diálogo e escolha Nova pasta novamente.',
	'workbench.actions.categories.navigation': 'Navegação',
	'workbench.actions.categories.panels': 'Painéis',
	'workbench.actions.categories.projects': 'Projetos',
	'workbench.actions.categories.search': 'Pesquisar',
	'workbench.actions.categories.terminal': 'Terminal',
	'workbench.actions.categories.tabs': 'Abas',
	'workbench.actions.categories.view': 'Exibir',
	'workbench.focus.actions.activeTerminal': 'Focar no terminal ativo',
	'workbench.focus.actions.nextRegion': 'Focar na próxima região',
	'workbench.focus.actions.previousRegion': 'Focar na região anterior',
	'workbench.focus.actions.sidebar': 'Focar na barra lateral',
	'workbench.focus.actions.tabStrip': 'Focar na barra de abas',
	'workbench.terminal.actions.closeActive': 'Fechar terminal ativo',
	'workbench.terminal.actions.fontSize.decrease': 'Diminuir tamanho da fonte do terminal',
	'workbench.terminal.actions.fontSize.increase': 'Aumentar tamanho da fonte do terminal',
	'workbench.terminal.actions.fontSize.reset': 'Redefinir tamanho da fonte do terminal',
	'workbench.rail.label': 'Projetos',
	'workbench.rail.allWorkspaces': 'Todos os espaços de trabalho',
	'workbench.rail.recents': 'Espaços de trabalho fora de projetos',
	'workbench.rail.scopeState': '{scope}, {state}',
	'workbench.rail.more': 'Configurações e mais',
	'workbench.rail.more.inBrowser': '{name}, abre no navegador do sistema',
	'workbench.rail.more.shortcuts': 'Atalhos de teclado',
	'workbench.rail.more.whatsNew': 'Novidades',
	'workbench.rail.more.x': 'X (Twitter)',
	'workbench.sidebar.productName': 'Orchbee',
	'workbench.sidebar.label': 'Navegação do Workbench',
	'workbench.sidebar.actions.hide': 'Ocultar barra lateral',
	'workbench.sidebar.actions.show': 'Mostrar barra lateral',
	'workbench.sidebar.actions.toggle': 'Alternar barra lateral',
	'workbench.sidebar.items.newTerminal': 'Novo terminal',
	'workbench.sidebar.items.search': 'Pesquisar',
	'workbench.sidebar.items.settings': 'Configurações',
	'workbench.settings.actions.openSetting': 'Abrir configuração',
	'workbench.settings.actions.openFile': 'Abrir arquivo de configurações',
	'workbench.sidebar.items.shortcuts': 'Atalhos',
	'workbench.sidebar.items.update': 'Atualizar',
	'workbench.sidebar.items.updateTooltip':
		'Mudar para o Orchbee {version}. Os terminais continuam em execução.',
	'workbench.repository.star': 'Dar uma estrela no GitHub',
	'workbench.repository.starButton': 'Dar uma estrela',
	'workbench.repository.starHint':
		'Está gostando do Orchbee? Uma estrela no GitHub ajuda outras pessoas a encontrá-lo.',
	'workbench.update.downloading': 'Baixando o Orchbee {version}…',
	'workbench.update.downloadingProgress':
		'Baixando o Orchbee {version}… {progress, number, percent}',
	'workbench.update.keepsRunning': 'Terminais e agentes continuam em execução.',
	'workbench.update.name': 'Atualizar para o Orchbee {version}',
	'workbench.update.newVersionAt': '{place}, nova versão disponível',
	'workbench.update.notice.session': 'A sessão precisa de atualização',
	'workbench.update.notice.title': 'Nova versão disponível',
	'workbench.update.stopped.backgroundPrograms':
		'Aguardando o fim de um comando configurado ou de uma tarefa de plug-in.',
	'workbench.update.stopped.busy': 'Aguardando o fim de outra atualização da sessão.',
	'workbench.update.stopped.checkFailed': 'Não foi possível verificar se há atualizações.',
	'workbench.update.stopped.clients': 'Aguardando um Orchbee mais antigo ser encerrado.',
	'workbench.update.stopped.downloadFailed': 'Falha no download.',
	'workbench.update.stopped.hostRequired':
		'Aguardando você: esta atualização reinicia todos os terminais.',
	'workbench.update.stopped.installFailed': 'Não foi possível instalar a atualização.',
	'workbench.update.stopped.launchFailed': 'Não foi possível abrir a nova versão.',
	'workbench.update.stopped.other': 'A atualização da sessão não terminou.',
	'workbench.update.switching': 'Mudando para o Orchbee {version}…',
	'workbench.update.unavailable': 'Não há nada para atualizar no momento.',
	'workbench.update.installing': 'Instalando a atualização…',
	'workbench.update.installFailed':
		'Não foi possível instalar a atualização. Tente novamente ou execute orchbee update.',
	'workbench.update.failed':
		'Não foi possível abrir a nova versão. Pressione Atualizar para tentar novamente.',
	'workbench.update.failedSessionStopped':
		'Não foi possível abrir a nova versão depois que a sessão parou. Pressione Reconectar para iniciá-la novamente.',
	'workbench.update.hostReplacementWithdrawn':
		'A sessão foi atualizada nesse meio-tempo. Nenhum terminal será reiniciado.',
	'workbench.update.waiting.backgroundPrograms':
		'A sessão executa um Orchbee mais antigo enquanto um comando configurado ou uma tarefa de plug-in é executado nela. Pressione Atualizar quando terminar.',
	'workbench.update.waiting.backgroundProgramsByItself':
		'A sessão executa um Orchbee mais antigo enquanto um comando configurado ou uma tarefa de plug-in é executado nela. Quando terminar, a sessão será atualizada automaticamente.',
	'workbench.update.waiting.busy':
		'A sessão executa um Orchbee mais antigo enquanto outra atualização dela ainda está em andamento. Pressione Atualizar quando terminar.',
	'workbench.update.waiting.busyByItself':
		'A sessão executa um Orchbee mais antigo enquanto outra atualização dela ainda está em andamento. Quando terminar, a sessão será atualizada automaticamente.',
	'workbench.update.waiting.clients':
		'A sessão executa um Orchbee mais antigo porque um Orchbee mais antigo está conectado a ela. Feche esse Orchbee e pressione Atualizar.',
	'workbench.update.waiting.clientsByItself':
		'A sessão executa um Orchbee mais antigo porque um Orchbee mais antigo está conectado a ela. Quando você fechar esse Orchbee, a sessão será atualizada automaticamente.',
	'workbench.update.waiting.hostRequired':
		'Atualizar a sessão reinicia todos os terminais, então ela espera por você: pressione Atualizar quando estiver pronto.',
	'workbench.update.waiting.other':
		'A sessão ainda executa um Orchbee mais antigo porque a atualização dela não terminou. Pressione Atualizar para tentar novamente.',
	'workbench.update.machines':
		'Atualizando o Orchbee em {count, plural, one {# máquina} other {# máquinas}}…',
	'workbench.update.session.updating':
		'Atualizando a sessão para o Orchbee {version}. Os terminais continuam em execução.',
	'workbench.update.session.backgroundPrograms':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto um comando configurado ou uma tarefa de plug-in é executado nela. Pressione Atualizar quando terminar.',
	'workbench.update.session.backgroundProgramsByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto um comando configurado ou uma tarefa de plug-in é executado nela. Quando terminar, a sessão será atualizada automaticamente.',
	'workbench.update.session.busy':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto outra atualização dela ainda está em andamento. Pressione Atualizar quando terminar.',
	'workbench.update.session.busyByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} enquanto outra atualização dela ainda está em andamento. Quando terminar, a sessão será atualizada automaticamente.',
	'workbench.update.session.clients':
		'A sessão ainda executa o Orchbee {sessionVersion} porque um Orchbee mais antigo está conectado a ela. Feche esse Orchbee e pressione Atualizar.',
	'workbench.update.session.clientsByItself':
		'A sessão ainda executa o Orchbee {sessionVersion} porque um Orchbee mais antigo está conectado a ela. Quando você fechar esse Orchbee, a sessão será atualizada automaticamente.',
	'workbench.update.session.hostRequired':
		'A sessão ainda executa o Orchbee {sessionVersion}. Atualizá-la reinicia todos os terminais, então ela espera por você: pressione Atualizar quando estiver pronto.',
	'workbench.update.session.other':
		'A sessão ainda executa o Orchbee {sessionVersion} porque a atualização dela não terminou. Pressione Atualizar para tentar novamente.',
	'workbench.update.terminalsLeft.notice':
		'{count, plural, offset:1 =1 {Não foi possível mover “{title}” ({workspace}) para a nova versão. Ele continua em execução na versão antiga.} one {Não foi possível mover “{title}” ({workspace}) e mais # terminal para a nova versão. Eles continuam em execução na versão antiga.} other {Não foi possível mover “{title}” ({workspace}) e mais # terminais para a nova versão. Eles continuam em execução na versão antiga.}}',
	'workbench.update.terminalsLeft.action':
		'{count, plural, =1 {Mostrar terminal} other {Mostrar terminais}}',
	'workbench.update.terminalsLeft.title': 'Terminais na versão antiga',
	'workbench.update.terminalsLeft.description':
		'Eles continuam em execução como estão. Reiniciar um deles encerra o programa que roda nele. Um novo terminal é iniciado no lugar dele, na mesma pasta, na nova versão. Com Restaurar terminais após reiniciar ativado, ele mostra a saída anterior. Um agente compatível continua a conversa dele.',
	'workbench.update.terminalsLeft.goTo': 'Ir para',
	'workbench.update.terminalsLeft.restart': 'Reiniciar',
	'workbench.update.terminalsLeft.restarting': 'Reiniciando…',
	'workbench.update.terminalsLeft.restartFailed':
		'Não foi possível reiniciar. Ele continua em execução na versão antiga.',
	'workbench.update.terminalsLeft.restartAll': 'Reiniciar todos',
	'workbench.update.terminalsLeft.close': 'Fechar',
	'workbench.update.hostReplacement.title': 'Reiniciar os terminais para atualizar?',
	'workbench.update.hostReplacement.description':
		'Esta atualização não consegue manter os terminais em execução. Cada terminal é reiniciado na própria pasta, e os programas em execução neles são encerrados.',
	'workbench.update.hostReplacement.confirm': 'Reiniciar',
	'workbench.actions.unavailable': 'Isto não está disponível no momento.',
	'workbench.tabs.rename.notApplied': 'Não foi possível renomear a aba.',
	'workbench.tabs.move.notApplied': 'Não foi possível mover a aba.',
	'workbench.tabs.move.menu': 'Mover para',
	'workbench.tabs.move.action': 'Mover aba para…',
	'workbench.tabs.switch.notApplied': 'Não foi possível trocar de aba.',
	'workbench.panels.move.notApplied': 'Não foi possível mover o painel.',
	'workbench.panels.split.notApplied': 'Não foi possível dividir o painel.',
	'workbench.panels.split.limit':
		'Não foi possível dividir aqui: já há divisões demais. Escolha outro lugar ou uma nova aba.',
	'workbench.terminal.paths.notInserted': 'Não foi possível inserir os caminhos no terminal.',
	'workbench.projects.rename.notApplied': 'Não foi possível renomear o projeto.',
	'workbench.workspaces.rename.notApplied': 'Não foi possível renomear o espaço de trabalho.',
	'workbench.workspaces.create.notApplied': 'Não foi possível criar o espaço de trabalho.',
	'workbench.tab.close.notApplied': 'Não foi possível fechar a aba.',
	'workbench.panel.close.notApplied': 'Não foi possível fechar o painel.',
	'workbench.sidebar.environment.development': 'Dev',
	'workbench.sidebar.environment.test': 'Teste',
	'workbench.sidebar.environment.developmentCheckout':
		'Build de desenvolvimento do checkout {checkout}',
	'workbench.sidebar.environment.testCheckout': 'Build de teste do checkout {checkout}',
	'workbench.sidebar.sections.project': 'Espaços de trabalho',
	'workbench.sidebar.sections.recents': 'Espaços de trabalho',
	'workbench.recents.actions.collapse': 'Recolher espaços de trabalho',
	'workbench.recents.actions.expand': 'Expandir espaços de trabalho',
	'workbench.recents.actions.toggleExpansion': 'Alternar expansão dos espaços de trabalho',
	'workbench.sidebar.drop.endOfProjects': 'Fim dos projetos',
	'workbench.projects.actions.collapse': 'Recolher projeto',
	'workbench.projects.actions.create': 'Criar projeto',
	'workbench.projects.actions.createWorkspaceAtDirectory':
		'Escolher diretório para o novo espaço de trabalho…',
	'workbench.projects.actions.createWorkspace': 'Novo espaço de trabalho',
	'workbench.projects.actions.expand': 'Expandir projeto',
	'workbench.projects.actions.manage': 'Gerenciar projeto…',
	'workbench.projects.actions.new': 'Novo projeto…',
	'workbench.projects.actions.newFolder': 'Nova pasta…',
	'workbench.projects.actions.options': 'Opções do projeto',
	'workbench.projects.actions.remove': 'Desagrupar',
	'workbench.projects.actions.reorder': 'Reordenar projeto',
	'workbench.projects.actions.selectFolder': 'Selecionar pasta…',
	'workbench.sidebar.actions.chooseScope': 'Escolher o projeto listado na barra lateral',
	'workbench.projects.actions.toggleExpansion': 'Alternar expansão do projeto',
	'workbench.projects.create.description':
		'Esta pasta passa a ser o local inicial do projeto e do espaço de trabalho principal dele.',
	'workbench.projects.create.path': 'Caminho da pasta',
	'workbench.projects.create.pathDescription':
		'Digite um caminho absoluto. O navegador não consegue verificar se ele existe.',
	'workbench.projects.create.pathOnMachine':
		'Uma pasta em {machine}.{home, select, known { ~ é a pasta pessoal dela.} other {}}',
	'workbench.projects.create.pathPlaceholder': '/caminho/para/projeto',
	'workbench.projects.create.title': 'Selecionar pasta do projeto',
	'workbench.projects.folderAcquisition.failure.busy': 'Já há outra seleção de pasta em andamento.',
	'workbench.projects.folderAcquisition.failure.controlUnavailable':
		'A seleção de pasta da área de trabalho não está mais disponível. Tente novamente depois que a janela se reconectar.',
	'workbench.projects.folderAcquisition.failure.dialogFailed':
		'Não foi possível abrir o seletor de pastas do sistema.',
	'workbench.projects.folderAcquisition.failure.dismiss': 'OK',
	'workbench.projects.folderAcquisition.failure.notFound':
		'A pasta selecionada não está mais disponível.',
	'workbench.projects.folderAcquisition.failure.permissionDenied':
		'O Orchbee não consegue ler nem acessar a pasta selecionada.',
	'workbench.projects.folderAcquisition.failure.title': 'Não foi possível adicionar a pasta',
	'workbench.projects.folderAcquisition.failure.validationFailed':
		'Não foi possível verificar a pasta selecionada.',
	'workbench.projects.groups.folders': 'Novo espaço de trabalho na pasta',
	'workbench.resource.actions.cancel': 'Cancelar',
	'workbench.resource.actions.close': 'Fechar',
	'workbench.resource.actions.create': 'Criar',
	'workbench.workspaces.actions.delete': 'Fechar espaço de trabalho',
	'workbench.workspaces.actions.activate': 'Ativar espaço de trabalho',
	'workbench.workspaces.actions.manage': 'Gerenciar espaço de trabalho…',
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
	'workbench.workspaces.agents.navigationUnavailable': 'Este agente não está mais disponível',
	'workbench.workspaces.close.changed':
		'Não foi possível fechar o espaço de trabalho; ele foi alterado.',
	'workbench.workspaces.close.closing': 'Fechando espaço de trabalho · {label}',
	'workbench.workspaces.confirmDelete.description':
		'Encerra todos os terminais em “{name}”. Os branches e os checkouts são mantidos.',
	'workbench.workspaces.confirmDelete.title': 'Fechar espaço de trabalho?',
	'workbench.workspaces.empty.directory': 'Diretório: {path}',
	'workbench.workspaces.empty.noDirectory': 'Nenhum diretório configurado.',
	'workbench.workspaces.empty.startAgent': 'Iniciar agente',
	'workbench.workspaces.git.added':
		'{count, plural, one {# linha adicionada} other {# linhas adicionadas}}',
	'workbench.workspaces.git.removed':
		'{count, plural, one {# linha removida} other {# linhas removidas}}',
	'workbench.workspaces.machineBlocked': 'Bloqueada',
	'workbench.workspaces.machineDisconnected': 'Desconectada',
	'workbench.workspaces.names.default': 'Espaço de trabalho',
	'workbench.workspaces.setup.directoryRefused.inaccessible': 'Esta pasta não pode ser acessada.',
	'workbench.workspaces.setup.directoryRefused.missing': 'Esta pasta não existe.',
	'workbench.workspaces.setup.directoryRefused.notADirectory': 'Este caminho não é uma pasta.',
	'workbench.workspaces.setup.directoryRefused.unavailable': 'Esta pasta não pode ser usada.',
	'workbench.workspaces.setup.directoryRefusedNotice.inaccessible':
		'Não foi possível usar {path}: a pasta não pode ser acessada.',
	'workbench.workspaces.setup.directoryRefusedNotice.missing':
		'Não foi possível usar {path}: a pasta não existe.',
	'workbench.workspaces.setup.directoryRefusedNotice.notADirectory':
		'Não foi possível usar {path}: não é uma pasta.',
	'workbench.workspaces.setup.directoryRefusedNotice.unavailable': 'Não foi possível usar {path}.',
	'workbench.workspaces.setup.notApplied': 'Não foi possível aplicar a alteração.',
	'workbench.workspaces.setup.outcomeUnknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'workbench.workspaces.setup.stale':
		'Não foi possível aplicar a alteração porque outra coisa mudou antes.',
	'workbench.search.dialog.title': 'Pesquisar no Orchbee',
	'workbench.search.dialog.description':
		'Encontre agentes, espaços de trabalho, ações, configurações e arquivos e, em seguida, abra ou execute o resultado selecionado.',
	'workbench.search.filters.label': 'Filtros de pesquisa',
	'workbench.search.filters.all': 'Tudo',
	'workbench.search.filters.agents': 'Agentes',
	'workbench.search.filters.workspaces': 'Espaços de trabalho',
	'workbench.search.filters.actions': 'Ações',
	'workbench.search.filters.settings': 'Configurações',
	'workbench.search.filters.files': 'Arquivos',
	'workbench.search.input.all':
		'Pesquisar agentes, espaços de trabalho, ações, configurações e arquivos…',
	'workbench.search.input.agents': 'Pesquisar agentes…',
	'workbench.search.input.workspaces': 'Pesquisar espaços de trabalho…',
	'workbench.search.input.actions': 'Pesquisar ações…',
	'workbench.search.input.settings': 'Pesquisar configurações…',
	'workbench.search.input.files': 'Pesquisar arquivos por nome…',
	'workbench.search.results.label': 'Resultados da pesquisa',
	'workbench.search.results.count':
		'{count, plural, =0 {Nenhum resultado} one {# resultado} other {# resultados}}',
	'workbench.search.searching': 'Pesquisando…',
	'workbench.search.groups.top': 'Melhor resultado',
	'workbench.search.groups.recent': 'Recentes',
	'workbench.search.groups.suggested': 'Sugestões',
	'workbench.search.groups.waiting': 'Aguardando você',
	'workbench.search.showAll.agents': 'Mostrar todos os {count} agentes',
	'workbench.search.showAll.workspaces': 'Mostrar todos os {count} espaços de trabalho',
	'workbench.search.showAll.actions': 'Mostrar todas as {count} ações',
	'workbench.search.showAll.settings': 'Mostrar todas as {count} configurações',
	'workbench.search.showAll.files': 'Mostrar todos os {count} arquivos',
	'workbench.search.noMatch.all': 'Nada corresponde a “{query}”',
	'workbench.search.noMatch.agents': 'Nenhum agente corresponde a “{query}”',
	'workbench.search.noMatch.workspaces': 'Nenhum espaço de trabalho corresponde a “{query}”',
	'workbench.search.noMatch.actions': 'Nenhuma ação corresponde a “{query}”',
	'workbench.search.noMatch.settings': 'Nenhuma configuração corresponde a “{query}”',
	'workbench.search.noMatch.files': 'Nenhum arquivo corresponde a “{query}”',
	'workbench.search.noMatch.options': 'Nenhuma opção corresponde a “{query}”',
	'workbench.search.searchAll':
		'{count, plural, =0 {Pesquisar “{query}” em tudo} one {Pesquisar “{query}” em tudo (# resultado)} other {Pesquisar “{query}” em tudo (# resultados)}}',
	'workbench.search.find.terminal': 'Localizar “{query}” no terminal',
	'workbench.search.find.files': 'Localizar “{query}” nos arquivos',
	'workbench.search.empty.all': 'Nada para mostrar ainda',
	'workbench.search.empty.agents': 'Nenhum agente',
	'workbench.search.empty.workspaces': 'Nenhum espaço de trabalho',
	'workbench.search.empty.actions': 'Nenhuma ação',
	'workbench.search.empty.settings': 'Nenhuma configuração',
	'workbench.search.empty.files': 'Digite o nome de um arquivo para encontrá-lo',
	'workbench.search.empty.filesIn': 'Digite o nome de um arquivo para pesquisar em {workspace}',
	'workbench.search.goToLine.noEditor': 'Abra um editor de texto primeiro para ir para uma linha.',
	'workbench.search.providers.loading': 'Pesquisando {provider}…',
	'workbench.search.providers.failed': 'Não foi possível pesquisar {provider}.',
	'workbench.search.providers.retry': 'Tentar novamente',
	'workbench.search.providers.files': 'arquivos',
	'workbench.search.files.offline':
		'{machine} não está conectada, então os arquivos dela não podem ser pesquisados.',
	'workbench.search.files.limited':
		'Mostrando os primeiros {count} arquivos. Continue digitando para refinar a pesquisa.',
	'workbench.search.workspace.current': 'Atual',
	'workbench.search.machine.notConnected': 'Não conectada',
	'workbench.notifications.close': 'Fechar notificação',
	'workbench.quickInput.busy': 'Trabalhando…',
	'workbench.quickInput.cancel': 'Cancelar',
	'workbench.quickInput.label': 'Entrada rápida',
	'workbench.quickInput.noMatches': 'Nenhum item correspondente',
	'workbench.quickInput.ok': 'OK',
	'workbench.quickInput.selectedCount': '{count} selecionados',
	'workbench.quickInput.step': 'Etapa {current} de {total}',
	'workbench.search.actions.needsContext': 'Abra o item relevante antes de executar esta ação.',
	'workbench.search.arguments.prompt': 'Escolha uma opção para {action}',
	'workbench.search.arguments.placeholder': 'Pesquisar opções…',
	'workbench.search.footer.select': 'Selecionar',
	'workbench.search.footer.run': 'Executar',
	'workbench.search.footer.openSetting': 'Abrir em Configurações',
	'workbench.search.footer.openFile': 'Abrir arquivo',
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
	'workbench.panels.actions.showMainTerminal': 'Mostrar terminal principal',
	'workbench.panels.actions.selectNextChildTerminal': 'Selecionar próximo terminal filho',
	'workbench.panels.actions.selectPreviousChildTerminal': 'Selecionar terminal filho anterior',
	'workbench.panels.actions.toggleChildTerminal': 'Alternar terminal filho',
	'workbench.panels.actions.focus': 'Focar no painel',
	'workbench.panels.actions.focusDown': 'Focar no painel abaixo',
	'workbench.panels.actions.focusLeft': 'Focar no painel à esquerda',
	'workbench.panels.actions.focusByPosition': 'Focar no painel por posição',
	'workbench.panels.actions.focusNext': 'Focar no próximo painel',
	'workbench.panels.actions.focusPrevious': 'Focar no painel anterior',
	'workbench.panels.actions.focusLast': 'Voltar ao último painel focado',
	'workbench.panels.actions.focusRight': 'Focar no painel à direita',
	'workbench.panels.actions.focusUp': 'Focar no painel acima',
	'workbench.panels.actions.focusVisible': 'Focar no painel visualmente',
	'workbench.panels.actions.move': 'Mover painel',
	'workbench.panels.actions.moveDown': 'Mover painel para baixo',
	'workbench.panels.actions.moveLeft': 'Mover painel para a esquerda',
	'workbench.panels.actions.moveRight': 'Mover painel para a direita',
	'workbench.panels.actions.moveUp': 'Mover painel para cima',
	'workbench.panels.actions.resize': 'Redimensionar painel',
	'workbench.panels.actions.resizeChild': 'Redimensionar terminal filho',
	'workbench.panels.actions.resizeDown': 'Mover divisória do painel para baixo',
	'workbench.panels.actions.resizeLeft': 'Mover divisória do painel para a esquerda',
	'workbench.panels.actions.resizeRight': 'Mover divisória do painel para a direita',
	'workbench.panels.actions.resizeUp': 'Mover divisória do painel para cima',
	'workbench.panels.actions.more': 'Opções do painel',
	'workbench.panels.actions.split': 'Dividir painel',
	'workbench.panels.actions.splitAbove': 'Dividir para cima',
	'workbench.panels.actions.splitBelow': 'Dividir para baixo',
	'workbench.panels.actions.splitLeft': 'Dividir à esquerda',
	'workbench.panels.actions.splitRight': 'Dividir à direita',
	'workbench.panels.actions.swapVisible': 'Trocar painel visualmente',
	'workbench.panels.actions.toggleMaximization': 'Maximizar / Restaurar',
	'workbench.panels.menu.maximize': 'Maximizar',
	'workbench.panels.menu.restore': 'Restaurar',
	'workbench.panels.visualSelection.focusLabel':
		'Escolha um painel para focar. Digite o rótulo dele ou pressione Escape para cancelar.',
	'workbench.panels.visualSelection.focusTarget': 'Focar no painel {label}',
	'workbench.panels.visualSelection.start': 'Selecionar painel visualmente',
	'workbench.panels.visualSelection.swapLabel':
		'Escolha um painel para trocar. Digite o rótulo dele ou pressione Escape para cancelar.',
	'workbench.panels.visualSelection.swapTarget': 'Trocar com o painel {label}',
	'workbench.panels.close.lastPanel':
		'Este é o último painel da aba, então a aba também será fechada.',
	'workbench.panels.close.tab': 'Aba: {tab}',
	'workbench.panels.close.title': 'Fechar painel?',
	'workbench.panels.update.notApplied': 'Não foi possível alterar o painel.',
	'workbench.panels.resize.failed': 'Não foi possível redimensionar o painel.',
	'workbench.panels.resize.outcomeUnknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'workbench.panels.childTerminals.label': 'Terminais filhos neste painel',
	'workbench.tabs.close.cancelled': 'Não foi possível fechar a aba; ela foi alterada.',
	'workbench.tabs.close.closing': '{label} · Fechando',
	'workbench.tabs.close.failed': 'Não foi possível fechar {label}.',
	'workbench.close.warning':
		'{impact, select, running {Encerra {running, plural, one {# terminal} other {# terminais}}.} ended {Descarta a saída de {ended, plural, one {# terminal encerrado} other {# terminais encerrados}}.} mixed {Encerra {running, plural, one {# terminal} other {# terminais}} e descarta a saída de {ended, plural, one {# encerrado} other {# encerrados}}.} other {Encerra os terminais dela.}}',
	'workbench.close.stopAsking': 'Não perguntar novamente',
	'workbench.close.stopAsking.effect':
		'As abas e os painéis vão fechar na hora. Você pode mudar isso nas Configurações.',
	'workbench.close.stopAsking.notSaved':
		'Não foi possível salvar a configuração. A pergunta vai aparecer de novo ao fechar.',
	'workbench.tabs.close.description':
		'{names}{more, plural, =0 {} =1 { … e mais 1 aba} other { … e mais # abas}}\n{warning}',
	'workbench.tabs.close.notApplied': 'Não foi possível fechar as abas.',
	'workbench.tabs.create.notCreated': 'Não foi possível criar a aba.',
	'workbench.tabs.create.profileUnavailable':
		'Não foi possível criar o terminal; verifique o perfil dele em Configurações.',
	'workbench.tabs.duplicate.notCreated': 'Não foi possível duplicar as abas.',
	'workbench.tabs.update.notApplied': 'Não foi possível alterar as abas.',
	'workbench.tabs.close.setProgress': 'Fechando abas…',
	'workbench.tabs.close.setStopped': 'Não foi possível fechar todas as abas.',
	'workbench.tabs.close.title': '{count, plural, =1 {Fechar aba?} other {Fechar # abas?}}',
	'workbench.tabs.label': 'Abas de terminal',
	'workbench.tabs.mobile.all': 'Abas',
	'workbench.tabs.mobile.allLabel': 'Abas, {count} abertas',
	'workbench.tabs.mobile.current': '{name}, aba atual; mostrar todas as abas',
	'workbench.tabs.titles.commandPrompt': 'Prompt de Comando',
	'workbench.tabs.titles.loading': 'Carregando…',
	'workbench.tabs.titles.new': 'Nova aba',
	'workbench.tabs.titles.newConversation': 'Nova conversa',
	'workbench.tabs.titles.position': 'Aba {position}',
	'workbench.tabs.titles.terminal': 'Terminal',
	'workbench.tabs.actions.new': 'Nova aba',
	'workbench.tabs.actions.newCurrentDirectory': 'Nova aba no diretório atual',
	'workbench.tabs.actions.newBelow': 'Nova aba abaixo',
	'workbench.tabs.actions.newFile': 'Novo Arquivo',
	'workbench.tabs.actions.newToRight': 'Nova aba à direita',
	'workbench.tabs.actions.close': 'Fechar',
	'workbench.tabs.actions.closeActive': 'Fechar aba…',
	'workbench.tabs.actions.closeBelow': 'Fechar abas abaixo…',
	'workbench.tabs.actions.closeToRight': 'Fechar abas à direita…',
	'workbench.tabs.actions.duplicate': 'Duplicar',
	'workbench.tabs.actions.duplicateActive': 'Duplicar aba',
	'workbench.tabs.actions.select': 'Selecionar aba',
	'workbench.tabs.actions.selectNext': 'Selecionar próxima aba',
	'workbench.tabs.actions.selectPrevious': 'Selecionar aba anterior',
	'workbench.tabs.actions.move': 'Mover aba',
	'workbench.tabs.actions.moveBackward': 'Mover aba ativa para trás',
	'workbench.tabs.actions.moveForward': 'Mover aba ativa para frente',
	'workbench.tabs.actions.rename': 'Renomear aba',
	'workbench.tabs.actions.moveGroup': 'Mover grupo de abas',
	'workbench.tabs.actions.setGroupCollapsed': 'Definir estado recolhido do grupo de abas',
	'workbench.tabs.actions.pin': 'Fixar',
	'workbench.tabs.actions.moveToGroup': 'Mover abas para o grupo',
	'workbench.tabs.actions.updateGroup': 'Atualizar grupo de abas',
	'workbench.tabs.actions.newGroup': 'Novo grupo',
	'workbench.tabs.actions.newInGroup': 'Nova aba no grupo',
	'workbench.tabs.actions.ungroup': 'Desagrupar',
	'workbench.tabs.actions.more': 'Mais opções',
	'workbench.tabs.menu.addToGroup':
		'{count, plural, =1 {Adicionar ao grupo} other {Adicionar as # abas selecionadas ao grupo}}',
	'workbench.tabs.menu.close':
		'{count, plural, =1 {Fechar} other {Fechar as # abas selecionadas…}}',
	'workbench.tabs.menu.closeOthers':
		'{count, plural, one {Fechar # outra aba…} other {Fechar # outras abas…}}',
	'workbench.tabs.menu.newGroup': 'Novo grupo…',
	'workbench.tabs.menu.pin': '{count, plural, =1 {Fixar} other {Fixar as # abas selecionadas}}',
	'workbench.tabs.menu.removeFromGroup':
		'{count, plural, =1 {Remover do grupo} other {Remover as # abas selecionadas dos grupos}}',
	'workbench.tabs.menu.rename': 'Renomear',
	'workbench.tabs.menu.ungroup':
		'{count, plural, one {Desagrupar, manter # aba} other {Desagrupar, manter # abas}}',
	'workbench.tabs.menu.unpin':
		'{count, plural, =1 {Desafixar} other {Desafixar as # abas selecionadas}}',
	'workbench.tabs.menus.tab': 'Opções da aba',
	'workbench.tabs.menus.group': 'Opções do grupo',
	'workbench.tabs.menus.new': 'Menu Nova aba',
	'workbench.tabs.menus.newNoMatch': 'Nenhuma correspondência.',
	'workbench.tabs.menus.newSearch': 'Pesquisar',
	'workbench.tabs.profiles.customExecutable': 'Executável personalizado',
	'workbench.tabs.profiles.default': 'Padrão',
	'workbench.tabs.profiles.systemShell': 'Shell do sistema',
	'workbench.tabs.agents.heading': 'Agentes',
	'workbench.tabs.groups.collection': 'Grupos de abas',
	'workbench.tabs.groups.unnamed': 'Grupo sem nome',
	'workbench.tabs.groupName.createTitle': 'Novo grupo de abas',
	'workbench.tabs.groupName.help': 'Deixe em branco para um grupo sem nome.',
	'workbench.tabs.groupName.renameTitle': 'Renomear grupo de abas',
	'workbench.tabs.groups.color': 'Cor do grupo',
	'workbench.tabs.groups.colors.grey': 'Cinza',
	'workbench.tabs.groups.colors.blue': 'Azul',
	'workbench.tabs.groups.colors.red': 'Vermelho',
	'workbench.tabs.groups.colors.yellow': 'Amarelo',
	'workbench.tabs.groups.colors.green': 'Verde',
	'workbench.tabs.groups.colors.pink': 'Rosa',
	'workbench.tabs.groups.colors.purple': 'Roxo',
	'workbench.tabs.groups.colors.cyan': 'Ciano',
	'workbench.tabs.groups.colors.orange': 'Laranja',
	'workbench.tabs.states.previewUnavailable': 'Visualização indisponível',
	'workbench.tabs.announcements.closed': 'Aba fechada: {title}',
	'workbench.tabs.announcements.closedMany':
		'{count, plural, one {# aba fechada} other {# abas fechadas}}',
	'workbench.tabs.announcements.dragComplete': '{label} foi para a posição {position} de {count}',
	'workbench.tabs.announcements.tabMoveCanceled': 'Movimentação da aba cancelada',
	'workbench.tabs.announcements.groupMoveCanceled': 'Movimentação do grupo cancelada',
	'workbench.tabs.announcements.groupMoved':
		'{direction, select, left {Grupo movido para a esquerda} right {Grupo movido para a direita} up {Grupo movido para cima} other {Grupo movido para baixo}}',
	'workbench.tabs.announcements.movedFirst': 'Aba movida para a primeira posição',
	'workbench.tabs.announcements.movedLast': 'Aba movida para a última posição',
	'workbench.tabs.announcements.movedLeft': 'Aba movida para a esquerda',
	'workbench.tabs.announcements.movedRight': 'Aba movida para a direita',
	'workbench.tabs.announcements.movedUp': 'Aba movida para cima',
	'workbench.tabs.announcements.movedDown': 'Aba movida para baixo',
	'workbench.tabs.accessibility.groupContent':
		'{firstTitle}{remaining, plural, =0 {} one { e mais # aba} other { e mais # abas}}',
	'workbench.tabs.accessibility.groupTooltip':
		'{hasTitle, select, true {{groupTitle} - {contents}} other {{contents}}}',
	'workbench.tabs.accessibility.groupName':
		'{groupTitle}, {tabCount, plural, one {# aba} other {# abas}}{tabTitles}{overflow}{state, select, collapsed {, recolhido} other {, expandido}}{activity, select, true {, nova atividade} other {}}',
	'workbench.tabs.accessibility.groupOverflow': ', + {count} mais',
	'workbench.tabs.accessibility.groupTabTitle': ', •  {title}',
	'workbench.tabs.accessibility.tabName':
		'{title}{groupKind, select, named {, no grupo {groupTitle}} unnamed {, em grupo sem nome} other {}}{pinned, select, true {, fixada} other {}}{state, select, discarded {, aba inativa} other {}}',
	'workbench.tabs.accessibility.preview': 'visualização',
	'workbench.tabs.accessibility.unsaved': 'alterações não salvas',
	'workbench.tabs.announcements.groupMembership':
		'Aba {action, select, added {adicionada ao} other {removida do}} {groupKind, select, named {grupo {groupTitle}} other {grupo sem nome}}, {contents}',
	'workbench.worktrees.defaultLabel': 'Árvore de trabalho {ordinal}',
	'workbench.worktrees.new': 'Nova árvore de trabalho…',
	'workbench.worktrees.form.title': 'Nova árvore de trabalho',
	'workbench.worktrees.form.branch': 'Branch',
	'workbench.worktrees.form.branchHelp':
		'Digite um branch existente para fazer checkout dele ou deixe em branco para gerar um nome.',
	'workbench.worktrees.form.branchInvalid': 'Use um nome de branch válido.',
	'workbench.worktrees.form.base': 'Base',
	'workbench.worktrees.form.baseDefault': 'Base padrão ou HEAD',
	'workbench.worktrees.form.baseNamed': '{base} ou HEAD',
	'workbench.worktrees.form.baseInvalid': 'Use um branch, tag ou commit válido.',
	'workbench.worktrees.form.options': 'Base e local',
	'workbench.worktrees.form.summary': '{base} · {location}',
	'workbench.worktrees.form.path': 'Local',
	'workbench.worktrees.form.pathDefault': 'Caminho absoluto apenas para esta árvore de trabalho',
	'workbench.worktrees.form.settings': 'Alterar padrões',
	'workbench.worktrees.form.repositorySettings': 'Configurações deste repositório',
	'workbench.worktrees.form.keep': 'Definir como padrão deste repositório',
	'workbench.worktrees.form.keepLocation': 'As novas árvores de trabalho ficarão em {location}',
	'workbench.worktrees.defaultsNotSaved': 'Não foi possível salvar o padrão deste repositório.',
	'workbench.worktrees.form.locationUnavailable':
		'Este repositório não pode usar o local das árvores de trabalho. Altere-o em Configurações.',
	'workbench.worktrees.form.pathInvalid':
		'Digite o caminho absoluto completo da nova pasta (até 4096 bytes).',
	'workbench.worktrees.form.tooLong': 'Use no máximo 1024 bytes.',
	'workbench.worktrees.open': 'Abrir árvore de trabalho',
	'workbench.worktrees.menu': 'Árvores de trabalho',
	'workbench.worktrees.openExisting': 'Abrir árvore de trabalho existente',
	'workbench.worktrees.search': 'Pesquisar árvores de trabalho',
	'workbench.worktrees.noMatch': 'Nenhuma árvore de trabalho correspondente',
	'workbench.worktrees.remove': 'Fechar e remover árvore de trabalho…',
	'workbench.worktrees.reading': 'Lendo o repositório…',
	'workbench.worktrees.noOtherCheckouts': 'Nenhum outro checkout',
	'workbench.worktrees.allOpen': 'Todas as outras árvores de trabalho estão abertas',
	'workbench.worktrees.notRepository': 'Não está em um repositório Git',
	'workbench.worktrees.listingUnavailable': 'Checkouts indisponíveis',
	'workbench.worktrees.removeTitle': 'Remover árvore de trabalho?',
	'workbench.worktrees.removeDescription':
		'O Orchbee fecha “{workspace}”{terminals, plural, =0 {} one { e o terminal dele} other { e os # terminais dele}} e depois exclui o checkout em {path}.{kept, select, true { O branch {branch} é mantido.} other {}}',
	'workbench.worktrees.removeConfirm': 'Remover',
	'workbench.worktrees.removeAnyway': 'Remover mesmo assim',
	'workbench.worktrees.removeReading': 'Verificando o checkout e o branch dele…',
	'workbench.worktrees.removeUncommitted':
		'{kind, select, changed {O checkout tem {changed, plural, one {# arquivo alterado, que será perdido} other {# arquivos alterados, que serão perdidos}}.} untracked {O checkout tem {untracked, plural, one {# arquivo não rastreado, que será perdido} other {# arquivos não rastreados, que serão perdidos}}.} both {O checkout tem {changed, plural, one {# arquivo alterado} other {# arquivos alterados}} e {untracked, plural, one {# arquivo não rastreado} other {# arquivos não rastreados}}, que serão perdidos.} many {O checkout tem muitos arquivos sem commit, que serão perdidos.} other {O checkout tem alterações sem commit, que serão perdidas.}}',
	'workbench.worktrees.removeDeleteBranch': 'Excluir também o branch {branch}',
	'workbench.worktrees.removeBranchState':
		'{state, select, merged {Mesclado em {target}.} unique {{count, plural, one {# commit não está em {target} e será perdido se o branch for excluído.} other {# commits não estão em {target} e serão perdidos se o branch for excluído.}}} uniqueUntargeted {{count, plural, one {# commit está somente neste branch e será perdido se ele for excluído.} other {# commits estão somente neste branch e serão perdidos se ele for excluído.}}} held {Não mesclado em {target}, mas os commits dele também estão em outros branches ou tags.} heldUntargeted {Os commits dele também estão em outros branches ou tags.} unknown {Não mesclado em {target}. Os commits dele podem ser perdidos se ele for excluído.} other {Os commits dele podem ser perdidos se ele for excluído.}}',
	'workbench.worktrees.branchMoved':
		'Árvore de trabalho removida. O branch {branch} mudou depois da sua confirmação, então foi mantido.',
	'workbench.worktrees.branchFailed':
		'Árvore de trabalho removida, mas o Git não conseguiu excluir o branch {branch}.',
	'workbench.worktrees.branchUnknown':
		'Árvore de trabalho removida. Não há certeza de que o branch {branch} foi excluído; verifique.',
	'workbench.workspaces.creating': 'Criando espaço de trabalho…',
	'workbench.workspaces.closing': 'Fechando espaço de trabalho…',
	'workbench.workspaces.updating': 'Atualizando espaço de trabalho…',
	'workbench.projects.updating': 'Atualizando projeto…',
	'workbench.terminals.starting': 'Iniciando terminal…',
	'workbench.worktrees.creating': 'Criando árvore de trabalho…',
	'workbench.worktrees.opening': 'Abrindo árvore de trabalho…',
	'workbench.worktrees.removing': 'Removendo árvore de trabalho…',
	'workbench.worktrees.checkingOutFiles': 'Fazendo checkout dos arquivos… {share, number, percent}',
	'workbench.worktrees.deletingFiles': 'Excluindo arquivos… {share, number, percent}',
	'workbench.worktrees.outcomeUnknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'workbench.worktrees.createFailed': 'Não foi possível criar a árvore de trabalho.',
	'workbench.worktrees.openFailed': 'Não foi possível abrir a árvore de trabalho.',
	'workbench.worktrees.createRefused': 'Não foi possível criar a árvore de trabalho. Git: {reason}',
	'workbench.worktrees.openRefused': 'Não foi possível abrir a árvore de trabalho. Git: {reason}',
	'workbench.worktrees.failure.checkoutInUse':
		'Outro espaço de trabalho usa este checkout. Feche esse espaço de trabalho primeiro.',
	'workbench.worktrees.failure.checkoutNotFound':
		'O Git não lista mais este checkout como uma árvore de trabalho.',
	'workbench.worktrees.failure.closeIncomplete':
		'Não foi possível fechar todos os terminais. Verifique as abas fixadas e os grupos de abas.',
	'workbench.worktrees.failure.configurationUnavailable':
		'Não foi possível ler a configuração das árvores de trabalho. Execute orchbee config check.',
	'workbench.worktrees.failure.denied': 'Esta janela não pode alterar árvores de trabalho.',
	'workbench.worktrees.failure.directoryInUse':
		'O diretório do checkout está em uso ou não pode ser excluído. Feche os programas que o estão usando.',
	'workbench.worktrees.failure.fileInUse':
		'Não foi possível remover a árvore de trabalho: {program} está usando {path}. Feche-o e tente novamente.',
	'workbench.worktrees.failure.fileInUseUnnamed':
		'Não foi possível remover a árvore de trabalho: um programa está usando {path}. Feche-o e tente novamente.',
	'workbench.worktrees.failure.folderUnknown':
		'Não foi possível remover a árvore de trabalho: o Git não reconhece este diretório como uma árvore de trabalho, por isso ele foi mantido. Você ainda pode fechar o espaço de trabalho.',
	'workbench.worktrees.failure.folderInUse':
		'Não foi possível remover a árvore de trabalho: o diretório dela está em uso, por exemplo, por um terminal ou editor aberto nele. Feche-o e tente novamente.',
	'workbench.worktrees.failure.dirty':
		'O checkout tem alterações ou arquivos não rastreados. Faça commit, stash ou limpe-os.',
	'workbench.worktrees.failure.git':
		'Não foi possível remover a árvore de trabalho; o Git parou no meio do caminho.',
	'workbench.worktrees.failure.gitFailed':
		'O Git não conseguiu remover o checkout. Se algum programa estiver usando o diretório dele, feche-o.',
	'workbench.worktrees.failure.internal':
		'Não foi possível concluir a alteração da árvore de trabalho.',
	'workbench.worktrees.failure.mainCheckout':
		'O checkout principal é protegido e não pode ser removido.',
	'workbench.worktrees.failure.notSubmitted':
		'Não foi possível acessar o Orchbee. Nada foi alterado.',
	'workbench.worktrees.failure.sessionStopping':
		'A sessão está sendo encerrada. Tente novamente depois que ela reiniciar.',
	'workbench.worktrees.failure.sourceChanged':
		'O checkout ou o espaço de trabalho foi alterado. Verifique antes de continuar.',
	'workbench.worktrees.failure.unsupported':
		'O Orchbee nesta máquina não oferece suporte a árvores de trabalho.',
	'workbench.worktrees.failure.workerUnavailable':
		'O Orchbee está ocupado ou indisponível. Tente novamente em instantes.',
	'workbench.configuredCommands.category': 'Comandos configurados',
	'workbench.configuredCommands.title': '{command}',
	'workbench.configuredCommands.unnamed': 'Comando configurado {number}',
	'workbench.configuredCommands.key.took': 'Usa {shortcut} de {action}',
	'workbench.configuredCommands.key.yielded': '{shortcut} é o seu atalho de {action}',
	'workbench.configuredCommands.key.tuiOnly': '{shortcut} só funciona na TUI',
	'workbench.configuredCommands.failed': 'Não foi possível executar {command}.',
	'workbench.configuredCommands.unknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'workbench.configuredCommands.refused.busy':
		'Não foi possível executar {command}: o Orchbee está ocupado.',
	'workbench.configuredCommands.refused.conflict':
		'Não foi possível executar {command}: a configuração mudou.',
	'workbench.configuredCommands.refused.denied':
		'Não foi possível executar {command}: esta janela não tem permissão.',
	'workbench.configuredCommands.refused.invalidIntent':
		'Não foi possível executar {command}: a configuração dele é inválida.',
	'workbench.configuredCommands.refused.notFound':
		'Não foi possível executar {command}: ele foi alterado.',
	'workbench.configuredCommands.refused.sessionMismatch':
		'Não foi possível executar {command}: a sessão mudou.',
	'workbench.configuredCommands.refused.sourceExited':
		'Não foi possível executar {command}: o terminal deste painel foi encerrado. Foque em um painel em execução.',
	'workbench.configuredCommands.refused.staleSource':
		'Não foi possível executar {command}: algo mudou antes.',
	'workbench.configuredCommands.refused.unavailable':
		'Não foi possível executar {command}: o Orchbee está indisponível.',
	'workbench.heldRestore.directoryUnavailable':
		'Não foi possível iniciar o terminal: a pasta dele ainda está indisponível.',
	'workbench.heldRestore.agentNotResumed': 'Não foi possível retomar a conversa do agente.',
	'workbench.heldRestore.notStarted': 'Não foi possível iniciar o terminal.',
	'workbench.agentResume.promptUnconfirmed':
		'Não foi possível retomar a conversa do {agent}: o shell não estava no prompt, então nada foi digitado.',
	'workbench.agentResume.terminalTooOld':
		'Não foi possível retomar a conversa do {agent}: um Orchbee mais antigo iniciou este terminal, então nada foi digitado.',
	'workbench.agentStart.notFound': 'Não foi possível encontrar {product}. {key} escolhe outro.',
	'workbench.agentStart.notFoundUnbound': 'Não foi possível encontrar {product}.',
	'workbench.agentStart.exited': '{product} foi encerrado · veja a aba dele',
	'workbench.agentStart.unsupportedShell':
		'Não foi possível iniciar {product}: o Orchbee não consegue iniciar agentes neste shell. Execute-o você mesmo nele ou use como padrão um perfil de inicialização de PowerShell, zsh, bash ou fish 3.1+.',
	'workbench.agentStart.notAtPrompt':
		'Nada foi digitado: o shell não está em um prompt vazio. Termine o comando em execução ou limpe a linha e pressione Enter para obter um novo prompt; depois, tente novamente.',
	'workbench.agentStart.terminalTooOld':
		'Nada foi digitado: este terminal foi iniciado por um Orchbee mais antigo. Abra um novo terminal.',
	'workbench.agentStart.notTaken': 'Não foi possível iniciar o agente. Confira o painel dele.',
	'workbench.agentConfirmation.offer':
		'Permitir que o Orchbee aprove as confirmações rotineiras do {agent}?',
	'workbench.agentConfirmation.run': 'Somente este agente',
	'workbench.agentConfirmation.agentType': 'Sempre para o {agent}',
	'workbench.agentConfirmation.no': 'Não',
	'workbench.agentConfirmation.menu': 'Permitir confirmações',
	'workbench.agentConfirmation.off': 'Desativado',
	'workbench.agentConfirmation.allowedCommand': 'Permitido: {command}',
	'workbench.agentConfirmation.allowedCreate': 'Permitido: criar {path}',
	'workbench.agentConfirmation.allowedEdit': 'Permitido: editar {path}',
	'workbench.agentConfirmation.stopped':
		'As permissões automáticas foram interrompidas: a mesma confirmação continua voltando.',
	'workbench.agentConfirmation.notChanged': 'Não foi possível aplicar a alteração.',
	'workbench.panels.actions.newChildTerminal': 'Novo terminal filho',
	'workbench.panels.actions.newChildTerminalMenu': 'Menu Novo terminal filho',
	'workbench.panels.actions.startAgentInTerminal': 'Iniciar agente neste terminal',
	'workbench.panels.childTerminals.close': 'Fechar {name}',
	'workbench.panels.childTerminals.collapse': 'Recolher',
	'workbench.panels.childTerminals.closeTitle': 'Fechar o terminal filho {name}?',
	'workbench.panels.childTerminals.closeBusy':
		'Outro terminal deste painel ainda está sendo fechado. Feche {name} novamente quando ele terminar.',
	'workbench.panels.childTerminals.notCreated': 'Não foi possível criar o terminal filho.',
	'workbench.panels.childTerminals.notClosed': 'Não foi possível fechar o terminal filho.',
	'workbench.panels.childTerminals.overflow': '+{count}',
	'workbench.panels.childTerminals.overflowLabel':
		'{count, plural, one {Mais # terminal} other {Mais # terminais}}',
	'workbench.floating.label': 'Janela flutuante',
	'workbench.floating.expand': 'Expandir',
	'workbench.floating.restore': 'Restaurar',
	'workbench.floating.pictureInPicture': 'Picture-in-picture',
	'workbench.floating.close': 'Fechar janela flutuante',
	'workbench.floating.close.title': 'Fechar janela flutuante?',
	'workbench.floating.closeCount': 'Fechar janela flutuante ({count} abas)',
	'workbench.floating.pipCount': '· {count} abas',
	'workbench.floating.restorePip': 'Restaurar {name}',
	'workbench.panels.contents.closeTitle': 'Fechar {name}?',
	'workbench.panels.contents.notClosed': 'Não foi possível fechar o conteúdo.',
	'workbench.contents.move.notApplied': 'Não foi possível mover o conteúdo.',
	'workbench.areas.merge.notApplied': 'Não foi possível unir a área.',
	'workbench.areas.stale': 'O layout acabou de mudar, por isso nada foi movido.',
	'workbench.areas.move.notApplied': 'Não foi possível mover a área.',
	'workbench.areas.resize.notApplied': 'Não foi possível redimensionar as áreas.',
	'workbench.areas.menu': 'Mais Ações…',
	'workbench.areas.maximize': 'Maximizar',
	'workbench.areas.restore': 'Restaurar',
	'workbench.areas.maximizeToggle': 'Maximizar ou restaurar área',
	'workbench.areas.close': 'Fechar área',
	'workbench.areas.menu.close': 'Fechar',
	'workbench.areas.close.title': 'Fechar área?',
	'workbench.areas.relocate': 'Mover área',
	'workbench.areas.mergeAction': 'Unir área',
	'workbench.areas.mergeInto':
		'{side, select, right {Unir à área à direita} below {Unir à área abaixo} left {Unir à área à esquerda} above {Unir à área acima} other {Unir ao layout}}',
	'workbench.areas.splitResize': 'Redimensionar áreas',
	'workbench.contents.move.menu': 'Mover para',
	'workbench.contents.move.action': 'Mover conteúdo para…',
	'workbench.contents.move.side':
		'{side, select, right {Direita} below {Abaixo} left {Esquerda} other {Acima}}',
	'workbench.contents.move.newTab': 'Nova aba',
	'workbench.contents.move.float': 'Janela flutuante',
	'workbench.contents.move.intoTab': 'Para uma aba',
	'workbench.contents.move.workspace': 'Outro espaço de trabalho',
	'workbench.contents.move.layout': 'Layout',
	'workbench.contents.close.unsavedElsewhere':
		'Não foi possível fechar: um arquivo tem alterações não salvas em outra janela. Salve ou descarte essas alterações lá primeiro.',
	'workbench.contents.leave.unanswered':
		'Uma página web não está respondendo, por isso não foi possível sair dela. Nada mudou.',
	'workbench.areas.pinnedRefused':
		'Uma nova aba não pode ficar entre abas fixadas, por isso nada foi movido.',
	'workbench.panels.actions.moveToNewTab': 'Mover painel para nova aba',
	'workbench.panels.actions.moveToTab': 'Mover painel para aba',
	'workbench.floating.moveInto': 'Mover para janela flutuante',
	'workbench.floating.moveOut': 'Tirar da janela flutuante',
	'workbench.floating.dock.back': 'Encaixar de volta no lugar',
	'workbench.floating.dock.right': 'Encaixar à direita',
	'workbench.floating.dock.tabStrip': 'Encaixar na barra de abas',
	'workbench.floating.dock.layout': 'Encaixar janela flutuante',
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
	'workbench.sidebar.card.autoAllow': 'Autoaprovação',
	'workbench.sidebar.card.branch': 'Branch',
	'workbench.sidebar.card.folder': 'Pasta',
	'workbench.sidebar.card.machine': 'Máquina',
	'workbench.sidebar.card.services': 'Serviços',
	'workbench.sidebar.card.subAgents': 'Subagentes',
	'workbench.sidebar.card.workspaces': 'Espaços de trabalho',
	'workbench.limits.all': '{count, plural, one {Limites de # conta} other {Limites de # contas}}',
	'workbench.limits.asking': 'Consultando {agent}…',
	'workbench.limits.asOf': 'dados de {when}',
	'workbench.limits.failed': '{agent} não informou. Tente novamente mais tarde.',
	'workbench.limits.hide': 'Ocultar na barra estreita',
	'workbench.limits.seeAll': 'Todas as {count, number} contas',
	'workbench.limits.noPlan': 'Esta conta não tem um plano com limites.',
	'workbench.limits.openUsage': 'Uso',
	'workbench.limits.outdated': 'Este {agent} é antigo demais para informar. Atualize-o primeiro.',
	'workbench.limits.pace': 'Nesse ritmo, acaba {when}',
	'workbench.limits.pastTime': 'Além da linha, pode acabar antes',
	'workbench.limits.refresh': 'Atualizar ({agent} consulta uma vez, sem gastar tokens)',
	'workbench.limits.resets': 'renova {when}',
	'workbench.limits.ringHalf':
		'{half, select, left {Metade esquerda do anel} other {Metade direita do anel}}',
	'workbench.limits.scarce': 'Quase no fim',
	'workbench.limits.share': '{share} usado',
	'workbench.limits.shareAhead': '{share} usado, pode acabar antes da renovação',
	'workbench.limits.shareEstimated':
		'Cerca de {share} usado, estimado pela última vez em que acabou',
	'workbench.limits.shareScarce': '{share} usado, quase no fim',
	'workbench.limits.show': 'Mostrar na barra estreita',
	'workbench.limits.signedOut': '{agent} não está conectado a esta conta agora.',
	'workbench.limits.time': 'Tempo decorrido',
	'workbench.limits.timeGone': '{share} do tempo decorrido',
	'workbench.limits.tooSoon': 'Atualizado há instantes. Dá para atualizar de novo às {time}.',
	'workbench.limits.untold': 'Ainda desconhecidos. Atualize para ver.',
	'workbench.limits.untoldAll': 'Limites ainda desconhecidos',
	'workbench.limits.untoldHint': 'Atualize para vê-los. Não gasta tokens.',
	'workbench.limits.justUpdated': 'atualizado agora mesmo',
	'workbench.limits.updated': 'atualizado {when}',
	'workbench.limits.used': '{window}: {share} usado',
	'workbench.sidebar.rowEnd.agent': 'Tipo de agente',
	'workbench.sidebar.rowEnd.agentMachine': 'Máquina do agente',
	'workbench.sidebar.rowEnd.hideAgent': 'Ocultar o tipo de agente na lista',
	'workbench.sidebar.rowEnd.hideMachine': 'Ocultar a máquina na lista',
	'workbench.sidebar.rowEnd.hideTime': 'Ocultar a duração na lista',
	'workbench.sidebar.rowEnd.label': 'Mostrar no fim da linha',
	'workbench.sidebar.rowEnd.showAgent': 'Mostrar o tipo de agente na lista',
	'workbench.sidebar.rowEnd.showMachine': 'Mostrar a máquina na lista',
	'workbench.sidebar.rowEnd.showTime': 'Mostrar a duração na lista',
	'workbench.sidebar.rowEnd.time': 'Duração',
	'workbench.sidebar.rowEnd.workspaceMachine': 'Máquina do espaço de trabalho',
	'workbench.panels.agentView.label': 'Mostrar conversa ou terminal',
	'workbench.panels.agentView.conversation': 'Conversa',
	'workbench.panels.agentView.terminal': 'Terminal',
	'workbench.panels.actions.agentView': 'Alternar entre conversa e terminal',
	'workbench.panels.conversation.locating': 'Procurando a conversa…',
	'workbench.panels.conversation.opening': 'Abrindo a conversa…',
	'workbench.panels.conversation.notStarted': 'Nenhuma conversa ainda.',
	'workbench.panels.conversation.notFound':
		'Não foi possível encontrar onde o {agent} guarda esta conversa.',
	'workbench.panels.conversation.sharedDirectory':
		'Há outra instância do {agent} na mesma pasta, por isso o Orchbee não consegue saber qual conversa é a daqui.',
	'workbench.panels.conversation.unsupportedAgent':
		'O Orchbee não consegue mostrar conversas do {agent}.',
	'workbench.panels.conversation.noAgent': 'Nenhum agente está em execução aqui agora.',
	'workbench.panels.conversation.unavailable':
		'Não foi possível ler esta conversa a partir da sessão.',
	'workbench.panels.conversation.unreadable': 'Não foi possível ler o registro desta conversa.',
	'workbench.panels.conversation.showFailed': 'Não foi possível mostrar esta conversa.',
	'workbench.panels.conversation.loadFailed':
		'Não foi possível carregar a visualização da conversa.',
	'workbench.panels.conversation.retry': 'Tentar novamente',
	'workbench.panels.conversation.notSendable':
		'Ainda não é possível enviar mensagens ao {agent} por aqui',
	'workbench.panels.conversation.waiting': 'O {agent} está aguardando você',
	'workbench.panels.conversation.start.busy': 'O Orchbee está ocupado. Envie de novo daqui a pouco',
	'workbench.panels.conversation.start.exited':
		'O {agent} parou antes de receber sua mensagem. Veja o que ele mostrou e envie de novo',
	'workbench.panels.conversation.start.exitedBlank':
		'O {agent} parou antes de receber sua mensagem. Envie de novo para reiniciá-lo',
	'workbench.panels.conversation.start.failed':
		'O Orchbee não conseguiu iniciar o {agent} nesta pasta. Verifique se a pasta ainda existe e envie de novo',
	'workbench.panels.conversation.start.gone':
		'Esta conversa foi iniciada ou fechada em outro lugar',
	'workbench.panels.conversation.start.late':
		'O {agent} recebeu sua mensagem, mas o Orchbee ainda não encontrou o registro desta conversa',
	'workbench.panels.conversation.start.neverRan':
		'O {agent} não iniciou. Veja o que o terminal mostrou. Se ele ainda não estiver instalado, instale-o e envie de novo, ou escolha outro agente',
	'workbench.panels.conversation.start.neverRanBlank':
		'O {agent} não iniciou. Se ele ainda não estiver instalado, instale-o e envie de novo, ou escolha outro agente',
	'workbench.panels.conversation.start.notSent':
		'O Orchbee perdeu a conexão. Envie de novo quando ela voltar',
	'workbench.panels.conversation.start.promptUnconfirmed':
		'O {agent} demorou demais para iniciar. Envie de novo',
	'workbench.panels.conversation.start.terminalTooOld':
		'Um Orchbee mais antigo ainda está em execução em segundo plano, por isso não foi possível iniciar o {agent}. Reinicie o Orchbee e envie de novo',
	'workbench.panels.conversation.start.unavailable':
		'O Orchbee não consegue iniciar o {agent} agora. Envie de novo daqui a pouco',
	'workbench.panels.conversation.start.unknown':
		'O Orchbee perdeu a conexão enquanto iniciava o {agent}. Se o {agent} não iniciar, envie de novo',
	'workbench.panels.conversation.start.unsupportedShell':
		'O {agent} não pode ser iniciado a partir do seu perfil de inicialização padrão. Em {place}, escolha “{button}” em um perfil de PowerShell, zsh, bash ou fish 3.1+ e envie de novo',
	'workbench.panels.conversation.toTerminal': 'Mudar para o Terminal',
} as const satisfies Readonly<Partial<Record<WorkbenchMessageId, string>>>;
