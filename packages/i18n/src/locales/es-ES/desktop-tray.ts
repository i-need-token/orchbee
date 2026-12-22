import type { DesktopTrayMessageId } from '../en-US';

export const esESDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# agente requiere atención} other {# agentes requieren atención}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# terminal sigue funcionando.} other {# terminales siguen funcionando.}} Haz clic en el icono de Orchbee de la parte inferior derecha para volver a abrirlo o haz clic con el botón derecho en él para detener todas las sesiones y salir.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# terminal sigue funcionando.} other {# terminales siguen funcionando.}} Haz clic en Orchbee en el Dock para volver a abrirlo o haz clic en el icono de Orchbee de la barra de menús para detener todas las sesiones y salir.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# terminal sigue funcionando.} other {# terminales siguen funcionando.}} Vuelve a abrir Orchbee para regresar a él o usa el icono de Orchbee del panel para detener todas las sesiones y salir.',
	'desktop.tray.notice.title': '{application} sigue ejecutándose en segundo plano',
	'desktop.tray.open': 'Abrir Orchbee',
	'desktop.tray.quitAll': 'Detener todas las sesiones y salir…',
	'desktop.tray.quitAll.cancel': 'Cancelar',
	'desktop.tray.quitAll.confirm': 'Detener todo y salir',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {No hay terminales en ejecución} one {Se detendrá # terminal} other {Se detendrán # terminales}}{agents, plural, =0 {.} one {, incluido # agente que está trabajando.} other {, incluidos # agentes que están trabajando.}} Se conservan el diseño y los directorios de trabajo; el contenido de la pantalla y el trabajo en curso de los agentes, no.',
	'desktop.tray.quitAll.failure.busy': 'Ya hay otra detención de esta sesión en curso.',
	'desktop.tray.quitAll.failure.close': 'Cerrar',
	'desktop.tray.quitAll.failure.notSent':
		'No se pudo contactar con la sesión, así que no se ha detenido.',
	'desktop.tray.quitAll.failure.refused': 'La sesión rechazó la detención y sigue en ejecución.',
	'desktop.tray.quitAll.failure.session': '{session}: {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'No se pudieron detener todas las sesiones',
	'desktop.tray.quitAll.failure.stopFailed':
		'La sesión empezó a detenerse, pero no pudo terminar, así que es posible que algunos terminales sigan en ejecución.',
	'desktop.tray.quitAll.failure.title': 'No se pudo detener la sesión',
	'desktop.tray.quitAll.failure.unconfirmed':
		'No se sabe si ha terminado. Compruébalo y vuelve a intentarlo.',
	'desktop.tray.quitAll.failure.unmanaged': 'Esta sesión no se puede detener desde Orchbee.',
	'desktop.tray.quitAll.stopping': 'Deteniendo todas las sesiones…',
	'desktop.tray.quitAll.title': '¿Detener todas las sesiones y salir de Orchbee?',
	'desktop.tray.quitKeepRunning': 'Salir de Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
