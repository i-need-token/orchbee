import type { AgentConversationNavigationMessageId } from '../en-US';

export const ptBRAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action} ({reason})',
	'agentConversationNavigation.announce.error': 'Erro: {text}',
	'agentConversationNavigation.announce.turnEnded': 'O turno terminou',
	'agentConversationNavigation.backToPlace': 'Voltar para onde você estava',
	'agentConversationNavigation.conversation.continue': 'Continuar esta conversa',
	'agentConversationNavigation.conversation.continueFailed':
		'Não foi possível continuar esta conversa',
	'agentConversationNavigation.conversation.copyFailed': 'Não foi possível copiar esta conversa',
	'agentConversationNavigation.conversation.earlier': 'Abrir uma conversa anterior',
	'agentConversationNavigation.conversation.gone': 'ela pode ter sido excluída',
	'agentConversationNavigation.conversation.new': 'Nova conversa',
	'agentConversationNavigation.conversation.newFailed': 'Nenhuma conversa nova foi iniciada',
	'agentConversationNavigation.conversation.openAgain': 'Abrir {agent} novamente',
	'agentConversationNavigation.conversation.openAgainFailed': '{agent} não abriu',
	'agentConversationNavigation.conversation.previous': 'Voltar à conversa anterior',
	'agentConversationNavigation.conversation.previousFailed':
		'Não foi possível voltar à conversa anterior',
	'agentConversationNavigation.conversation.resumeFailed': 'Essa conversa não abriu',
	'agentConversationNavigation.earlier.all': 'Mostrar todas',
	'agentConversationNavigation.earlier.current': 'Atual',
	'agentConversationNavigation.earlier.failed': 'Não foi possível listar as conversas anteriores',
	'agentConversationNavigation.earlier.group.month': 'Últimos 30 dias',
	'agentConversationNavigation.earlier.group.older': 'Mais antigas',
	'agentConversationNavigation.earlier.group.today': 'Hoje',
	'agentConversationNavigation.earlier.group.week': 'Últimos 7 dias',
	'agentConversationNavigation.earlier.group.yesterday': 'Ontem',
	'agentConversationNavigation.earlier.inTab': 'Abrir em uma nova aba',
	'agentConversationNavigation.earlier.inTab.command':
		'Um comando ainda está em execução, então abre em uma nova aba',
	'agentConversationNavigation.earlier.inTab.queue':
		'Ainda há mensagens na fila, então abre em uma nova aba',
	'agentConversationNavigation.earlier.inTab.starting':
		'{agent} ainda está iniciando, então abre em uma nova aba',
	'agentConversationNavigation.earlier.inTab.subagents':
		'Subagentes ainda estão trabalhando, então abre em uma nova aba',
	'agentConversationNavigation.earlier.inTab.turn':
		'Este turno ainda está em andamento, então abre em uma nova aba',
	'agentConversationNavigation.earlier.label': 'Conversas anteriores',
	'agentConversationNavigation.earlier.lastActive': 'Última atividade {ago} ({time})',
	'agentConversationNavigation.earlier.loading': 'Listando conversas anteriores…',
	'agentConversationNavigation.earlier.manage': 'Gerenciar conversas…',
	'agentConversationNavigation.earlier.manageFailed': 'Não foi possível abrir a lista de conversas',
	'agentConversationNavigation.earlier.menu': 'Abrir uma conversa anterior…',
	'agentConversationNavigation.earlier.noMatch': 'Nenhuma conversa corresponde',
	'agentConversationNavigation.earlier.none': 'Nenhuma conversa anterior nesta pasta',
	'agentConversationNavigation.earlier.older': 'Conversas mais antigas não aparecem na lista',
	'agentConversationNavigation.earlier.open': 'Aberta',
	'agentConversationNavigation.earlier.openOutside': 'Aberta fora do Orchbee',
	'agentConversationNavigation.earlier.search': 'Pesquisar conversas',
	'agentConversationNavigation.earlier.untitled': 'Conversa sem título',
	'agentConversationNavigation.earlier.you': 'Você: {text}',
	'agentConversationNavigation.elsewhere.copy': 'Continuar em uma cópia',
	'agentConversationNavigation.elsewhere.outside':
		'Esta conversa também está aberta fora do Orchbee. Lá, {agent} não vai saber o que você enviar aqui.',
	'agentConversationNavigation.elsewhere.show': 'Ir para essa aba',
	'agentConversationNavigation.elsewhere.tab':
		'Esta conversa também está aberta em outra aba. Lá, {agent} não vai saber o que você enviar aqui.',
	'agentConversationNavigation.file.copyPath': 'Copiar Caminho',
	'agentConversationNavigation.file.open': 'Abrir',
	'agentConversationNavigation.file.reveal': 'Revelar na Barra de Arquivos',
	'agentConversationNavigation.find': 'Localizar',
	'agentConversationNavigation.find.close': 'Fechar',
	'agentConversationNavigation.find.label': 'Localizar na conversa',
	'agentConversationNavigation.find.next': 'Próxima correspondência',
	'agentConversationNavigation.find.none': 'Nenhum resultado',
	'agentConversationNavigation.find.outputs': 'Pesquisar também na saída e no raciocínio',
	'agentConversationNavigation.find.position': '{index} de {total}',
	'agentConversationNavigation.find.previous': 'Correspondência anterior',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {Pesquisando…} one {# até agora…} other {# até agora…}}',
	'agentConversationNavigation.message.next': 'Sua próxima mensagem',
	'agentConversationNavigation.message.previous': 'Sua mensagem anterior',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'Pull request',
	'agentConversationNavigation.start.title': 'O que {agent} deve fazer em {folder}?',
	'agentConversationNavigation.start.titleNoFolder': 'O que {agent} deve fazer?',
	'agentConversationNavigation.start.worktreeOf': 'uma nova árvore de trabalho de {folder}',
	'agentConversationNavigation.statusLine': 'Linha de status',
	'agentConversationNavigation.statusLine.copy': 'Copiar',
	'agentConversationNavigation.statusLine.hide': 'Ocultar linha de status',
	'agentConversationNavigation.step.running': 'Em execução',
	'agentConversationNavigation.switch.afterCommand':
		'Só dá para mudar de conversa depois que o comando em execução terminar',
	'agentConversationNavigation.switch.afterQueue':
		'Só dá para mudar de conversa depois que as mensagens na fila forem enviadas',
	'agentConversationNavigation.switch.afterSubagents':
		'Só dá para mudar de conversa depois que os subagentes terminarem',
	'agentConversationNavigation.switch.afterTurn':
		'Só dá para mudar de conversa depois que este turno terminar',
	'agentConversationNavigation.switch.alreadyNew': 'Esta conversa já é nova',
	'agentConversationNavigation.switch.underWay': 'Mudando de conversa…',
	'agentConversationNavigation.unopened.busy':
		'O Orchbee está ocupado. Abra a conversa novamente em instantes',
	'agentConversationNavigation.unopened.failed':
		'O Orchbee não conseguiu iniciar {agent} nesta pasta. Verifique se a pasta ainda existe e abra a conversa novamente',
	'agentConversationNavigation.unopened.notSent':
		'O Orchbee perdeu a conexão. Quando ela voltar, abra a conversa novamente',
	'agentConversationNavigation.unopened.terminalTooOld':
		'Um Orchbee antigo ainda está em execução em segundo plano, por isso {agent} não pôde ser iniciado. Reinicie o Orchbee e abra a conversa novamente',
	'agentConversationNavigation.unopened.unavailable':
		'O Orchbee não consegue iniciar {agent} agora. Abra a conversa novamente em instantes',
	'agentConversationNavigation.unopened.unknown':
		'O Orchbee perdeu a conexão ao iniciar {agent}. Se {agent} não iniciar, abra a conversa novamente',
	'agentConversationNavigation.unopened.unsupportedShell':
		'O {agent} não pode ser iniciado a partir do seu perfil de inicialização padrão. Em {place}, escolha “{button}” em um perfil de PowerShell, zsh, bash ou fish 3.1+ e abra a conversa novamente',
} as const satisfies Readonly<Partial<Record<AgentConversationNavigationMessageId, string>>>;
