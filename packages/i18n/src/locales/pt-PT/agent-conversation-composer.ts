import type { AgentConversationComposerMessageId } from '../en-US';

export const ptPTAgentConversationComposerMessages = {
	'agentConversationComposer.add': 'Adicionar à mensagem',
	'agentConversationComposer.add.files': 'Adicionar ficheiros…',
	'agentConversationComposer.add.images': 'Adicionar imagens…',
	'agentConversationComposer.add.imagesOrFiles': 'Adicionar imagens ou ficheiros…',
	'agentConversationComposer.add.mention': 'Referenciar um ficheiro da pasta',
	'agentConversationComposer.agentCommand.addDir':
		'Adicionar outra pasta onde o {agent} possa trabalhar',
	'agentConversationComposer.agentCommand.agents':
		'Ver os subagentes e os seus agentes personalizados',
	'agentConversationComposer.agentCommand.argument.folder': "'<pasta>'",
	'agentConversationComposer.agentCommand.argument.asked': '[pergunta]',
	'agentConversationComposer.agentCommand.argument.instruction': '[o que fazer]',
	'agentConversationComposer.agentCommand.argument.level': "'<nível>'",
	'agentConversationComposer.agentCommand.argument.name': "'<nome>'",
	'agentConversationComposer.agentCommand.argument.question': "'<pergunta>'",
	'agentConversationComposer.agentCommand.artifact':
		'Rever os planos e outros documentos do {agent}',
	'agentConversationComposer.agentCommand.browser':
		'Pedir a um agente de browser que faça algo na Web',
	'agentConversationComposer.agentCommand.btw':
		'Fazer uma pergunta à parte sem interromper o trabalho',
	'agentConversationComposer.agentCommand.changelog': 'Ver as novidades do {agent}',
	'agentConversationComposer.agentCommand.customizations':
		'Perguntar como personalizar o {agent}: competências, regras, plugins e hooks',
	'agentConversationComposer.agentCommand.config': 'Abrir as definições do {agent}',
	'agentConversationComposer.attachment.noSpace':
		'o computador onde o {agent} está em execução não tem espaço',
	'agentConversationComposer.attachment.unreached':
		'não chegou ao computador onde o {agent} está em execução',
	'agentConversationComposer.attachment.unreadable':
		'não é possível lê-lo; uma pasta não pode ser adicionada desta forma',
	'agentConversationComposer.command.afterCommand':
		'{command} tem de esperar que o comando em execução termine',
	'agentConversationComposer.command.copy': 'Copiar a última resposta do {agent}',
	'agentConversationComposer.command.copied': 'Última resposta copiada',
	'agentConversationComposer.command.copyNothing': 'Ainda não há resposta para copiar',
	'agentConversationComposer.command.compactNothing': 'Ainda não há nada para compactar',
	'agentConversationComposer.command.copyFailed': 'Não foi possível copiá-la',
	'agentConversationComposer.agentCommand.credits': 'Ver os seus créditos de IA',
	'agentConversationComposer.agentCommand.diff': 'Ver alterações sem commit, também por turno',
	'agentConversationComposer.agentCommand.effort': 'Escolher quanto o {agent} pensa',
	'agentConversationComposer.agentCommand.goal':
		'Continuar até um objetivo estar totalmente concluído',
	'agentConversationComposer.agentCommand.grillMe':
		'O {agent} faz-lhe perguntas até o plano ficar claro',
	'agentConversationComposer.agentCommand.guide':
		'Perguntar sobre o próprio {agent}: modelos, planos e limites',
	'agentConversationComposer.agentCommand.hooks':
		'Executar os seus comandos quando o {agent} faz algo',
	'agentConversationComposer.agentCommand.learn':
		'Transformar o que resultou, ou o que corrigiu, em competências e regras',
	'agentConversationComposer.agentCommand.mcp': 'Ver e reiniciar servidores MCP',
	'agentConversationComposer.agentCommand.permissions':
		'Escolher o que o {agent} pode fazer sem perguntar',
	'agentConversationComposer.agentCommand.plan': 'Planear com cuidado antes de começar algo',
	'agentConversationComposer.agentCommand.plugin': 'Procurar, instalar e desativar plugins',
	'agentConversationComposer.agentCommand.projects': 'Criar e editar projetos',
	'agentConversationComposer.agentCommand.rename': 'Mudar o nome desta conversa',
	'agentConversationComposer.agentCommand.rewind': 'Voltar a uma mensagem anterior',
	'agentConversationComposer.agentCommand.runWorkflow':
		'Executar um fluxo de trabalho com muitos agentes',
	'agentConversationComposer.agentCommand.schedule':
		'Pedir ao {agent} que faça algo de forma agendada, ou uma única vez mais tarde',
	'agentConversationComposer.agentCommand.skills': 'Ver as competências que o {agent} pode usar',
	'agentConversationComposer.agentCommand.swarm':
		'Pôr vários agentes a trabalhar numa tarefa ao mesmo tempo; gasta muita quota',
	'agentConversationComposer.agentCommand.tasks': 'Ver as tarefas em segundo plano do {agent}',
	'agentConversationComposer.command.noFiles':
		'Um comando não aceita ficheiros. Remova-os primeiro.',
	'agentConversationComposer.command.noQuotes':
		'Um comando não aceita citações. Remova-as primeiro.',
	'agentConversationComposer.command.runs':
		'É executado como comando. O {agent} não vê o resultado.',
	'agentConversationComposer.placeholder.afterCommand': 'Enviar depois do comando…',
	'agentConversationComposer.queue.afterCommand': 'Depois do comando',
	'agentConversationComposer.reopen.noEffect': 'o {agent} não arrancou',
	'agentConversationComposer.reopen.notReady':
		'O local onde estava em execução ainda não está pronto. Tente novamente dentro de momentos.',
	'agentConversationComposer.reopen.occupied':
		'Há outro programa em execução onde ele estava. Tente novamente quando esse terminar.',
	'agentConversationComposer.reopen.textWaits':
		'Há texto por executar onde ele estava. Mude para «Terminal» e execute-o ou apague-o primeiro.',
	'agentConversationComposer.reopen.unsupported':
		'Não é possível voltar a abri-lo aqui. Inicie uma conversa num novo separador e escolha aí «Abrir uma conversa anterior».',
	'agentConversationComposer.send.afterCommand': 'Enviar depois do comando',
	'agentConversationComposer.start.agent': 'Agente',
	'agentConversationComposer.start.folder': 'Pasta',
	'agentConversationComposer.start.lastShown': 'O que o {agent} mostrou antes de parar',
	'agentConversationComposer.start.newWorktree': 'Nova árvore de trabalho',
	'agentConversationComposer.start.notChanged': 'As opções de arranque não mudaram',
	'agentConversationComposer.start.starting': 'A iniciar o {agent}…',
	'agentConversationComposer.start.taking': 'A entregar a sua mensagem ao {agent}…',
	'agentConversationComposer.start.terminalShown': 'O que o terminal mostrou',
	'agentConversationComposer.start.terminalWaits':
		'O {agent} ainda não arrancou. O terminal pode estar à espera da sua resposta.',
	'agentConversationComposer.start.toTerminal': 'Mudar para Terminal',
	'agentConversationComposer.start.workspaceFolder': 'Pasta do espaço de trabalho',
	'agentConversationComposer.answerFirst': 'Responda primeiro à pergunta acima',
	'agentConversationComposer.attachment.blocks':
		'Não foi possível adicionar um ficheiro: remova-o ou tente novamente',
	'agentConversationComposer.attachment.failed': 'Não foi possível adicionar',
	'agentConversationComposer.attachment.list': 'Ficheiros para a próxima mensagem',
	'agentConversationComposer.attachment.noFiles':
		'{name} não foi adicionado: o {agent} não aceita ficheiros',
	'agentConversationComposer.attachment.noImages':
		'{name} não foi adicionado: o {agent} não aceita imagens',
	'agentConversationComposer.attachment.reading': 'A adicionar {name}, {share, number, percent}',
	'agentConversationComposer.attachment.refused':
		'{name} não foi adicionado: o {agent} não o aceitou',
	'agentConversationComposer.attachment.refusedReason': '{name} não foi adicionado: {reason}',
	'agentConversationComposer.attachment.remove': 'Remover {name}',
	'agentConversationComposer.attachment.removeShort': 'Remover',
	'agentConversationComposer.attachment.tooLarge':
		'{name} não foi adicionado: tem {size} e o {agent} aceita até {limit}',
	'agentConversationComposer.attachment.waiting': 'Envia quando os ficheiros forem adicionados',
	'agentConversationComposer.autoAllow.failed': 'Não foi possível alterar «Permitir confirmações»',
	'agentConversationComposer.autoAllow.on': 'Permissão automática',
	'agentConversationComposer.backToMain': 'Voltar à conversa principal',
	'agentConversationComposer.background.command': 'Comando',
	'agentConversationComposer.background.commands':
		'{count, plural, one {# comando em execução} other {# comandos em execução}}',
	'agentConversationComposer.background.label': 'Tarefas em segundo plano',
	'agentConversationComposer.background.monitor': 'Monitorização',
	'agentConversationComposer.background.nextFire': 'Próxima execução: {time}',
	'agentConversationComposer.background.open': 'Abrir conversa',
	'agentConversationComposer.background.output': 'Saída',
	'agentConversationComposer.background.outputFailed':
		'Não foi possível mostrar a saída de {title}',
	'agentConversationComposer.background.started': 'Ir para onde começou',
	'agentConversationComposer.background.schedule': 'Agendamento',
	'agentConversationComposer.background.stopFailed': 'Não foi possível parar {title}',
	'agentConversationComposer.background.subagent': 'Subagente',
	'agentConversationComposer.background.subagents':
		'{count, plural, one {# subagente em execução} other {# subagentes em execução}}',
	'agentConversationComposer.background.summary':
		'{count, plural, one {# tarefa em execução em segundo plano} other {# tarefas em execução em segundo plano}}',
	'agentConversationComposer.background.unknown': 'Estado desconhecido',
	'agentConversationComposer.background.waiting': 'A aguardar',
	'agentConversationComposer.discardAndSend': 'Descartar e enviar',
	'agentConversationComposer.discardUnsure':
		'Não é certo que tenha sido descartado, por isso a sua mensagem não foi enviada',
	'agentConversationComposer.collaboration.defaultDescription': 'Começa logo a trabalhar',
	'agentConversationComposer.collaboration.planDescription':
		'Faz primeiro um plano e começa quando concordar',
	'agentConversationComposer.command.compact': 'Pedir ao {agent} que compacte a conversa até agora',
	'agentConversationComposer.command.afterTurn': '{command} tem de esperar que este turno termine',
	'agentConversationComposer.command.context': 'Ver quanto contexto está a ser usado',
	'agentConversationComposer.command.earlier': 'Abrir uma conversa anterior',
	'agentConversationComposer.command.fork': 'Continuar numa cópia desta conversa',
	'agentConversationComposer.command.fresh': 'Iniciar uma nova conversa',
	'agentConversationComposer.command.group.agent': 'Outros comandos do {agent}',
	'agentConversationComposer.command.group.conversation': 'Conversa',
	'agentConversationComposer.command.group.model': 'Modelo e modo',
	'agentConversationComposer.command.group.recent': 'Usados recentemente',
	'agentConversationComposer.command.group.skill': 'Competências',
	'agentConversationComposer.command.group.view': 'Ver',
	'agentConversationComposer.command.group.yours': 'Os seus comandos',
	'agentConversationComposer.command.help': 'Listar os comandos',
	'agentConversationComposer.command.model': 'Abrir o menu de modelos',
	'agentConversationComposer.command.needs': '{command} precisa de {argument} a seguir',
	'agentConversationComposer.command.notHere': '{command} não pode ser usado numa conversa',
	'agentConversationComposer.command.open': 'Abrir um ficheiro',
	'agentConversationComposer.command.openArgument': "'<ficheiro>'",
	'agentConversationComposer.command.usage': 'Abrir detalhes de utilização',
	'agentConversationComposer.compact.failed': 'As mensagens anteriores não foram compactadas',
	'agentConversationComposer.compact.nothing': 'pode ainda não haver nada para compactar',
	'agentConversationComposer.control.collaboration': 'Colaboração',
	'agentConversationComposer.control.agentDefaultModeName': 'Modo predefinido',
	'agentConversationComposer.control.agentDefaultModelName': 'Modelo predefinido',
	'agentConversationComposer.control.agentDefaultMode': 'O modo definido no {agent}',
	'agentConversationComposer.control.agentDefaultModel': 'O modelo definido no {agent}',
	'agentConversationComposer.control.custom': 'Personalizado',
	'agentConversationComposer.control.effort': 'Esforço',
	'agentConversationComposer.control.failed': 'Não mudou para {value}',
	'agentConversationComposer.control.label': '{group}: {value}',
	'agentConversationComposer.control.locked': 'Pode mudar depois deste turno',
	'agentConversationComposer.control.mode': 'Modo',
	'agentConversationComposer.control.model': 'Modelo',
	'agentConversationComposer.control.modelEffort': '{model} · {effort}',
	'agentConversationComposer.control.more': 'Mais',
	'agentConversationComposer.control.noValues':
		'O {agent} não apresenta valores para escolher aqui',
	'agentConversationComposer.control.permissions': 'Permissões',
	'agentConversationComposer.control.stopped': 'Não mudou para {value}; ficou em {stopped}',
	'agentConversationComposer.control.stoppedFreer':
		'Não mudou para {value}; ficou em {stopped}, que lhe pergunta menos do que antes',
	'agentConversationComposer.control.switching': 'A mudar…',
	'agentConversationComposer.dealWithAbove': 'Trate primeiro do passo acima',
	'agentConversationComposer.disabled.disconnected': 'Ligação ao {agent} perdida',
	'agentConversationComposer.disabled.ended': 'O {agent} encerrou',
	'agentConversationComposer.disabled.replay': 'Não é possível enviar mensagens numa reprodução',
	'agentConversationComposer.disabled.subagent':
		'Este subagente só aceita mensagens do agente principal',
	'agentConversationComposer.dismiss': 'Dispensar',
	'agentConversationComposer.divider.effort': 'Esforço alterado para {value}',
	'agentConversationComposer.divider.join': '{before} · {after}',
	'agentConversationComposer.divider.mode': 'Modo alterado para {value}',
	'agentConversationComposer.divider.model': 'Modelo alterado para {value}',
	'agentConversationComposer.draftKept': 'A sua mensagem está guardada: «{text}»',
	'agentConversationComposer.draftKept.pieces': 'O que adicionou à mensagem está guardado',
	'agentConversationComposer.effort.default': 'Predefinido',
	'agentConversationComposer.effort.defaultDescription':
		'Tanto quanto o modelo pensa por si próprio',
	'agentConversationComposer.effort.high': 'Alto',
	'agentConversationComposer.effort.highDescription':
		'Pensa mais tempo; para problemas mais difíceis',
	'agentConversationComposer.effort.low': 'Baixo',
	'agentConversationComposer.effort.lowDescription':
		'Pensa pouco e responde depressa; para alterações simples',
	'agentConversationComposer.effort.max': 'Máximo',
	'agentConversationComposer.effort.maxDescription': 'Pensa o tempo que for preciso; o mais lento',
	'agentConversationComposer.effort.medium': 'Médio',
	'agentConversationComposer.effort.mediumDescription':
		'Equilibra rapidez e profundidade; para a maioria das tarefas',
	'agentConversationComposer.effort.minimal': 'Mínimo',
	'agentConversationComposer.effort.minimalDescription': 'Quase não pensa; o mais rápido',
	'agentConversationComposer.effort.none': 'Nenhum',
	'agentConversationComposer.effort.noneDescription': 'Responde sem pensar primeiro',
	'agentConversationComposer.effort.xhigh': 'Muito alto',
	'agentConversationComposer.effort.xhighDescription':
		'Pensa muito mais tempo; para os problemas mais difíceis',
	'agentConversationComposer.exit.armed': 'Prima {keys} novamente para sair do {agent}',
	'agentConversationComposer.exit.notTyped': '{keys} não chegou ao {agent}',
	'agentConversationComposer.input.label': 'Mensagem para o {agent}',
	'agentConversationComposer.mode.acceptEdits': 'Aceitar edições',
	'agentConversationComposer.mode.acceptEditsDescription':
		'Edita ficheiros sem perguntar; continua a perguntar antes de executar comandos',
	'agentConversationComposer.mode.acceptEditsRestDescription':
		'Edita ficheiros sem perguntar; a definição de permissões do {agent} decide o resto',
	'agentConversationComposer.mode.asksFirst': 'Perguntar primeiro',
	'agentConversationComposer.mode.asksNothing': 'Nada lhe é perguntado primeiro',
	'agentConversationComposer.mode.auto': 'Auto',
	'agentConversationComposer.mode.autoDescription':
		'Decide por si próprio; só pergunta quando há algum risco',
	'agentConversationComposer.mode.bypassPermissions': 'Ignorar todas as confirmações',
	'agentConversationComposer.mode.default': 'Predefinido',
	'agentConversationComposer.mode.defaultDescription':
		'Pergunta antes de editar ficheiros ou executar comandos',
	'agentConversationComposer.mode.defaultOwnDescription':
		'A definição de permissões do {agent} decide quando pergunta',
	'agentConversationComposer.mode.fullAccess': 'Acesso total',
	'agentConversationComposer.mode.fullAccessDescription':
		'Nada lhe é perguntado primeiro e não há sandbox',
	'agentConversationComposer.mode.notOffered': 'O {agent} não disponibiliza este modo aqui',
	'agentConversationComposer.mode.plan': 'Plano',
	'agentConversationComposer.mode.planDescription':
		'Investiga e escreve um plano antes de fazer alterações',
	'agentConversationComposer.mode.readOnly': 'Só de leitura',
	'agentConversationComposer.mode.readOnlyDescription':
		'Só pode consultar; pergunta antes de editar ficheiros ou executar comandos',
	'agentConversationComposer.mode.sandboxAutoDescription': 'Trabalha autonomamente numa sandbox',
	'agentConversationComposer.mode.workspaceAutoDescription':
		'Trabalha no espaço de trabalho sem perguntar; pergunta antes de sair dele ou de aceder à Internet',
	'agentConversationComposer.modelList.closeFailed': 'A lista de modelos não fechou',
	'agentConversationComposer.modelList.openFailed': 'Não foi possível abrir a lista de modelos',
	'agentConversationComposer.modelList.opening': 'A ler os modelos…',
	'agentConversationComposer.modelList.search': 'Pesquisar modelos',
	'agentConversationComposer.modelList.noMatch': 'Nenhum modelo corresponde',
	'agentConversationComposer.modelList.cut': 'O {agent} tem mais modelos do que os listados aqui',
	'agentConversationComposer.notDiscarded': 'Não foi possível descartá-lo',
	'agentConversationComposer.notSent': 'Não enviada; a sua mensagem voltou à caixa',
	'agentConversationComposer.handedBack': 'O texto que não foi enviado voltou à caixa',
	'agentConversationComposer.option.afterTurn': 'Depois deste turno',
	'agentConversationComposer.option.fromNextMessage':
		'Vale a partir da sua próxima mensagem; este turno continua como antes',
	'agentConversationComposer.pasted.characters':
		'Texto colado · {count, plural, one {# carácter} other {# caracteres}}',
	'agentConversationComposer.pasted.lines':
		'Texto colado · {lines, plural, one {# linha} other {# linhas}}',
	'agentConversationComposer.pasted.list': 'Texto colado',
	'agentConversationComposer.pasted.remove': 'Remover o texto colado',
	'agentConversationComposer.placeholder.afterTurn':
		'Pôr uma mensagem em fila para depois deste turno…',
	'agentConversationComposer.placeholder.idle': 'Mensagem para o {agent}',
	'agentConversationComposer.placeholder.intoTurn': 'Acrescentar a este turno…',
	'agentConversationComposer.placeholder.stopAndSend': 'Parar este turno e enviar…',
	'agentConversationComposer.putBack': 'Repor na caixa',
	'agentConversationComposer.queue.afterTurn': 'Depois deste turno',
	'agentConversationComposer.queue.edit': 'Editar',
	'agentConversationComposer.queue.editBlocked':
		'Limpe a caixa de texto para editar uma mensagem em fila',
	'agentConversationComposer.queue.editFailed': 'Não foi possível recuperar a mensagem em fila',
	'agentConversationComposer.queue.intoTurn': 'Durante este turno',
	'agentConversationComposer.queue.label': 'Mensagens em fila',
	'agentConversationComposer.queue.remove': 'Remover',
	'agentConversationComposer.queue.removeFailed': 'Não foi possível remover a mensagem em fila',
	'agentConversationComposer.queue.removing': 'A remover…',
	'agentConversationComposer.queue.sendNow': 'Enviar agora',
	'agentConversationComposer.queue.sendNowFailed':
		'Não foi possível enviar agora a mensagem em fila',
	'agentConversationComposer.queue.summary': '{count, plural, one {# em fila} other {# em fila}}',
	'agentConversationComposer.queue.taking': 'A recuperar…',
	'agentConversationComposer.queuedInstead': 'Em vez disso, ficou em fila para depois deste turno',
	'agentConversationComposer.quote.list': 'Citações',
	'agentConversationComposer.quote.remove': 'Remover a citação',
	'agentConversationComposer.refused.agentGone': 'o {agent} encerrou',
	'agentConversationComposer.refused.busy': 'a ação anterior ainda está em curso',
	'agentConversationComposer.refused.draftPresent':
		'um texto longo anterior nunca foi enviado e só se consegue ler uma parte dele aqui',
	'agentConversationComposer.refused.noEffect': 'o {agent} não respondeu',
	'agentConversationComposer.refused.notDelivered': 'não chegou ao {agent}',
	'agentConversationComposer.refused.personTyped':
		'outra escrita chegou ao {agent} ao mesmo tempo, por isso parou',
	'agentConversationComposer.refused.stateChanged':
		'o {agent} tinha acabado de avançar; tente novamente',
	'agentConversationComposer.refused.terminalChanged': 'o {agent} aqui mudou',
	'agentConversationComposer.refused.terminalTooOld':
		'o terminal do {agent} ainda usa um Orchbee mais antigo; reinicie esse terminal para o usar aqui',
	'agentConversationComposer.refused.tooLong':
		'tem mais de 128 KB, demasiado para enviar de uma vez; envie em partes',
	'agentConversationComposer.refused.turnRunning':
		'o {agent} ainda está a trabalhar, por isso tente novamente quando terminar',
	'agentConversationComposer.refused.unknownCommand': 'o {agent} não tem esse comando',
	'agentConversationComposer.refused.unknownScreen':
		'o Orchbee não conseguiu ler o que o {agent} mostra agora',
	'agentConversationComposer.refused.unreachable': 'o Orchbee não conseguiu contactar o {agent}',
	'agentConversationComposer.refused.unsendable': 'tem caracteres que o {agent} não aceita',
	'agentConversationComposer.refused.unsupported': 'o {agent} não disponibiliza isto neste momento',
	'agentConversationComposer.send': 'Enviar',
	'agentConversationComposer.send.afterTurn': 'Enviar depois deste turno',
	'agentConversationComposer.send.intoTurn': 'Enviar já neste turno',
	'agentConversationComposer.send.otherWays': 'Outras formas de enviar',
	'agentConversationComposer.send.stopAndSend': 'Parar e depois enviar',
	'agentConversationComposer.sending': 'A enviar…',
	'agentConversationComposer.shortcut.focusRequest': 'Ir para o que está à sua espera',
	'agentConversationComposer.shortcut.interrupt': 'Interromper o agente ou sair dele',
	'agentConversationComposer.shortcut.sendOtherWay': 'Enviar da outra forma',
	'agentConversationComposer.shortcut.stop': 'Parar o agente',
	'agentConversationComposer.stop': 'Parar',
	'agentConversationComposer.stop.failed': 'Não foi possível parar o {agent}',
	'agentConversationComposer.stop.noResponse': 'O {agent} não está a reagir a «Parar»',
	'agentConversationComposer.stop.queueKept':
		'Parado; {count, plural, one {# mensagem em fila não foi enviada} other {# mensagens em fila não foram enviadas}}',
	'agentConversationComposer.stop.waiting': 'Deixar de esperar. O comando continua em execução.',
	'agentConversationComposer.stopping': 'A parar…',
	'agentConversationComposer.suggestion.commands': 'Comandos',
	'agentConversationComposer.suggestion.files': 'Ficheiros a mencionar',
	'agentConversationComposer.suggestion.looking': 'A procurar…',
	'agentConversationComposer.suggestion.more': 'Ainda a procurar…',
	'agentConversationComposer.suggestion.noCommands': 'Nenhum comando corresponde',
	'agentConversationComposer.suggestion.noFiles': 'Nenhum ficheiro corresponde',
	'agentConversationComposer.tryAgain': 'Tentar novamente',
	'agentConversationComposer.unsure': 'Não é certo que tenha sido enviada',
	'agentConversationComposer.usage.compactNow': 'Compactar agora',
	'agentConversationComposer.usage.compacted':
		'Volta a mostrar o valor usado após a próxima resposta',
	'agentConversationComposer.usage.compactsAt':
		'Aos {at} tokens, o {agent} compacta sozinho as mensagens anteriores',
	'agentConversationComposer.usage.compactsNext':
		'A seguir, o {agent} compacta as mensagens anteriores',
	'agentConversationComposer.usage.compactsWhenFull':
		'Quando estiver quase cheio, o {agent} compacta sozinho as mensagens anteriores',
	'agentConversationComposer.usage.context': 'Contexto',
	'agentConversationComposer.usage.contextChip': 'Contexto {used}',
	'agentConversationComposer.usage.contextCompacted': 'Contexto acabado de compactar',
	'agentConversationComposer.usage.contextDetails': 'Ver o que o preenche',
	'agentConversationComposer.usage.contextFill':
		'Contexto: {share, number, percent} usado, restam {left}',
	'agentConversationComposer.usage.contextTaken': 'Contexto: {used} usados',
	'agentConversationComposer.usage.cost': 'Custo: {cost}',
	'agentConversationComposer.usage.duration': 'Tempo: {duration}',
	'agentConversationComposer.usage.label': 'Detalhes de utilização',
	'agentConversationComposer.usage.left': 'restam {left}',
	'agentConversationComposer.usage.quotaChip':
		'Utilização {share, number, percent}, reposição: {time}',
	'agentConversationComposer.usage.quotaChipNoReset': 'Utilização {share, number, percent}',
	'agentConversationComposer.usage.used': '{used} usados',
	'agentConversationComposer.waitForTurn': 'Pode enviar quando este turno terminar',
	'agentConversationComposer.waitForStep': 'Aguarde pelo passo acima',
	'agentConversationComposer.withReason': '{text}: {reason}',
} as const satisfies Readonly<Partial<Record<AgentConversationComposerMessageId, string>>>;
