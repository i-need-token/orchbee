import type { DesktopTrayMessageId } from '../en-US';

export const ptPTDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# agente precisa de atenção} other {# agentes precisam de atenção}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# terminal continua a trabalhar.} other {# terminais continuam a trabalhar.}} Clicar no ícone do Orchbee no canto inferior direito para voltar a abrir a janela, ou clicar com o botão direito do rato para parar todas as sessões e sair.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# terminal continua a trabalhar.} other {# terminais continuam a trabalhar.}} Clicar no Orchbee na Dock para voltar a abrir a janela, ou clicar no ícone do Orchbee na barra de menus para parar todas as sessões e sair.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# terminal continua a trabalhar.} other {# terminais continuam a trabalhar.}} Abrir novamente o Orchbee para voltar à janela, ou usar o ícone do Orchbee no painel para parar todas as sessões e sair.',
	'desktop.tray.notice.title': 'O {application} continua em execução em segundo plano',
	'desktop.tray.open': 'Abrir Orchbee',
	'desktop.tray.quitAll': 'Parar todas as sessões e sair…',
	'desktop.tray.quitAll.cancel': 'Cancelar',
	'desktop.tray.quitAll.confirm': 'Parar tudo e sair',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {Não há terminais em execução} one {# terminal vai parar} other {# terminais vão parar}}{agents, plural, =0 {.} one {, incluindo # agente a trabalhar.} other {, incluindo # agentes a trabalhar.}} A disposição e os diretórios de trabalho são mantidos; o conteúdo do ecrã e o trabalho em curso dos agentes não são.',
	'desktop.tray.quitAll.failure.busy': 'Já está em curso outra paragem desta sessão.',
	'desktop.tray.quitAll.failure.close': 'Fechar',
	'desktop.tray.quitAll.failure.notSent':
		'Não foi possível contactar a sessão, por isso não foi parada.',
	'desktop.tray.quitAll.failure.refused': 'A sessão recusou a paragem e continua em execução.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'Não foi possível parar todas as sessões',
	'desktop.tray.quitAll.failure.stopFailed':
		'A sessão começou a parar, mas não conseguiu terminar, por isso alguns terminais podem continuar em execução.',
	'desktop.tray.quitAll.failure.title': 'Não foi possível parar a sessão',
	'desktop.tray.quitAll.failure.unconfirmed':
		'Não é certo que tenha terminado. Verifique e tente novamente.',
	'desktop.tray.quitAll.failure.unmanaged': 'Esta sessão não pode ser parada a partir do Orchbee.',
	'desktop.tray.quitAll.stopping': 'A parar todas as sessões…',
	'desktop.tray.quitAll.title': 'Parar todas as sessões e sair do Orchbee?',
	'desktop.tray.quitKeepRunning': 'Sair do Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
