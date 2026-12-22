import type { WebsiteDemoMessageId } from '../en-US';

export const ptBRWebsiteDemoMessages = {
	'website.demo.failure.title': 'A demonstração parou',
	'website.demo.failure.description':
		'Algo nesta página falhou. Recarregue-a para iniciar a demonstração de novo.',
	'website.demo.failure.reload': 'Recarregar',
	'website.demo.cli.header.handle': 'IDENTIFICADOR',
	'website.demo.cli.header.agent': 'AGENTE',
	'website.demo.cli.header.name': 'NOME',
	'website.demo.cli.header.state': 'ESTADO',
	'website.demo.cli.header.directory': 'DIRETÓRIO',
	'website.demo.cli.state.idle': 'Ocioso',
	'website.demo.cli.state.working': 'Trabalhando',
	'website.demo.cli.state.blocked': 'Bloqueado',
	'website.demo.cli.state.done': 'Concluído',
	'website.demo.cli.moreAgents': 'Há mais sessões; continue com --cursor {cursor}',
	'website.demo.cli.started.here': '{product} iniciado no painel {panel}.',
	'website.demo.cli.started.child':
		'{product} iniciado em um novo terminal filho do painel {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Próximo passo: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} atendeu a {conditions} na sequência de estado {sequence} após {elapsed}ms',
	'website.demo.cli.noAgentThere':
		'Nenhum agente corresponde ao destino. Execute orchbee agent list para inspecionar os destinos atuais.',
	'website.demo.cli.agentsAmbiguous':
		'Mais de um agente corresponde. Escolha um dos candidatos atuais abaixo:',
	'website.demo.cli.noTarget':
		"Nenhum {resource} corresponde a {target}. Execute 'orchbee {resource} list' para ver os destinos válidos.",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read' requer {requirement}. Execute 'orchbee agent read --help'.",
	'website.demo.cli.invalidLimit':
		"Valor inválido {value} para '--limit' (esperado um número inteiro decimal de 1 a 100). Execute 'orchbee agent list --help'.",
	'website.demo.cli.invalidCursor':
		"Valor inválido {value} para '--cursor' (esperado o cursor inalterado retornado pelo mesmo comando e back-end). Execute 'orchbee agent list --help'.",
	'website.demo.cli.cursorRestart':
		'A lista de agentes mudou ou o cursor está obsoleto. Recomece com orchbee agent list sem --cursor.',
	'website.demo.cli.unknownCommand':
		'Esta demonstração não executa “{command}”. Execute orchbee --help para ver o que ela executa.',
	'website.demo.cli.worktreeOpened':
		'Espaço de trabalho associado\nOperação: {operation}\nEspaço de trabalho: {workspace}\nCaminho: {path}\nBranch: {branch}\nTerminal: started',
	'website.demo.cli.tabCreated': 'Aba “{label}” criada.',
	'website.demo.cli.tabRenamed': 'Aba renomeada para “{label}”.',
	'website.demo.cli.panelSplit': 'Painel dividido.',
	'website.demo.cli.receipt.tab': 'Aba',
	'website.demo.cli.receipt.panel': 'Painel',
	'website.demo.cli.receipt.newPanel': 'Novo painel',
	'website.demo.cli.receipt.label': 'Rótulo',
	'website.demo.cli.receipt.direction': 'Direção',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'iniciado ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Próximo passo: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'Enviado ao terminal {terminal}.',
	'website.demo.cli.promptSubmitted': 'Prompt enviado para {handle}.',
	'website.demo.cli.commandCompleted': 'Comando concluído com sucesso no terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Porte o runtime de Zig para Rust: divida os módulos em três partes, lideradas por OpenCode, Antigravity CLI e Codex, cada uma em uma aba, com um subagente por módulo, e abra um PR quando os testes existentes passarem',
	'website.demo.story.coordinator.task': 'Portar o runtime para Rust',
	'website.demo.story.coordinator.plan':
		'{modules} módulos, {lines, number} linhas de Zig. Vou dividi-los em três partes de tamanho parecido e iniciar o líder de cada parte em uma aba própria.',
	'website.demo.story.coordinator.tabs':
		'Vou adicionar uma aba {build}: um build de release a cada alteração, a suíte completa a cada novo build e a referência em Zig ao lado.',
	'website.demo.story.coordinator.waiting':
		'Os três líderes estão portando nas suas abas. Cada um vai reportar aqui quando a sua parte estiver pronta.',
	'website.demo.story.coordinator.ack':
		'A parte {part} chegou; {left, plural, one {uma parte ainda está sendo portada} other {# partes ainda estão sendo portadas}}.',
	'website.demo.story.coordinator.suite':
		'As três partes chegaram. Vou esperar a suíte completa no último build e depois rodar os benchmarks uma vez.',
	'website.demo.story.coordinator.commit':
		'Todos os {tests, number} testes existentes passam no build em Rust, e ele acompanha o ritmo do Zig. Vou fazer o commit do port, o push do branch e abrir um único PR.',
	'website.demo.story.coordinator.commitDescription':
		'Fazer o commit do port, o push do branch e abrir o PR',
	'website.demo.story.tab.part': 'Parte {part}',
	'website.demo.story.tab.build': 'Build e testes',
	'website.demo.story.coordinator.done':
		'PR #{pr} aberto: o runtime em Rust, e todos os {tests, number} testes existentes passam.',
	'website.demo.story.lead.prompt':
		'Porte os {count} módulos de {file} para Rust, um subagente por módulo: inicie cada um com {start} e depois espere por eles como a linha Próximo passo indicar. Quando todos os módulos passarem nos testes existentes, reporte com {report}.',
	'website.demo.story.lead.task': 'Port, parte {part}',
	'website.demo.story.lead.plan':
		'{count} módulos. Vou iniciar um subagente para cada um, em um terminal filho.',
	'website.demo.story.lead.waiting': 'Os subagentes estão portando. Vou esperar por cada um deles.',
	'website.demo.story.lead.background':
		'A espera continua em segundo plano; vou retomá-la quando terminar.',
	'website.demo.story.lead.report':
		'A parte {part} está pronta: {count} módulos em Rust, e todos os {tests, number} testes existentes deles passam.',
	'website.demo.story.lead.reportShape': 'A parte {part} está pronta: …',
	'website.demo.story.lead.done': 'Reportado ao Claude Code: a parte {part} está pronta.',
	'website.demo.story.sub.prompt':
		'Porte src/{module} para Rust; está pronto quando os testes existentes dele passarem',
	'website.demo.story.sub.task': 'Portar {module}',
	'website.demo.story.sub.shared': 'Vou adicionar zeroed_aligned a crates/bridge/src/alloc.rs.',
	'website.demo.story.sub.done':
		'src/{module} portado: todos os {tests, number} testes existentes dele passam.',
	'website.demo.note.onePrompt':
		'Um único prompt para o Claude Code: portar um runtime de JavaScript de cerca de 68.000 linhas de Zig para Rust.',
	'website.demo.note.leads':
		'O Claude cria uma árvore de trabalho e inicia três agentes líderes, OpenCode, Antigravity CLI e Codex: três abas, uma parte para cada.',
	'website.demo.note.children':
		'Cada líder abre 16 terminais filhos: 48 subagentes, um por módulo.',
	'website.demo.note.subAgents':
		'A barra lateral acompanha todos os 48 sob seus líderes, do trabalho até a conclusão.',
	'website.demo.note.work':
		'Cada subagente lê o Zig, escreve o Rust e corrige até que o cargo build e os testes do módulo passem.',
	'website.demo.note.build':
		'Uma aba Build e testes recompila o runtime a cada alteração e roda a suíte completa a cada build.',
	'website.demo.note.needsYou':
		'Um subagente precisa de você: ele quer alterar o alocador que todos os módulos compartilham.',
	'website.demo.note.approve': 'Abra-o e aprove a alteração ali mesmo.',
	'website.demo.note.verified':
		'Horas depois, todas as partes estão prontas: os 10.864 testes passam no build em Rust, e ele acompanha o ritmo do Zig.',
	'website.demo.note.sourceControl': 'O Controle do Código-Fonte lista cada módulo portado.',
	'website.demo.note.diff':
		'Abra qualquer arquivo para ler o diff dele, como o Buffer, agora em Rust.',
	'website.demo.note.approveCommit':
		'Uma única aprovação: o Claude faz o commit, o push do branch e abre o PR.',
	'website.demo.note.pr': 'Um único PR para todo o port.',
	'website.demo.note.tui':
		'A mesma sessão na interface de terminal: rode orchbee em qualquer terminal.',
	'website.demo.note.cli':
		'Todos os agentes também respondem ao comando orchbee, para scripts e para outros agentes.',
	'website.demo.chapter.onePrompt': 'Um prompt, 48 subagentes',
	'website.demo.chapter.needsYou': 'Precisa de você',
	'website.demo.chapter.review': 'Revisão e PR',
	'website.demo.chapter.interfaces': 'TUI e CLI',
	'website.demo.rail.label': 'Tour da demonstração',
	'website.demo.rail.play': 'Reproduzir',
	'website.demo.rail.pause': 'Pausar',
	'website.demo.rail.chapters': 'Capítulos',
	'website.demo.rail.dark': 'Janela escura',
	'website.demo.title.waiting': '● {product} precisa de você · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
