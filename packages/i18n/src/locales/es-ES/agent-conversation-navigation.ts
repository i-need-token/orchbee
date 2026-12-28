import type { AgentConversationNavigationMessageId } from '../en-US';

export const esESAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action} ({reason})',
	'agentConversationNavigation.announce.error': 'Error: {text}',
	'agentConversationNavigation.announce.turnEnded': 'El turno ha terminado',
	'agentConversationNavigation.backToPlace': 'Volver a donde estabas',
	'agentConversationNavigation.conversation.continue': 'Continuar esta conversación',
	'agentConversationNavigation.conversation.continueFailed': 'Esta conversación no continuó',
	'agentConversationNavigation.conversation.copyFailed': 'No se pudo copiar esta conversación',
	'agentConversationNavigation.conversation.earlier': 'Abrir una conversación anterior',
	'agentConversationNavigation.conversation.gone': 'puede que se haya eliminado',
	'agentConversationNavigation.conversation.new': 'Nueva conversación',
	'agentConversationNavigation.conversation.newFailed': 'No se inició una nueva conversación',
	'agentConversationNavigation.conversation.openAgain': 'Volver a abrir {agent}',
	'agentConversationNavigation.conversation.openAgainFailed': '{agent} no se abrió',
	'agentConversationNavigation.conversation.previous': 'Volver a la conversación anterior',
	'agentConversationNavigation.conversation.previousFailed':
		'No se pudo volver a la conversación anterior',
	'agentConversationNavigation.conversation.resumeFailed': 'Esa conversación no se abrió',
	'agentConversationNavigation.earlier.all': 'Mostrar todas',
	'agentConversationNavigation.earlier.current': 'Actual',
	'agentConversationNavigation.earlier.failed':
		'No se pudieron listar las conversaciones anteriores',
	'agentConversationNavigation.earlier.group.month': 'Últimos 30 días',
	'agentConversationNavigation.earlier.group.older': 'Más antiguas',
	'agentConversationNavigation.earlier.group.today': 'Hoy',
	'agentConversationNavigation.earlier.group.week': 'Últimos 7 días',
	'agentConversationNavigation.earlier.group.yesterday': 'Ayer',
	'agentConversationNavigation.earlier.inTab': 'Abrir en una nueva pestaña',
	'agentConversationNavigation.earlier.inTab.command':
		'Hay un comando en ejecución, así que se abre en una nueva pestaña',
	'agentConversationNavigation.earlier.inTab.queue':
		'Aún hay mensajes en cola, así que se abre en una nueva pestaña',
	'agentConversationNavigation.earlier.inTab.starting':
		'{agent} aún se está iniciando, así que se abre en una nueva pestaña',
	'agentConversationNavigation.earlier.inTab.subagents':
		'Aún hay subagentes trabajando, así que se abre en una nueva pestaña',
	'agentConversationNavigation.earlier.inTab.turn':
		'Este turno sigue en curso, así que se abre en una nueva pestaña',
	'agentConversationNavigation.earlier.label': 'Conversaciones anteriores',
	'agentConversationNavigation.earlier.lastActive': 'Última actividad: {ago} ({time})',
	'agentConversationNavigation.earlier.loading': 'Listando conversaciones anteriores…',
	'agentConversationNavigation.earlier.manage': 'Gestionar conversaciones…',
	'agentConversationNavigation.earlier.manageFailed': 'No se pudo abrir la lista de conversaciones',
	'agentConversationNavigation.earlier.menu': 'Abrir una conversación anterior…',
	'agentConversationNavigation.earlier.noMatch': 'Ninguna conversación coincide',
	'agentConversationNavigation.earlier.none': 'No hay conversaciones anteriores en esta carpeta',
	'agentConversationNavigation.earlier.older': 'Las conversaciones más antiguas no aparecen',
	'agentConversationNavigation.earlier.open': 'Abierta',
	'agentConversationNavigation.earlier.openOutside': 'Abierta fuera de Orchbee',
	'agentConversationNavigation.earlier.search': 'Buscar conversaciones',
	'agentConversationNavigation.earlier.untitled': 'Conversación sin título',
	'agentConversationNavigation.earlier.you': 'Tú: {text}',
	'agentConversationNavigation.elsewhere.copy': 'Continuar en una copia',
	'agentConversationNavigation.elsewhere.outside':
		'Esta conversación también está abierta fuera de Orchbee. Allí {agent} no sabrá lo que envíes aquí.',
	'agentConversationNavigation.elsewhere.show': 'Ir a esa pestaña',
	'agentConversationNavigation.elsewhere.tab':
		'Esta conversación también está abierta en otra pestaña. Allí {agent} no sabrá lo que envíes aquí.',
	'agentConversationNavigation.file.copyPath': 'Copiar ruta de acceso',
	'agentConversationNavigation.file.open': 'Abrir',
	'agentConversationNavigation.file.reveal': 'Mostrar en la barra de archivos',
	'agentConversationNavigation.find': 'Buscar',
	'agentConversationNavigation.find.close': 'Cerrar',
	'agentConversationNavigation.find.label': 'Buscar en la conversación',
	'agentConversationNavigation.find.next': 'Coincidencia siguiente',
	'agentConversationNavigation.find.none': 'No hay resultados',
	'agentConversationNavigation.find.outputs': 'Buscar también en la salida y el razonamiento',
	'agentConversationNavigation.find.position': '{index} de {total}',
	'agentConversationNavigation.find.previous': 'Coincidencia anterior',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {Buscando…} one {# hasta ahora…} other {# hasta ahora…}}',
	'agentConversationNavigation.message.next': 'Tu mensaje siguiente',
	'agentConversationNavigation.message.previous': 'Tu mensaje anterior',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'Pull request',
	'agentConversationNavigation.start.title': '¿Qué debe hacer {agent} en {folder}?',
	'agentConversationNavigation.start.titleNoFolder': '¿Qué debe hacer {agent}?',
	'agentConversationNavigation.start.worktreeOf': 'un nuevo árbol de trabajo de {folder}',
	'agentConversationNavigation.statusLine': 'Línea de estado',
	'agentConversationNavigation.statusLine.copy': 'Copiar',
	'agentConversationNavigation.statusLine.hide': 'Ocultar línea de estado',
	'agentConversationNavigation.step.running': 'En ejecución',
	'agentConversationNavigation.switch.afterCommand':
		'Para cambiar de conversación hay que esperar a que termine el comando en ejecución',
	'agentConversationNavigation.switch.afterQueue':
		'Para cambiar de conversación hay que esperar a que se envíen los mensajes en cola',
	'agentConversationNavigation.switch.afterSubagents':
		'Para cambiar de conversación hay que esperar a que terminen los subagentes',
	'agentConversationNavigation.switch.afterTurn':
		'Para cambiar de conversación hay que esperar a que termine este turno',
	'agentConversationNavigation.switch.alreadyNew': 'Esta conversación ya es nueva',
	'agentConversationNavigation.switch.underWay': 'Cambiando de conversación…',
	'agentConversationNavigation.unopened.busy':
		'Orchbee está ocupado. Vuelve a abrirla en un momento',
	'agentConversationNavigation.unopened.failed':
		'Orchbee no pudo iniciar {agent} en esta carpeta. Comprueba que la carpeta siga existiendo y vuelve a abrir la conversación',
	'agentConversationNavigation.unopened.notSent':
		'Orchbee ha perdido la conexión. Cuando se recupere, vuelve a abrir la conversación',
	'agentConversationNavigation.unopened.terminalTooOld':
		'Todavía se ejecuta en segundo plano un Orchbee antiguo, así que no se pudo iniciar {agent}. Reinicia Orchbee y vuelve a abrir la conversación',
	'agentConversationNavigation.unopened.unavailable':
		'Orchbee no puede iniciar {agent} ahora mismo. Vuelve a abrir la conversación en un momento',
	'agentConversationNavigation.unopened.unknown':
		'Orchbee ha perdido la conexión mientras iniciaba {agent}. Si {agent} no se inicia, vuelve a abrir la conversación',
	'agentConversationNavigation.unopened.unsupportedShell':
		'{agent} no puede iniciarse con tu perfil de inicio predeterminado. En {place}, elige «{button}» en un perfil de PowerShell, zsh, bash o fish 3.1+ y vuelve a abrir la conversación',
} as const satisfies Readonly<Partial<Record<AgentConversationNavigationMessageId, string>>>;
