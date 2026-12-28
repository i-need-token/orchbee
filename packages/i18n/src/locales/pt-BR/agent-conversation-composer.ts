import type { AgentConversationComposerMessageId } from '../en-US';

export const ptBRAgentConversationComposerMessages = {
	'agentConversationComposer.add': 'Adicionar à mensagem',
	'agentConversationComposer.add.files': 'Adicionar arquivos…',
	'agentConversationComposer.add.images': 'Adicionar imagens…',
	'agentConversationComposer.add.imagesOrFiles': 'Adicionar imagens ou arquivos…',
	'agentConversationComposer.add.mention': 'Referenciar um arquivo da pasta',
	'agentConversationComposer.agentCommand.addDir': 'Adicionar outra pasta para {agent} trabalhar',
	'agentConversationComposer.agentCommand.agents': 'Ver subagentes e seus agentes personalizados',
	'agentConversationComposer.agentCommand.argument.folder': "'<pasta>'",
	'agentConversationComposer.agentCommand.argument.asked': '[pergunta]',
	'agentConversationComposer.agentCommand.argument.instruction': '[o que fazer]',
	'agentConversationComposer.agentCommand.argument.level': "'<nível>'",
	'agentConversationComposer.agentCommand.argument.name': "'<nome>'",
	'agentConversationComposer.agentCommand.argument.question': "'<pergunta>'",
	'agentConversationComposer.agentCommand.artifact':
		'Revisar os planos e outros documentos de {agent}',
	'agentConversationComposer.agentCommand.browser':
		'Pedir a um agente de navegador que faça algo na web',
	'agentConversationComposer.agentCommand.btw':
		'Fazer uma pergunta paralela sem interromper o trabalho',
	'agentConversationComposer.agentCommand.changelog': 'Ver as novidades de {agent}',
	'agentConversationComposer.agentCommand.customizations':
		'Perguntar como personalizar {agent}: skills, regras, plugins e hooks',
	'agentConversationComposer.agentCommand.config': 'Abrir as configurações de {agent}',
	'agentConversationComposer.attachment.noSpace':
		'o computador onde {agent} é executado está sem espaço',
	'agentConversationComposer.attachment.unreached':
		'não chegou ao computador onde {agent} é executado',
	'agentConversationComposer.attachment.unreadable':
		'não é possível lê-lo; uma pasta não pode ser adicionada assim',
	'agentConversationComposer.command.afterCommand':
		'{command} precisa esperar o comando em execução terminar',
	'agentConversationComposer.command.copy': 'Copiar a última resposta de {agent}',
	'agentConversationComposer.command.copied': 'Última resposta copiada',
	'agentConversationComposer.command.copyNothing': 'Ainda não há resposta para copiar',
	'agentConversationComposer.command.compactNothing': 'Ainda não há nada para compactar',
	'agentConversationComposer.command.copyFailed': 'Não foi possível copiar',
	'agentConversationComposer.agentCommand.credits': 'Ver seus créditos de IA',
	'agentConversationComposer.agentCommand.diff': 'Ver alterações sem commit, também por turno',
	'agentConversationComposer.agentCommand.effort': 'Escolher quanto {agent} pensa',
	'agentConversationComposer.agentCommand.goal':
		'Continuar até um objetivo estar totalmente concluído',
	'agentConversationComposer.agentCommand.grillMe':
		'Pedir que {agent} faça perguntas a você até o plano ficar claro',
	'agentConversationComposer.agentCommand.guide':
		'Perguntar sobre {agent}: modelos, planos e limites',
	'agentConversationComposer.agentCommand.hooks':
		'Executar seus próprios comandos quando {agent} fizer algo',
	'agentConversationComposer.agentCommand.learn':
		'Transformar o que deu certo, ou o que você corrigiu, em skills e regras',
	'agentConversationComposer.agentCommand.mcp': 'Ver e reiniciar servidores MCP',
	'agentConversationComposer.agentCommand.permissions':
		'Escolher o que {agent} pode fazer sem perguntar',
	'agentConversationComposer.agentCommand.plan': 'Planejar com cuidado antes de começar algo',
	'agentConversationComposer.agentCommand.plugin': 'Encontrar, instalar e desativar plugins',
	'agentConversationComposer.agentCommand.projects': 'Criar e editar projetos',
	'agentConversationComposer.agentCommand.rename': 'Renomear esta conversa',
	'agentConversationComposer.agentCommand.rewind': 'Voltar a uma mensagem anterior',
	'agentConversationComposer.agentCommand.runWorkflow':
		'Executar um fluxo de trabalho com vários agentes',
	'agentConversationComposer.agentCommand.schedule':
		'Agendar algo para {agent}, repetido ou uma única vez',
	'agentConversationComposer.agentCommand.skills': 'Ver as skills que {agent} pode usar',
	'agentConversationComposer.agentCommand.swarm':
		'Colocar vários agentes na mesma tarefa ao mesmo tempo; consome muita cota',
	'agentConversationComposer.agentCommand.tasks': 'Ver as tarefas em segundo plano de {agent}',
	'agentConversationComposer.command.noFiles':
		'Um comando não aceita arquivos. Remova-os primeiro.',
	'agentConversationComposer.command.noQuotes':
		'Um comando não aceita citações. Remova-as primeiro.',
	'agentConversationComposer.command.runs': 'Executado como comando. {agent} não vê o resultado.',
	'agentConversationComposer.placeholder.afterCommand': 'Enviar depois do comando…',
	'agentConversationComposer.queue.afterCommand': 'Depois do comando',
	'agentConversationComposer.reopen.noEffect': '{agent} não iniciou',
	'agentConversationComposer.reopen.notReady':
		'O lugar onde ele rodava ainda não está pronto. Tente novamente em instantes.',
	'agentConversationComposer.reopen.occupied':
		'Há outro programa em execução onde ele rodava. Tente novamente quando esse programa terminar.',
	'agentConversationComposer.reopen.textWaits':
		'Há um texto esperando onde ele rodava. Mude para “Terminal” e execute ou apague o texto primeiro.',
	'agentConversationComposer.reopen.unsupported':
		'Não é possível reabri-lo aqui. Inicie uma conversa em uma nova aba e escolha “Abrir uma conversa anterior” lá.',
	'agentConversationComposer.send.afterCommand': 'Enviar depois do comando',
	'agentConversationComposer.start.agent': 'Agente',
	'agentConversationComposer.start.folder': 'Pasta',
	'agentConversationComposer.start.lastShown': 'O que {agent} mostrou antes de parar',
	'agentConversationComposer.start.newWorktree': 'Nova Árvore de Trabalho',
	'agentConversationComposer.start.notChanged': 'A escolha inicial não mudou',
	'agentConversationComposer.start.starting': 'Iniciando {agent}…',
	'agentConversationComposer.start.taking': 'Entregando sua mensagem a {agent}…',
	'agentConversationComposer.start.terminalShown': 'O que o terminal mostrou',
	'agentConversationComposer.start.terminalWaits':
		'{agent} ainda não iniciou. O terminal pode estar esperando sua resposta.',
	'agentConversationComposer.start.toTerminal': 'Mudar para o Terminal',
	'agentConversationComposer.start.workspaceFolder': 'Pasta do espaço de trabalho',
	'agentConversationComposer.answerFirst': 'Primeiro responda à pergunta acima',
	'agentConversationComposer.attachment.blocks':
		'Um arquivo não pôde ser adicionado: remova-o ou tente novamente',
	'agentConversationComposer.attachment.failed': 'Não foi possível adicionar',
	'agentConversationComposer.attachment.list': 'Arquivos para a próxima mensagem',
	'agentConversationComposer.attachment.noFiles':
		'{name} não foi adicionado: {agent} não aceita arquivos',
	'agentConversationComposer.attachment.noImages':
		'{name} não foi adicionado: {agent} não aceita imagens',
	'agentConversationComposer.attachment.reading': 'Adicionando {name}, {share, number, percent}',
	'agentConversationComposer.attachment.refused':
		'{name} não foi adicionado: {agent} não o aceitou',
	'agentConversationComposer.attachment.refusedReason': '{name} não foi adicionado: {reason}',
	'agentConversationComposer.attachment.remove': 'Remover {name}',
	'agentConversationComposer.attachment.removeShort': 'Remover',
	'agentConversationComposer.attachment.tooLarge':
		'{name} não foi adicionado: tem {size}, e {agent} aceita até {limit}',
	'agentConversationComposer.attachment.waiting':
		'Será enviada quando os arquivos forem adicionados',
	'agentConversationComposer.autoAllow.failed': 'Não foi possível alterar a permissão automática',
	'agentConversationComposer.autoAllow.on': 'Permissão automática',
	'agentConversationComposer.backToMain': 'Voltar à conversa principal',
	'agentConversationComposer.background.command': 'Comando',
	'agentConversationComposer.background.commands':
		'{count, plural, one {# comando em execução} other {# comandos em execução}}',
	'agentConversationComposer.background.label': 'Tarefas em segundo plano',
	'agentConversationComposer.background.monitor': 'Monitor',
	'agentConversationComposer.background.nextFire': 'Próxima: {time}',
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
		'{count, plural, one {# tarefa em segundo plano em execução} other {# tarefas em segundo plano em execução}}',
	'agentConversationComposer.background.unknown': 'Status desconhecido',
	'agentConversationComposer.background.waiting': 'Aguardando',
	'agentConversationComposer.discardAndSend': 'Descartar e enviar',
	'agentConversationComposer.discardUnsure':
		'Não há certeza de que foi descartado, por isso sua mensagem não foi enviada',
	'agentConversationComposer.collaboration.defaultDescription': 'Começa a trabalhar direto',
	'agentConversationComposer.collaboration.planDescription':
		'Faz um plano primeiro e começa quando você concordar',
	'agentConversationComposer.command.compact': 'Pedir que {agent} compacte a conversa até aqui',
	'agentConversationComposer.command.afterTurn': '{command} precisa esperar este turno terminar',
	'agentConversationComposer.command.context': 'Ver quanto contexto está em uso',
	'agentConversationComposer.command.earlier': 'Abrir uma conversa anterior',
	'agentConversationComposer.command.fork': 'Continuar em uma cópia desta conversa',
	'agentConversationComposer.command.fresh': 'Iniciar uma nova conversa',
	'agentConversationComposer.command.group.agent': 'Outros comandos de {agent}',
	'agentConversationComposer.command.group.conversation': 'Conversa',
	'agentConversationComposer.command.group.model': 'Modelo e modo',
	'agentConversationComposer.command.group.recent': 'Usados recentemente',
	'agentConversationComposer.command.group.skill': 'Skills',
	'agentConversationComposer.command.group.view': 'Ver',
	'agentConversationComposer.command.group.yours': 'Seus comandos',
	'agentConversationComposer.command.help': 'Listar os comandos',
	'agentConversationComposer.command.model': 'Abrir o menu de modelos',
	'agentConversationComposer.command.needs': '{command} precisa de {argument} em seguida',
	'agentConversationComposer.command.notHere': '{command} não pode ser usado em uma conversa',
	'agentConversationComposer.command.open': 'Abrir um arquivo',
	'agentConversationComposer.command.openArgument': "'<arquivo>'",
	'agentConversationComposer.command.usage': 'Abrir detalhes de uso',
	'agentConversationComposer.compact.failed': 'As mensagens anteriores não foram compactadas',
	'agentConversationComposer.compact.nothing': 'talvez ainda não haja nada para compactar',
	'agentConversationComposer.control.collaboration': 'Colaboração',
	'agentConversationComposer.control.agentDefaultModeName': 'Modo padrão',
	'agentConversationComposer.control.agentDefaultModelName': 'Modelo padrão',
	'agentConversationComposer.control.agentDefaultMode': 'O modo configurado em {agent}',
	'agentConversationComposer.control.agentDefaultModel': 'O modelo configurado em {agent}',
	'agentConversationComposer.control.custom': 'Personalizado',
	'agentConversationComposer.control.effort': 'Esforço',
	'agentConversationComposer.control.failed': 'Não mudou para {value}',
	'agentConversationComposer.control.label': '{group}: {value}',
	'agentConversationComposer.control.locked': 'Pode mudar depois deste turno',
	'agentConversationComposer.control.mode': 'Modo',
	'agentConversationComposer.control.model': 'Modelo',
	'agentConversationComposer.control.modelEffort': '{model} · {effort}',
	'agentConversationComposer.control.more': 'Mais',
	'agentConversationComposer.control.noValues': '{agent} não lista valores para escolher aqui',
	'agentConversationComposer.control.permissions': 'Permissões',
	'agentConversationComposer.control.stopped': 'Não mudou para {value}; parou em {stopped}',
	'agentConversationComposer.control.stoppedFreer':
		'Não mudou para {value}; parou em {stopped}, que pergunta menos a você do que antes',
	'agentConversationComposer.control.switching': 'Mudando…',
	'agentConversationComposer.dealWithAbove': 'Primeiro resolva a etapa acima',
	'agentConversationComposer.disabled.disconnected': 'Sem conexão com {agent}',
	'agentConversationComposer.disabled.ended': '{agent} foi encerrado',
	'agentConversationComposer.disabled.replay': 'Não é possível enviar mensagens em uma reprodução',
	'agentConversationComposer.disabled.subagent':
		'Este subagente só recebe mensagens do agente principal',
	'agentConversationComposer.dismiss': 'Dispensar',
	'agentConversationComposer.divider.effort': 'Esforço alterado para {value}',
	'agentConversationComposer.divider.join': '{before} · {after}',
	'agentConversationComposer.divider.mode': 'Modo alterado para {value}',
	'agentConversationComposer.divider.model': 'Modelo alterado para {value}',
	'agentConversationComposer.draftKept': 'Sua mensagem foi mantida: “{text}”',
	'agentConversationComposer.draftKept.pieces': 'O que você adicionou à mensagem foi mantido',
	'agentConversationComposer.effort.default': 'Padrão',
	'agentConversationComposer.effort.defaultDescription':
		'O quanto o modelo pensa por conta própria',
	'agentConversationComposer.effort.high': 'Alto',
	'agentConversationComposer.effort.highDescription':
		'Pensa por mais tempo; para problemas mais difíceis',
	'agentConversationComposer.effort.low': 'Baixo',
	'agentConversationComposer.effort.lowDescription':
		'Pensa pouco e responde rápido; para alterações simples',
	'agentConversationComposer.effort.max': 'Máximo',
	'agentConversationComposer.effort.maxDescription': 'Pensa pelo tempo que precisar; o mais lento',
	'agentConversationComposer.effort.medium': 'Médio',
	'agentConversationComposer.effort.mediumDescription':
		'Equilibra velocidade e profundidade; para a maioria das tarefas',
	'agentConversationComposer.effort.minimal': 'Mínimo',
	'agentConversationComposer.effort.minimalDescription': 'Quase não pensa; o mais rápido',
	'agentConversationComposer.effort.none': 'Nenhum',
	'agentConversationComposer.effort.noneDescription': 'Responde sem pensar antes',
	'agentConversationComposer.effort.xhigh': 'Extra alto',
	'agentConversationComposer.effort.xhighDescription':
		'Pensa muito mais; para os problemas mais difíceis',
	'agentConversationComposer.exit.armed': 'Pressione {keys} novamente para encerrar {agent}',
	'agentConversationComposer.exit.notTyped': '{keys} não chegou a {agent}',
	'agentConversationComposer.input.label': 'Mensagem para {agent}',
	'agentConversationComposer.mode.acceptEdits': 'Aceitar edições',
	'agentConversationComposer.mode.acceptEditsDescription':
		'Edita arquivos sem perguntar; ainda pergunta antes de executar comandos',
	'agentConversationComposer.mode.acceptEditsRestDescription':
		'Edita arquivos sem perguntar; a configuração de permissões de {agent} decide o resto',
	'agentConversationComposer.mode.asksFirst': 'Perguntar antes',
	'agentConversationComposer.mode.asksNothing': 'Nada é perguntado antes',
	'agentConversationComposer.mode.auto': 'Auto',
	'agentConversationComposer.mode.autoDescription':
		'Decide por conta própria; só pergunta quando há risco',
	'agentConversationComposer.mode.bypassPermissions': 'Pular todas as confirmações',
	'agentConversationComposer.mode.default': 'Padrão',
	'agentConversationComposer.mode.defaultDescription':
		'Pergunta antes de editar arquivos ou executar comandos',
	'agentConversationComposer.mode.defaultOwnDescription':
		'A configuração de permissões de {agent} decide quando perguntar',
	'agentConversationComposer.mode.fullAccess': 'Acesso total',
	'agentConversationComposer.mode.fullAccessDescription':
		'Nada é perguntado antes, e não há sandbox',
	'agentConversationComposer.mode.notOffered': '{agent} não oferece este modo aqui',
	'agentConversationComposer.mode.plan': 'Plano',
	'agentConversationComposer.mode.planDescription':
		'Investiga e escreve um plano antes de fazer alterações',
	'agentConversationComposer.mode.readOnly': 'Somente leitura',
	'agentConversationComposer.mode.readOnlyDescription':
		'Só pode ler; pergunta antes de editar arquivos ou executar comandos',
	'agentConversationComposer.mode.sandboxAutoDescription':
		'Trabalha por conta própria dentro de um sandbox',
	'agentConversationComposer.mode.workspaceAutoDescription':
		'Trabalha no espaço de trabalho sem perguntar; pergunta antes de sair dele ou acessar a internet',
	'agentConversationComposer.modelList.closeFailed': 'Não foi possível fechar a lista de modelos',
	'agentConversationComposer.modelList.openFailed': 'Não foi possível abrir a lista de modelos',
	'agentConversationComposer.modelList.opening': 'Lendo os modelos…',
	'agentConversationComposer.modelList.search': 'Pesquisar modelos',
	'agentConversationComposer.modelList.noMatch': 'Nenhum modelo corresponde',
	'agentConversationComposer.modelList.cut': '{agent} tem mais modelos do que os listados aqui',
	'agentConversationComposer.notDiscarded': 'Não foi possível descartar',
	'agentConversationComposer.notSent': 'Não enviada; sua mensagem voltou para a caixa',
	'agentConversationComposer.handedBack': 'O texto que não foi enviado voltou para a caixa',
	'agentConversationComposer.option.afterTurn': 'Depois deste turno',
	'agentConversationComposer.option.fromNextMessage':
		'Vale a partir da sua próxima mensagem; este turno continua como antes',
	'agentConversationComposer.pasted.characters':
		'Texto colado · {count, plural, one {# caractere} other {# caracteres}}',
	'agentConversationComposer.pasted.lines':
		'Texto colado · {lines, plural, one {# linha} other {# linhas}}',
	'agentConversationComposer.pasted.list': 'Texto colado',
	'agentConversationComposer.pasted.remove': 'Remover o texto colado',
	'agentConversationComposer.placeholder.afterTurn': 'Colocar na fila para depois deste turno…',
	'agentConversationComposer.placeholder.idle': 'Enviar mensagem para {agent}',
	'agentConversationComposer.placeholder.intoTurn': 'Adicionar a este turno…',
	'agentConversationComposer.placeholder.stopAndSend': 'Parar este turno e enviar…',
	'agentConversationComposer.putBack': 'Devolver à caixa',
	'agentConversationComposer.queue.afterTurn': 'Depois deste turno',
	'agentConversationComposer.queue.edit': 'Editar',
	'agentConversationComposer.queue.editBlocked': 'Limpe a caixa para editar uma mensagem da fila',
	'agentConversationComposer.queue.editFailed': 'Não foi possível recuperar a mensagem da fila',
	'agentConversationComposer.queue.intoTurn': 'Durante este turno',
	'agentConversationComposer.queue.label': 'Mensagens na fila',
	'agentConversationComposer.queue.remove': 'Remover',
	'agentConversationComposer.queue.removeFailed': 'Não foi possível remover a mensagem da fila',
	'agentConversationComposer.queue.removing': 'Removendo…',
	'agentConversationComposer.queue.sendNow': 'Enviar agora',
	'agentConversationComposer.queue.sendNowFailed':
		'Não foi possível enviar a mensagem da fila agora',
	'agentConversationComposer.queue.summary': '{count, plural, one {# na fila} other {# na fila}}',
	'agentConversationComposer.queue.taking': 'Recuperando…',
	'agentConversationComposer.queuedInstead': 'Ficou na fila para depois deste turno',
	'agentConversationComposer.quote.list': 'Citações',
	'agentConversationComposer.quote.remove': 'Remover a citação',
	'agentConversationComposer.refused.agentGone': '{agent} foi encerrado',
	'agentConversationComposer.refused.busy': 'a ação anterior ainda está em andamento',
	'agentConversationComposer.refused.draftPresent':
		'um texto longo anterior nunca foi enviado, e só parte dele pode ser lida aqui',
	'agentConversationComposer.refused.noEffect': '{agent} não respondeu',
	'agentConversationComposer.refused.notDelivered': 'não chegou a {agent}',
	'agentConversationComposer.refused.personTyped':
		'outra digitação chegou a {agent} ao mesmo tempo, então a ação parou',
	'agentConversationComposer.refused.stateChanged':
		'{agent} acabou de mudar de estado; tente novamente',
	'agentConversationComposer.refused.terminalChanged': '{agent} mudou neste painel',
	'agentConversationComposer.refused.terminalTooOld':
		'o terminal de {agent} ainda usa um Orchbee antigo; reinicie esse terminal para usá-lo aqui',
	'agentConversationComposer.refused.tooLong':
		'passa de 128 KB, grande demais para enviar de uma vez; envie em partes',
	'agentConversationComposer.refused.turnRunning':
		'{agent} ainda está trabalhando; tente novamente quando terminar',
	'agentConversationComposer.refused.unknownCommand': '{agent} não tem esse comando',
	'agentConversationComposer.refused.unknownScreen':
		'o Orchbee não conseguiu ler o que {agent} mostra agora',
	'agentConversationComposer.refused.unreachable': 'o Orchbee não conseguiu acessar {agent}',
	'agentConversationComposer.refused.unsendable': 'há caracteres que {agent} não aceita',
	'agentConversationComposer.refused.unsupported': '{agent} não oferece isso agora',
	'agentConversationComposer.send': 'Enviar',
	'agentConversationComposer.send.afterTurn': 'Enviar depois deste turno',
	'agentConversationComposer.send.intoTurn': 'Enviar neste turno agora',
	'agentConversationComposer.send.otherWays': 'Outras formas de enviar',
	'agentConversationComposer.send.stopAndSend': 'Parar e enviar',
	'agentConversationComposer.sending': 'Enviando…',
	'agentConversationComposer.shortcut.focusRequest': 'Ir para o que espera por você',
	'agentConversationComposer.shortcut.interrupt': 'Interromper ou encerrar o agente',
	'agentConversationComposer.shortcut.sendOtherWay': 'Enviar do outro modo',
	'agentConversationComposer.shortcut.stop': 'Parar o agente',
	'agentConversationComposer.stop': 'Parar',
	'agentConversationComposer.stop.failed': 'Não foi possível parar {agent}',
	'agentConversationComposer.stop.noResponse': '{agent} não está respondendo ao pedido de parar',
	'agentConversationComposer.stop.queueKept':
		'Parado; {count, plural, one {# mensagem na fila não foi enviada} other {# mensagens na fila não foram enviadas}}',
	'agentConversationComposer.stop.waiting': 'Parar de esperar. O comando continua em execução.',
	'agentConversationComposer.stopping': 'Parando…',
	'agentConversationComposer.suggestion.commands': 'Comandos',
	'agentConversationComposer.suggestion.files': 'Arquivos para mencionar',
	'agentConversationComposer.suggestion.looking': 'Procurando…',
	'agentConversationComposer.suggestion.more': 'Ainda procurando…',
	'agentConversationComposer.suggestion.noCommands': 'Nenhum comando correspondente',
	'agentConversationComposer.suggestion.noFiles': 'Nenhum arquivo correspondente',
	'agentConversationComposer.tryAgain': 'Tentar novamente',
	'agentConversationComposer.unsure': 'Não há certeza de que foi enviada',
	'agentConversationComposer.usage.compactNow': 'Compactar agora',
	'agentConversationComposer.usage.compacted': 'O uso volta a aparecer após a próxima resposta',
	'agentConversationComposer.usage.compactsAt':
		'Ao chegar a {at} tokens, {agent} compacta sozinho as mensagens anteriores',
	'agentConversationComposer.usage.compactsNext':
		'A seguir, {agent} compacta as mensagens anteriores',
	'agentConversationComposer.usage.compactsWhenFull':
		'Quando o contexto estiver quase cheio, {agent} compacta sozinho as mensagens anteriores',
	'agentConversationComposer.usage.context': 'Contexto',
	'agentConversationComposer.usage.contextChip': 'Contexto {used}',
	'agentConversationComposer.usage.contextCompacted': 'Contexto recém-compactado',
	'agentConversationComposer.usage.contextDetails': 'Ver o que o ocupa',
	'agentConversationComposer.usage.contextFill':
		'Contexto: {share, number, percent} usado, restam {left}',
	'agentConversationComposer.usage.contextTaken': 'Contexto: {used} usados',
	'agentConversationComposer.usage.cost': 'Custo: {cost}',
	'agentConversationComposer.usage.duration': 'Tempo: {duration}',
	'agentConversationComposer.usage.label': 'Detalhes de uso',
	'agentConversationComposer.usage.left': 'Restam {left}',
	'agentConversationComposer.usage.quotaChip': 'Uso {share, number, percent}, redefinição: {time}',
	'agentConversationComposer.usage.quotaChipNoReset': 'Uso {share, number, percent}',
	'agentConversationComposer.usage.used': '{used} usados',
	'agentConversationComposer.waitForTurn': 'Você pode enviar quando este turno terminar',
	'agentConversationComposer.waitForStep': 'Aguarde a etapa acima',
	'agentConversationComposer.withReason': '{text}: {reason}',
} as const satisfies Readonly<Partial<Record<AgentConversationComposerMessageId, string>>>;
