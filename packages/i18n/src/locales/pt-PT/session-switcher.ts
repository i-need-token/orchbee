import type { SessionSwitcherMessageId } from '../en-US';

export const ptPTSessionSwitcherMessages = {
	'session.switcher.action': 'Mudar de sessão…',
	'session.switcher.cancel': 'Cancelar',
	'session.switcher.close': 'Fechar',
	'session.switcher.create.failed': 'Não foi possível criar a sessão.',
	'session.switcher.defaultLabel': 'Predefinida',
	'session.switcher.delete': 'Eliminar sessão…',
	'session.switcher.delete.failed': 'Não foi possível eliminar {session}.',
	'session.switcher.delete.kept': 'As pastas dos projetos são mantidas.',
	'session.switcher.delete.machines':
		'Os terminais noutras máquinas continuam em execução até serem recuperados nessas máquinas ou até a máquina reiniciar:',
	'session.switcher.delete.running':
		'Não foi possível eliminar {session}. É necessário pará-la primeiro.',
	'session.switcher.delete.submit': 'Eliminar',
	'session.switcher.delete.title': 'Eliminar a sessão?',
	'session.switcher.delete.what':
		'As definições dos agentes, as máquinas guardadas e os espaços de trabalho desta sessão serão eliminados.',
	'session.switcher.deleteRunning': 'Parar primeiro para eliminar',
	'session.switcher.label.tooLong': 'Usar no máximo 64 caracteres.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine}: # terminal} other {{machine}: # terminais}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine}: # terminal, inacessível} other {{machine}: # terminais, inacessível}}',
	'session.switcher.moreActions': 'Mais ações',
	'session.switcher.new': 'Nova sessão…',
	'session.switcher.new.addLabel': 'Adicionar um nome a apresentar',
	'session.switcher.new.copyHelp':
		'Copia as definições dos agentes e as máquinas guardadas, mas não os projetos, os espaços de trabalho nem os terminais.',
	'session.switcher.new.copyOf': 'Cópia de “{session}”',
	'session.switcher.new.defaults': 'Predefinições',
	'session.switcher.new.from': 'Ponto de partida',
	'session.switcher.new.label': 'Nome a apresentar (opcional)',
	'session.switcher.new.labelHelp': 'É mostrado no seletor, em qualquer idioma.',
	'session.switcher.new.name': 'Nome',
	'session.switcher.new.name.characters':
		'Usar apenas letras, algarismos, ., _ e -. Um nome a apresentar pode conter qualquer texto.',
	'session.switcher.new.name.dot': 'Não pode começar nem terminar com um ponto.',
	'session.switcher.new.name.required': 'Introduzir um nome.',
	'session.switcher.new.name.reserved': '{name} está reservado no Windows; escolher outro.',
	'session.switcher.new.name.taken': 'Já existe uma sessão com o nome {name}.',
	'session.switcher.new.name.tooLong': 'Usar no máximo 64 caracteres.',
	'session.switcher.new.nameHelp':
		'1–64 letras, algarismos, ., _ e -; não pode ser alterado depois de criado.',
	'session.switcher.new.submit': 'Criar',
	'session.switcher.new.title': 'Nova sessão',
	'session.switcher.noMatch': 'Nenhuma sessão corresponde',
	'session.switcher.rename': 'Mudar o nome…',
	'session.switcher.creating': 'A criar a sessão…',
	'session.switcher.renaming': 'A mudar o nome da sessão…',
	'session.switcher.deleting': 'A eliminar a sessão…',
	'session.switcher.stopping': 'A parar a sessão…',
	'session.switcher.rename.failed': 'Não foi possível mudar o nome da sessão.',
	'session.switcher.rename.help':
		'Deixar vazio para mostrar {shown}; os comandos continuam a usar {name}.',
	'session.switcher.rename.submit': 'Mudar o nome',
	'session.switcher.rename.title': 'Mudar o nome da sessão',
	'session.switcher.search': 'Pesquisar sessões',
	'session.switcher.state.starting': 'A iniciar…',
	'session.switcher.state.stopped': 'Parada',
	'session.switcher.state.stopping': 'A parar…',
	'session.switcher.stop': 'Parar sessão…',
	'session.switcher.stop.failed': 'Não foi possível parar {session}.',
	'session.switcher.stop.here':
		'{terminals, plural, one {Este computador: # terminal} other {Este computador: # terminais}}',
	'session.switcher.stop.kept':
		'A disposição e os diretórios de trabalho são mantidos; o conteúdo do ecrã e o trabalho em curso dos agentes não são.',
	'session.switcher.stop.none': 'Nenhum dos terminais vai parar.',
	'session.switcher.stop.submit': 'Parar',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {Não tem terminais em execução.} one {# terminal vai parar.} other {# terminais vão parar.}}',
	'session.switcher.stop.title': 'Parar a sessão?',
	'session.switcher.stop.unreachable':
		'Os terminais numa máquina inacessível continuam em execução até esta sessão voltar a iniciar, até serem recuperados nessa máquina ou até a máquina reiniciar.',
	'session.switcher.stopped.body':
		'Iniciar a sessão para abrir os espaços de trabalho e os terminais tal como estavam.',
	'session.switcher.stopped.start': 'Iniciar',
	'session.switcher.stopped.title': 'Esta sessão está parada',
	'session.switcher.trigger.name': 'Mudar de sessão, atual: {session}',
	'session.switcher.unknown': 'Não é certo que tenha terminado. Verifique e tente novamente.',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
