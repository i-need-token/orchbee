import type { SessionSwitcherMessageId } from '../en-US';

export const ptBRSessionSwitcherMessages = {
	'session.switcher.action': 'Alternar Sessão…',
	'session.switcher.cancel': 'Cancelar',
	'session.switcher.close': 'Fechar',
	'session.switcher.create.failed': 'Não foi possível criar a sessão.',
	'session.switcher.defaultLabel': 'Padrão',
	'session.switcher.delete': 'Excluir Sessão…',
	'session.switcher.delete.failed': 'Não foi possível excluir {session}.',
	'session.switcher.delete.kept': 'As pastas dos projetos são mantidas.',
	'session.switcher.delete.machines':
		'Os terminais dela em outras máquinas continuam em execução até serem recuperados nessas máquinas ou até que elas reiniciem:',
	'session.switcher.delete.running': 'Não foi possível excluir {session}. Pare-a primeiro.',
	'session.switcher.delete.submit': 'Excluir',
	'session.switcher.delete.title': 'Excluir a sessão?',
	'session.switcher.delete.what':
		'As configurações de agentes, as máquinas salvas e os espaços de trabalho dela serão excluídos.',
	'session.switcher.deleteRunning': 'Pare-a primeiro para excluí-la',
	'session.switcher.label.tooLong': 'Use no máximo 64 caracteres.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine}: # terminal} other {{machine}: # terminais}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine}: # terminal, inacessível} other {{machine}: # terminais, inacessível}}',
	'session.switcher.moreActions': 'Mais ações',
	'session.switcher.new': 'Nova Sessão…',
	'session.switcher.new.addLabel': 'Adicionar um nome de exibição',
	'session.switcher.new.copyHelp':
		'Copia as configurações de agentes e as máquinas salvas dela, não os projetos, espaços de trabalho ou terminais.',
	'session.switcher.new.copyOf': 'Cópia de “{session}”',
	'session.switcher.new.defaults': 'Padrões',
	'session.switcher.new.from': 'Ponto de partida',
	'session.switcher.new.label': 'Nome de exibição (opcional)',
	'session.switcher.new.labelHelp':
		'O seletor mostra esse nome, que pode estar em qualquer idioma.',
	'session.switcher.new.name': 'Nome',
	'session.switcher.new.name.characters':
		'Use apenas letras, dígitos, ., _ e -. Um nome de exibição pode ter qualquer texto.',
	'session.switcher.new.name.dot': 'Não pode começar nem terminar com ponto.',
	'session.switcher.new.name.required': 'Digite um nome.',
	'session.switcher.new.name.reserved': '{name} é reservado no Windows; escolha outro.',
	'session.switcher.new.name.taken': 'Já existe uma sessão chamada {name}.',
	'session.switcher.new.name.tooLong': 'Use no máximo 64 caracteres.',
	'session.switcher.new.nameHelp':
		'De 1 a 64 letras, dígitos, ., _ e -; não pode ser alterado depois de criado.',
	'session.switcher.new.submit': 'Criar',
	'session.switcher.new.title': 'Nova Sessão',
	'session.switcher.noMatch': 'Nenhuma sessão correspondente',
	'session.switcher.rename': 'Renomear…',
	'session.switcher.creating': 'Criando sessão…',
	'session.switcher.renaming': 'Renomeando sessão…',
	'session.switcher.deleting': 'Excluindo sessão…',
	'session.switcher.stopping': 'Parando sessão…',
	'session.switcher.rename.failed': 'Não foi possível renomear a sessão.',
	'session.switcher.rename.help':
		'Deixe em branco para mostrar {shown}; os comandos continuam usando {name}.',
	'session.switcher.rename.submit': 'Renomear',
	'session.switcher.rename.title': 'Renomear Sessão',
	'session.switcher.search': 'Pesquisar sessões',
	'session.switcher.state.starting': 'Iniciando…',
	'session.switcher.state.stopped': 'Parada',
	'session.switcher.state.stopping': 'Parando…',
	'session.switcher.stop': 'Parar Sessão…',
	'session.switcher.stop.failed': 'Não foi possível parar {session}.',
	'session.switcher.stop.here':
		'{terminals, plural, one {Este computador: # terminal} other {Este computador: # terminais}}',
	'session.switcher.stop.kept':
		'O layout e os diretórios de trabalho são mantidos; o conteúdo da tela e o trabalho em andamento dos agentes, não.',
	'session.switcher.stop.none': 'Nenhum dos terminais dela será encerrado.',
	'session.switcher.stop.submit': 'Parar',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {Ela não tem terminais em execução.} one {# terminal será encerrado.} other {# terminais serão encerrados.}}',
	'session.switcher.stop.title': 'Parar a sessão?',
	'session.switcher.stop.unreachable':
		'Os terminais em uma máquina inacessível continuam em execução até que esta sessão seja iniciada de novo, até serem recuperados nessa máquina ou até que ela reinicie.',
	'session.switcher.stopped.body':
		'Inicie-a para abrir os espaços de trabalho e os terminais dela como estavam.',
	'session.switcher.stopped.start': 'Iniciar',
	'session.switcher.stopped.title': 'Esta sessão está parada',
	'session.switcher.trigger.name': 'Alternar sessão, atual: {session}',
	'session.switcher.unknown':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
