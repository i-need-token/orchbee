import type { WebsiteDemoMessageId } from '../en-US';

export const esESWebsiteDemoMessages = {
	'website.demo.failure.title': 'La demostración se ha detenido',
	'website.demo.failure.description':
		'Algo ha fallado en esta página. Vuelve a cargarla para reiniciar la demostración.',
	'website.demo.failure.reload': 'Volver a cargar',
	'website.demo.cli.header.handle': 'IDENTIFICADOR',
	'website.demo.cli.header.agent': 'AGENTE',
	'website.demo.cli.header.name': 'NOMBRE',
	'website.demo.cli.header.state': 'ESTADO',
	'website.demo.cli.header.directory': 'DIRECTORIO',
	'website.demo.cli.state.idle': 'Inactivo',
	'website.demo.cli.state.working': 'Trabajando',
	'website.demo.cli.state.blocked': 'Bloqueado',
	'website.demo.cli.state.done': 'Terminado',
	'website.demo.cli.moreAgents': 'Hay más sesiones; continúa con --cursor {cursor}',
	'website.demo.cli.started.here': 'Se ha iniciado {product} en el panel {panel}.',
	'website.demo.cli.started.child':
		'Se ha iniciado {product} en un nuevo terminal hijo del panel {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Siguiente: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} cumplió {conditions} en la secuencia de estado {sequence} tras {elapsed} ms',
	'website.demo.cli.noAgentThere':
		'Ningún agente coincide con el destino. Ejecuta orchbee agent list para ver los destinos actuales.',
	'website.demo.cli.agentsAmbiguous':
		'Coincide más de un agente. Elige uno de los candidatos actuales:',
	'website.demo.cli.noTarget':
		"Ningún {resource} coincide con {target}. Ejecuta 'orchbee {resource} list' para ver los destinos válidos.",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read' requiere {requirement}. Ejecuta 'orchbee agent read --help'.",
	'website.demo.cli.invalidLimit':
		"Valor no válido {value} para '--limit' (se esperaba un entero decimal del 1 al 100). Ejecuta 'orchbee agent list --help'.",
	'website.demo.cli.invalidCursor':
		"Valor no válido {value} para '--cursor' (se esperaba el cursor sin cambios devuelto por el mismo comando y back-end). Ejecuta 'orchbee agent list --help'.",
	'website.demo.cli.cursorRestart':
		'La lista de agentes ha cambiado o su cursor está obsoleto. Vuelve a empezar con orchbee agent list sin --cursor.',
	'website.demo.cli.unknownCommand':
		'Esta demostración no ejecuta «{command}». Ejecuta orchbee --help para ver qué ejecuta.',
	'website.demo.cli.worktreeOpened':
		'Espacio de trabajo asociado\nOperación: {operation}\nEspacio de trabajo: {workspace}\nRuta: {path}\nRama: {branch}\nTerminal: started',
	'website.demo.cli.tabCreated': 'Se ha creado la pestaña «{label}».',
	'website.demo.cli.tabRenamed': 'Se ha cambiado el nombre de la pestaña a «{label}».',
	'website.demo.cli.panelSplit': 'Se ha dividido el panel.',
	'website.demo.cli.receipt.tab': 'Pestaña',
	'website.demo.cli.receipt.panel': 'Panel',
	'website.demo.cli.receipt.newPanel': 'Nuevo panel',
	'website.demo.cli.receipt.label': 'Etiqueta',
	'website.demo.cli.receipt.direction': 'Dirección',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'iniciado ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Siguiente: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'Enviado al terminal {terminal}.',
	'website.demo.cli.promptSubmitted': 'Prompt enviado a {handle}.',
	'website.demo.cli.commandCompleted':
		'El comando se completó correctamente en el terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Porta el entorno de ejecución de Zig a Rust: divide los módulos en tres partes, dirigidas por OpenCode, Antigravity CLI y Codex, cada uno en su pestaña, con un subagente por módulo, y abre una PR cuando pasen las pruebas existentes',
	'website.demo.story.coordinator.task': 'Portar el entorno de ejecución a Rust',
	'website.demo.story.coordinator.plan':
		'{modules} módulos y {lines, number} líneas de Zig. Los dividiré en tres partes de tamaño similar e iniciaré el agente principal de cada parte en su propia pestaña.',
	'website.demo.story.coordinator.tabs':
		'Añadiré una pestaña «{build}»: una compilación release con cada cambio, todas las pruebas con cada nueva compilación y la referencia de Zig al lado.',
	'website.demo.story.coordinator.waiting':
		'Los tres agentes principales están portando en sus pestañas. Cada uno informará aquí cuando termine su parte.',
	'website.demo.story.coordinator.ack':
		'La parte {part} está lista; {left, plural, one {queda una parte} other {quedan # partes}} por portar.',
	'website.demo.story.coordinator.suite':
		'Las tres partes están listas. Esperaré a que terminen todas las pruebas de la última compilación y después ejecutaré las pruebas de rendimiento una vez.',
	'website.demo.story.coordinator.commit':
		'Las {tests, number} pruebas existentes pasan en la compilación de Rust, que va al mismo ritmo que Zig. Confirmaré el portado, enviaré la rama y abriré una PR.',
	'website.demo.story.coordinator.commitDescription':
		'Confirmar el portado, enviar la rama y abrir la PR',
	'website.demo.story.tab.part': 'Parte {part}',
	'website.demo.story.tab.build': 'Compilación y pruebas',
	'website.demo.story.coordinator.done':
		'PR #{pr} abierta: el entorno de ejecución en Rust, y pasan las {tests, number} pruebas existentes.',
	'website.demo.story.lead.prompt':
		'Porta a Rust los {count} módulos de {file}, con un subagente por módulo: inicia cada uno con {start} y espéralos como indica su línea «Siguiente». Cuando todos los módulos pasen sus pruebas existentes, informa con {report}.',
	'website.demo.story.lead.task': 'Portado, parte {part}',
	'website.demo.story.lead.plan':
		'{count} módulos. Iniciaré un subagente para cada uno en un terminal hijo.',
	'website.demo.story.lead.waiting': 'Los subagentes están portando. Esperaré a cada uno de ellos.',
	'website.demo.story.lead.background':
		'La espera sigue en segundo plano; la retomaré cuando termine.',
	'website.demo.story.lead.report':
		'La parte {part} está terminada: {count} módulos en Rust, y pasan sus {tests, number} pruebas existentes.',
	'website.demo.story.lead.reportShape': 'La parte {part} está terminada: …',
	'website.demo.story.lead.done': 'He informado a Claude Code: la parte {part} está terminada.',
	'website.demo.story.sub.prompt':
		'Porta src/{module} a Rust; estará terminado cuando pasen sus pruebas existentes',
	'website.demo.story.sub.task': 'Portar {module}',
	'website.demo.story.sub.shared': 'Añadiré zeroed_aligned a crates/bridge/src/alloc.rs.',
	'website.demo.story.sub.done':
		'src/{module} portado: pasan sus {tests, number} pruebas existentes.',
	'website.demo.note.onePrompt':
		'Un solo prompt a Claude Code: portar de Zig a Rust un entorno de ejecución de JavaScript de unas 68.000 líneas.',
	'website.demo.note.leads':
		'Claude crea un árbol de trabajo e inicia tres agentes principales, OpenCode, Antigravity CLI y Codex: tres pestañas, una parte cada una.',
	'website.demo.note.children':
		'Cada agente principal abre 16 terminales hijos: 48 subagentes, uno por módulo.',
	'website.demo.note.subAgents':
		'La barra lateral sigue a los 48 bajo sus agentes principales, desde que trabajan hasta que terminan.',
	'website.demo.note.work':
		'Cada subagente lee el Zig, escribe el Rust y lo corrige hasta que pasan cargo build y las pruebas del módulo.',
	'website.demo.note.build':
		'Una pestaña «Compilación y pruebas» recompila el entorno de ejecución con cada cambio y ejecuta todas las pruebas con cada compilación.',
	'website.demo.note.needsYou':
		'Un subagente te necesita: quiere cambiar el asignador de memoria que comparten todos los módulos.',
	'website.demo.note.approve': 'Ábrelo y aprueba el cambio ahí mismo.',
	'website.demo.note.verified':
		'Horas después, todas las partes están terminadas: las 10.864 pruebas pasan en la compilación de Rust, que va al mismo ritmo que Zig.',
	'website.demo.note.sourceControl': 'Control de código fuente muestra cada módulo portado.',
	'website.demo.note.diff':
		'Abre cualquier archivo para ver sus diferencias, como Buffer, ya en Rust.',
	'website.demo.note.approveCommit':
		'Una sola aprobación: Claude confirma, envía la rama y abre la PR.',
	'website.demo.note.pr': 'Una sola PR para todo el portado.',
	'website.demo.note.tui':
		'La misma sesión en la interfaz de terminal: ejecuta orchbee en cualquier terminal.',
	'website.demo.note.cli':
		'Cada agente responde también al comando orchbee, para scripts y para otros agentes.',
	'website.demo.chapter.onePrompt': 'Un prompt, 48 subagentes',
	'website.demo.chapter.needsYou': 'Te necesita',
	'website.demo.chapter.review': 'Revisión y PR',
	'website.demo.chapter.interfaces': 'TUI y CLI',
	'website.demo.rail.label': 'Recorrido de la demostración',
	'website.demo.rail.play': 'Reproducir',
	'website.demo.rail.pause': 'Pausar',
	'website.demo.rail.chapters': 'Capítulos',
	'website.demo.rail.dark': 'Ventana oscura',
	'website.demo.title.waiting': '● {product} te necesita · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
