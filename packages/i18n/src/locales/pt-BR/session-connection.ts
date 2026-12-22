import type { SessionConnectionMessageId } from '../en-US';

export const ptBRSessionConnectionMessages = {
	'session.connection.disconnected': 'Desconectado',
	'session.connection.editsHeldBack':
		'Desconectado: as edições não salvas são grandes demais para serem mantidas em uma reconexão',
	'session.connection.reconnect': 'Reconectar',
	'session.connection.reconnectDescription':
		'Reconecta esta janela e inicia a sessão do Orchbee novamente se ela tiver parado.',
	'session.connection.unavailable.description':
		'Esta janela não conseguiu se conectar à sessão do Orchbee.',
	'session.connection.unavailable.desktopTooOld':
		'O Orchbee Desktop {desktopVersion} é antigo demais para {hasSessionVersion, select, true {a sessão em execução ({sessionVersion})} other {a sessão em execução}}. Atualize o Orchbee com <command>orchbee update</command> e tente novamente.',
	'session.connection.unavailable.developmentBuildMismatch':
		'Este build de desenvolvimento não pode entrar na sessão em execução. Pare-a com <command>orchbee server stop</command> e tente novamente.',
	'session.connection.unavailable.otherEnvironment':
		'Esta cópia do Orchbee Desktop pertence a outro ambiente e não pode entrar na sessão em execução.',
	'session.connection.unavailable.olderSession.command':
		'O Orchbee não conseguiu abrir uma janela de terminal. Execute este comando em um terminal e digite o nome da sessão quando for solicitado; assim que o Orchbee {sessionVersion} parar a sessão, esta janela a iniciará novamente.',
	'session.connection.unavailable.olderSession.copied': 'Copiado',
	'session.connection.unavailable.olderSession.copy': 'Copiar Comando',
	'session.connection.unavailable.olderSession.offered':
		'O Orchbee {sessionVersion} executa esta sessão, e o Orchbee Desktop {desktopVersion} não consegue entrar nela nem manter os terminais dela em execução. Reiniciar Terminais abre uma {system, select, windows {janela de console} macos {janela do Terminal} other {janela de terminal}} onde o Orchbee {sessionVersion} para a sessão assim que você digitar o nome dela, e esta janela então a inicia novamente: cada terminal é reiniciado na sua pasta, e os programas em execução neles são encerrados.',
	'session.connection.unavailable.olderSession.opened':
		'Digite o nome da sessão na {system, select, windows {janela de console} macos {janela do Terminal} other {janela de terminal}} que foi aberta. Assim que o Orchbee {sessionVersion} parar a sessão, esta janela a iniciará novamente.',
	'session.connection.unavailable.olderSession.restart': 'Reiniciar Terminais…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {O Orchbee não pode usar {path}: as permissões têm uma entrada que o Orchbee não consegue verificar. Remova essa entrada em Propriedades > Segurança > Avançadas ou defina ORCHBEE_HOME como uma pasta que só você possa abrir.} other {O Orchbee não pode usar {path}: há uma lista de controle de acesso que pode permitir a entrada de outros usuários. Execute <command>chmod -RN {path}</command> e inicie o Orchbee novamente.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'O Orchbee não pode manter os dados em {path}: este sistema de arquivos não oferece suporte a bloqueios de arquivo. Defina ORCHBEE_HOME como uma pasta no disco deste computador.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {O Orchbee não pode usar {path}: o proprietário é uma conta diferente da sua, de SYSTEM ou de Administrators. Torne sua conta a proprietária em Propriedades > Segurança > Avançadas ou defina ORCHBEE_HOME como uma pasta que pertença a você.} other {O Orchbee não pode usar {path}: pertence a outro usuário. Se você iniciou o Orchbee com sudo, execute-o com seu próprio usuário ou defina ORCHBEE_HOME como uma pasta que pertença a você.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {O Orchbee não pode usar {path}: não há permissões definidas, então qualquer conta pode alterá-lo. Defina ORCHBEE_HOME como uma pasta no disco deste computador.} other {O Orchbee não pode usar {path}: outros usuários podem alterá-lo. Execute <command>chmod go-w {path}</command> e inicie o Orchbee novamente.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {O Orchbee não pode usar {path}: as permissões dão acesso a uma conta diferente da sua, de SYSTEM ou de Administrators. Remova esse acesso em Propriedades > Segurança > Avançadas ou defina ORCHBEE_HOME como uma pasta que só você possa abrir.} other {O Orchbee não pode usar {path}: outros usuários podem lê-lo. Execute <command>chmod -R go-rwx {path}</command> e inicie o Orchbee novamente.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'O Orchbee não pode manter os dados em {path}: este sistema de arquivos não preserva as permissões de arquivo. Defina ORCHBEE_HOME como uma pasta no disco deste computador.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {O Orchbee não pode usar {path}: é um link ou uma junção. O Orchbee só mantém os dados em pastas reais; defina ORCHBEE_HOME como uma delas.} other {O Orchbee não pode usar {path}: é um link simbólico. Somente a própria pasta de dados e o config.toml podem ser links.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'O Orchbee não pode usar {path} para os sockets: pertence a outro usuário ou está aberto a outros usuários. Remova-o e inicie o Orchbee novamente.',
	'session.connection.unavailable.recoveryBlocked':
		'O Orchbee não pode iniciar esta sessão enquanto o {role, select, server {Server} worker {Worker} other {Terminal Host}} de uma inicialização anterior ainda estiver em execução ({program}, processo {processId}). {system, select, linux {Encerre esse processo com <command>kill {processId}</command>} macos {Encerre esse processo no Monitor de Atividade} other {Encerre esse processo no Gerenciador de Tarefas}} ou reinicie o computador; a próxima inicialização recuperará a sessão sozinha.',
	'session.connection.unavailable.recoveryRequired':
		'A sessão precisa ser recuperada antes de poder iniciar. Para inspecioná-la, execute <command>orchbee doctor</command> em um terminal.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {O Orchbee não conseguiu iniciar esta sessão: o sistema não encontrou o arquivo do programa. Reinstale o Orchbee ou verifique se um software de segurança removeu o arquivo.} denied {O Orchbee não conseguiu iniciar esta sessão: o sistema negou o acesso ao arquivo do programa. Um software de segurança ou uma política do sistema pode estar bloqueando-o.} code {O Orchbee não conseguiu iniciar esta sessão: o sistema se recusou a executar o programa (erro {code}).} other {O Orchbee não conseguiu iniciar esta sessão: o sistema se recusou a executar o programa.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {A sessão em execução ({sessionVersion}) é antiga demais para o Orchbee Desktop {desktopVersion}, e o Orchbee não conseguiu atualizá-la. Tente novamente daqui a pouco. Se ainda falhar, execute} other {A sessão em execução foi iniciada por um Orchbee anterior às verificações de versão. Execute}} <command>server stop</command> com o Orchbee que a iniciou e tente novamente; os terminais dela serão reiniciados nas suas pastas.',
	'session.connection.unavailable.storeUnavailable':
		'Não foi possível instalar o Orchbee neste computador, por isso ele não pode iniciar a partir deste AppImage. Verifique o espaço livre em disco e <command>ORCHBEE_INSTALL_DIR</command> e tente novamente.',
	'session.connection.unavailable.title': 'A sessão do Orchbee não está disponível',
	'session.connection.unavailable.tryAgain': 'Tentar novamente',
	'session.connection.workbenchFailed.description':
		'Seus terminais continuam em execução na sessão do Orchbee. Recarregue a janela para mostrá-los de novo.',
	'session.connection.workbenchFailed.reload': 'Recarregar',
	'session.connection.workbenchFailed.title': 'Algo deu errado nesta janela',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
