import type { SessionConnectionMessageId } from '../en-US';

export const ptPTSessionConnectionMessages = {
	'session.connection.disconnected': 'Desligado',
	'session.connection.editsHeldBack':
		'Desligado: as edições não guardadas são demasiado grandes para serem mantidas ao voltar a ligar',
	'session.connection.reconnect': 'Voltar a ligar',
	'session.connection.reconnectDescription':
		'Volta a ligar esta janela e reinicia a sessão do Orchbee, se tiver parado.',
	'session.connection.unavailable.description':
		'Esta janela não conseguiu ligar-se à sessão do Orchbee.',
	'session.connection.unavailable.desktopTooOld':
		'O Orchbee Desktop {desktopVersion} é demasiado antigo para {hasSessionVersion, select, true {a sessão em execução ({sessionVersion})} other {a sessão em execução}}. Atualizar o Orchbee com <command>orchbee update</command> e tentar novamente.',
	'session.connection.unavailable.developmentBuildMismatch':
		'Esta compilação de desenvolvimento não pode juntar-se à sessão em execução. Pará-la com <command>orchbee server stop</command> e tentar novamente.',
	'session.connection.unavailable.otherEnvironment':
		'Esta cópia do Orchbee Desktop pertence a outro ambiente e não pode juntar-se à sessão em execução.',
	'session.connection.unavailable.olderSession.command':
		'O Orchbee não conseguiu abrir uma janela de terminal. Executar este comando num terminal e escrever o nome da sessão quando for pedido; quando o Orchbee {sessionVersion} parar a sessão, esta janela volta a iniciá-la.',
	'session.connection.unavailable.olderSession.copied': 'Copiado',
	'session.connection.unavailable.olderSession.copy': 'Copiar comando',
	'session.connection.unavailable.olderSession.offered':
		'O Orchbee {sessionVersion} executa esta sessão e o Orchbee Desktop {desktopVersion} não consegue juntar-se a ela nem manter os respetivos terminais em execução. Reiniciar terminais abre uma {system, select, windows {janela da consola} macos {janela do Terminal} other {janela de terminal}} onde o Orchbee {sessionVersion} para a sessão depois de ser escrito o nome da mesma, e esta janela volta então a iniciá-la: cada terminal reinicia na respetiva pasta e os programas em execução nele terminam.',
	'session.connection.unavailable.olderSession.opened':
		'Escrever o nome da sessão na {system, select, windows {janela da consola} macos {janela do Terminal} other {janela de terminal}} que foi aberta. Quando o Orchbee {sessionVersion} parar a sessão, esta janela volta a iniciá-la.',
	'session.connection.unavailable.olderSession.restart': 'Reiniciar terminais…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {O Orchbee não pode usar {path}: as permissões contêm uma entrada que o Orchbee não consegue verificar. Remover essa entrada em Propriedades > Segurança > Avançadas ou definir ORCHBEE_HOME como uma pasta que só o próprio utilizador possa abrir.} other {O Orchbee não pode usar {path}: tem uma lista de controlo de acesso que pode permitir a entrada de outros utilizadores. Executar <command>chmod -RN {path}</command> e voltar a iniciar o Orchbee.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'O Orchbee não pode guardar os dados em {path}: este sistema de ficheiros não suporta bloqueios de ficheiros. Definir ORCHBEE_HOME como uma pasta no disco deste computador.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {O Orchbee não pode usar {path}: o proprietário é uma conta que não é a do utilizador atual, SYSTEM nem Administrators. Tornar a própria conta proprietária em Propriedades > Segurança > Avançadas ou definir ORCHBEE_HOME como uma pasta própria.} other {O Orchbee não pode usar {path}: pertence a outro utilizador. Se o Orchbee foi iniciado com sudo, executá-lo com o próprio utilizador ou definir ORCHBEE_HOME como uma pasta própria.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {O Orchbee não pode usar {path}: não tem permissões, por isso qualquer conta o pode alterar. Definir ORCHBEE_HOME como uma pasta no disco deste computador.} other {O Orchbee não pode usar {path}: outros utilizadores podem alterá-lo. Executar <command>chmod go-w {path}</command> e voltar a iniciar o Orchbee.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {O Orchbee não pode usar {path}: as permissões dão acesso a uma conta que não é a do utilizador atual, SYSTEM nem Administrators. Remover esse acesso em Propriedades > Segurança > Avançadas ou definir ORCHBEE_HOME como uma pasta que só o próprio utilizador possa abrir.} other {O Orchbee não pode usar {path}: outros utilizadores podem lê-lo. Executar <command>chmod -R go-rwx {path}</command> e voltar a iniciar o Orchbee.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'O Orchbee não pode guardar os dados em {path}: este sistema de ficheiros não mantém as permissões dos ficheiros. Definir ORCHBEE_HOME como uma pasta no disco deste computador.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {O Orchbee não pode usar {path}: é uma ligação ou junção. O Orchbee só guarda os dados em pastas reais; definir ORCHBEE_HOME como uma delas.} other {O Orchbee não pode usar {path}: é uma ligação simbólica. Só a própria pasta de dados e o config.toml podem ser ligações.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'O Orchbee não pode usar {path} para os sockets: pertence a outro utilizador ou está aberto a outros utilizadores. Removê-lo e voltar a iniciar o Orchbee.',
	'session.connection.unavailable.recoveryBlocked':
		'O Orchbee não pode iniciar esta sessão enquanto o {role, select, server {Server} worker {Worker} other {Terminal Host}} de um início anterior ainda estiver em execução ({program}, processo {processId}). {system, select, linux {Terminar esse processo com <command>kill {processId}</command>} macos {Terminar esse processo no Monitor de Atividade} other {Terminar esse processo no Gestor de Tarefas}} ou reiniciar o computador; o próximo início recupera então a sessão automaticamente.',
	'session.connection.unavailable.recoveryRequired':
		'A sessão tem de ser recuperada antes de poder iniciar. Para a inspecionar, executar <command>orchbee doctor</command> num terminal.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {O Orchbee não conseguiu iniciar esta sessão: o sistema não encontrou o ficheiro do programa. Reinstalar o Orchbee ou verificar se algum software de segurança removeu o ficheiro.} denied {O Orchbee não conseguiu iniciar esta sessão: o sistema negou o acesso ao ficheiro do programa. Pode estar a ser bloqueado por software de segurança ou por uma política do sistema.} code {O Orchbee não conseguiu iniciar esta sessão: o sistema recusou executar o programa (erro {code}).} other {O Orchbee não conseguiu iniciar esta sessão: o sistema recusou executar o programa.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {A sessão em execução ({sessionVersion}) é demasiado antiga para o Orchbee Desktop {desktopVersion} e o Orchbee não a conseguiu atualizar. Tentar novamente daqui a pouco. Se continuar a falhar, executar} other {A sessão em execução foi iniciada por um Orchbee anterior às verificações de versão. Executar}} <command>server stop</command> com o Orchbee que a iniciou e tentar novamente; os respetivos terminais voltam a iniciar nas suas pastas.',
	'session.connection.unavailable.storeUnavailable':
		'Não foi possível instalar o Orchbee neste computador, por isso não pode ser iniciado a partir desta AppImage. Verificar o espaço livre em disco e <command>ORCHBEE_INSTALL_DIR</command> e tentar novamente.',
	'session.connection.unavailable.title': 'A sessão do Orchbee não está disponível',
	'session.connection.unavailable.tryAgain': 'Tentar novamente',
	'session.connection.workbenchFailed.description':
		'Os terminais continuam em execução na sessão do Orchbee. Recarregar a janela para os voltar a mostrar.',
	'session.connection.workbenchFailed.reload': 'Recarregar',
	'session.connection.workbenchFailed.title': 'Ocorreu um problema nesta janela',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
