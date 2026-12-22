import type { DesktopTrayMessageId } from '../en-US';

export const ptBRDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# agente precisa de atenção} other {# agentes precisam de atenção}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# terminal continua funcionando.} other {# terminais continuam funcionando.}} Clique no ícone do Orchbee no canto inferior direito para reabrir a janela ou clique nele com o botão direito para parar todas as sessões e sair.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# terminal continua funcionando.} other {# terminais continuam funcionando.}} Clique no Orchbee no Dock para reabrir a janela ou clique no ícone do Orchbee na barra de menus para parar todas as sessões e sair.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# terminal continua funcionando.} other {# terminais continuam funcionando.}} Abra o Orchbee novamente para voltar à janela ou use o ícone do Orchbee no painel para parar todas as sessões e sair.',
	'desktop.tray.notice.title': '{application} continua em execução em segundo plano',
	'desktop.tray.open': 'Abrir Orchbee',
	'desktop.tray.quitAll': 'Parar Todas as Sessões e Sair…',
	'desktop.tray.quitAll.cancel': 'Cancelar',
	'desktop.tray.quitAll.confirm': 'Parar Tudo e Sair',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {Nenhum terminal está em execução} one {# terminal será encerrado} other {# terminais serão encerrados}}{agents, plural, =0 {.} one {, incluindo # agente em atividade.} other {, incluindo # agentes em atividade.}} O layout e os diretórios de trabalho são mantidos; o conteúdo da tela e o trabalho em andamento dos agentes, não.',
	'desktop.tray.quitAll.failure.busy': 'Já há outra parada desta sessão em andamento.',
	'desktop.tray.quitAll.failure.close': 'Fechar',
	'desktop.tray.quitAll.failure.notSent':
		'Não foi possível se comunicar com a sessão, por isso ela não foi parada.',
	'desktop.tray.quitAll.failure.refused': 'A sessão recusou a parada e continua em execução.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'Não foi possível parar todas as sessões',
	'desktop.tray.quitAll.failure.stopFailed':
		'A sessão começou a parar, mas não conseguiu terminar; alguns terminais ainda podem estar em execução.',
	'desktop.tray.quitAll.failure.title': 'Não foi possível parar a sessão',
	'desktop.tray.quitAll.failure.unconfirmed':
		'Não foi possível confirmar se terminou. Verifique e tente novamente.',
	'desktop.tray.quitAll.failure.unmanaged': 'Esta sessão não pode ser parada pelo Orchbee.',
	'desktop.tray.quitAll.stopping': 'Parando todas as sessões…',
	'desktop.tray.quitAll.title': 'Parar todas as sessões e sair do Orchbee?',
	'desktop.tray.quitKeepRunning': 'Sair do Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
