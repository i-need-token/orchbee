import type { WebsiteDemoMessageId } from '../en-US';

export const ptPTWebsiteDemoMessages = {
	'website.demo.failure.title': 'A demonstração parou',
	'website.demo.failure.description':
		'Algo falhou nesta página. Recarregar a página para recomeçar a demonstração.',
	'website.demo.failure.reload': 'Recarregar',
	'website.demo.cli.header.handle': 'IDENTIFICADOR',
	'website.demo.cli.header.agent': 'AGENTE',
	'website.demo.cli.header.name': 'NOME',
	'website.demo.cli.header.state': 'ESTADO',
	'website.demo.cli.header.directory': 'DIRETÓRIO',
	'website.demo.cli.state.idle': 'Inativo',
	'website.demo.cli.state.working': 'A trabalhar',
	'website.demo.cli.state.blocked': 'Bloqueado',
	'website.demo.cli.state.done': 'Concluído',
	'website.demo.cli.moreAgents': 'Existem mais sessões; continuar com --cursor {cursor}',
	'website.demo.cli.started.here': '{product} iniciado no painel {panel}.',
	'website.demo.cli.started.child':
		'{product} iniciado num novo terminal filho do painel {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Seguinte: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} correspondeu a {conditions} na sequência de estado {sequence} após {elapsed}ms',
	'website.demo.cli.noAgentThere':
		'Nenhum agente corresponde ao destino. Executar orchbee agent list para inspecionar os destinos atuais.',
	'website.demo.cli.agentsAmbiguous':
		'Mais do que um agente corresponde. Escolher um dos candidatos atuais abaixo:',
	'website.demo.cli.noTarget':
		"Nenhum {resource} corresponde a {target}. Executar 'orchbee {resource} list' para ver os destinos válidos.",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read' requer {requirement}. Executar 'orchbee agent read --help'.",
	'website.demo.cli.invalidLimit':
		"Valor inválido {value} para '--limit' (era esperado um número inteiro decimal de 1 a 100). Executar 'orchbee agent list --help'.",
	'website.demo.cli.invalidCursor':
		"Valor inválido {value} para '--cursor' (era esperado o cursor inalterado devolvido pelo mesmo comando e back-end). Executar 'orchbee agent list --help'.",
	'website.demo.cli.cursorRestart':
		'A lista de agentes mudou ou o cursor está obsoleto. Recomeçar com orchbee agent list sem --cursor.',
	'website.demo.cli.unknownCommand':
		'Esta demonstração não executa "{command}". Executar orchbee --help para ver o que executa.',
	'website.demo.cli.worktreeOpened':
		'Espaço de trabalho associado\nOperação: {operation}\nEspaço de trabalho: {workspace}\nCaminho: {path}\nRamo: {branch}\nTerminal: started',
	'website.demo.cli.tabCreated': 'Separador "{label}" criado.',
	'website.demo.cli.tabRenamed': 'Nome do separador alterado para "{label}".',
	'website.demo.cli.panelSplit': 'Painel dividido.',
	'website.demo.cli.receipt.tab': 'Separador',
	'website.demo.cli.receipt.panel': 'Painel',
	'website.demo.cli.receipt.newPanel': 'Novo painel',
	'website.demo.cli.receipt.label': 'Etiqueta',
	'website.demo.cli.receipt.direction': 'Direção',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'iniciado ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Seguinte: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'Enviado para o terminal {terminal}.',
	'website.demo.cli.promptSubmitted': 'Prompt submetido a {handle}.',
	'website.demo.cli.commandCompleted': 'Comando concluído com êxito no terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Migra o runtime de Zig para Rust: divide os módulos em três partes, lideradas pelo OpenCode, pelo Antigravity CLI e pelo Codex, cada um no seu separador, um subagente por módulo, e abre um PR quando os testes existentes passarem',
	'website.demo.story.coordinator.task': 'Migrar o runtime para Rust',
	'website.demo.story.coordinator.plan':
		'{modules} módulos, {lines, number} linhas de Zig. Vou dividi-los em três partes de tamanho semelhante e iniciar o agente principal de cada parte num separador próprio.',
	'website.demo.story.coordinator.tabs':
		'Vou adicionar um separador {build}: uma compilação release a cada alteração, o conjunto completo de testes a cada nova compilação e a referência de Zig ao lado.',
	'website.demo.story.coordinator.waiting':
		'Os três agentes principais estão a migrar nos respetivos separadores. Cada um vai reportar aqui quando terminar a sua parte.',
	'website.demo.story.coordinator.ack':
		'A parte {part} está concluída; {left, plural, one {uma parte ainda está a ser migrada} other {# partes ainda estão a ser migradas}}.',
	'website.demo.story.coordinator.suite':
		'As três partes estão concluídas. Vou esperar pelo conjunto completo de testes na última compilação e depois executar os benchmarks uma vez.',
	'website.demo.story.coordinator.commit':
		'Todos os {tests, number} testes existentes passam na compilação em Rust, e o desempenho acompanha o de Zig. Vou fazer commit da migração, fazer push do ramo e abrir um PR.',
	'website.demo.story.coordinator.commitDescription':
		'Fazer commit da migração, push do ramo e abrir o PR',
	'website.demo.story.tab.part': 'Parte {part}',
	'website.demo.story.tab.build': 'Compilar e testar',
	'website.demo.story.coordinator.done':
		'Abri o PR #{pr}: o runtime em Rust, e todos os {tests, number} testes existentes passam.',
	'website.demo.story.lead.prompt':
		'Migra os {count} módulos em {file} para Rust, um subagente por módulo: inicia cada um com {start} e depois espera por eles como indica a linha Seguinte. Quando todos os módulos passarem os testes existentes, reporta com {report}.',
	'website.demo.story.lead.task': 'Migração, parte {part}',
	'website.demo.story.lead.plan':
		'{count} módulos. Vou iniciar um subagente para cada um, num terminal filho.',
	'website.demo.story.lead.waiting': 'Os subagentes estão a migrar. Vou esperar por cada um deles.',
	'website.demo.story.lead.background':
		'A espera continua em segundo plano; retomo quando terminar.',
	'website.demo.story.lead.report':
		'A parte {part} está concluída: {count} módulos em Rust, e todos os {tests, number} testes existentes passam.',
	'website.demo.story.lead.reportShape': 'A parte {part} está concluída: …',
	'website.demo.story.lead.done': 'Reportado ao Claude Code: a parte {part} está concluída.',
	'website.demo.story.sub.prompt':
		'Migra src/{module} para Rust; está concluído quando os testes existentes passarem',
	'website.demo.story.sub.task': 'Migrar {module}',
	'website.demo.story.sub.shared': 'Vou adicionar zeroed_aligned a crates/bridge/src/alloc.rs.',
	'website.demo.story.sub.done':
		'src/{module} migrado: todos os {tests, number} testes existentes passam.',
	'website.demo.note.onePrompt':
		'Um único pedido ao Claude Code: migrar de Zig para Rust um runtime de JavaScript com cerca de 68\u00A0000 linhas.',
	'website.demo.note.leads':
		'O Claude cria uma árvore de trabalho e inicia três agentes principais, OpenCode, Antigravity CLI e Codex: três separadores, uma parte cada.',
	'website.demo.note.children':
		'Cada agente principal abre 16 terminais filhos: 48 subagentes, um por módulo.',
	'website.demo.note.subAgents':
		'A barra lateral acompanha os 48 sob os respetivos agentes principais, de «a trabalhar» a «concluído».',
	'website.demo.note.work':
		'Cada subagente lê o Zig, escreve o Rust e corrige-o até o cargo build e os testes do módulo passarem.',
	'website.demo.note.build':
		'Um separador «Compilar e testar» recompila o runtime a cada alteração e executa o conjunto completo de testes em cada compilação.',
	'website.demo.note.needsYou':
		'Um subagente precisa de si: quer alterar o alocador partilhado por todos os módulos.',
	'website.demo.note.approve': 'Basta abri-lo e aprovar a alteração ali mesmo.',
	'website.demo.note.verified':
		'Horas depois, todas as partes estão concluídas: os 10\u00A0864 testes passam na compilação em Rust, e o desempenho acompanha o de Zig.',
	'website.demo.note.sourceControl': 'O Controlo de Código-Fonte lista todos os módulos migrados.',
	'website.demo.note.diff':
		'Basta abrir qualquer ficheiro para ver as diferenças, como o Buffer, agora em Rust.',
	'website.demo.note.approveCommit':
		'Uma única aprovação: o Claude faz commit, push do ramo e abre o PR.',
	'website.demo.note.pr': 'Um único PR para toda a migração.',
	'website.demo.note.tui':
		'A mesma sessão na interface de terminal: basta executar orchbee em qualquer terminal.',
	'website.demo.note.cli':
		'Todos os agentes respondem também ao comando orchbee, para scripts e para outros agentes.',
	'website.demo.chapter.onePrompt': 'Um pedido, 48 subagentes',
	'website.demo.chapter.needsYou': 'Precisa de si',
	'website.demo.chapter.review': 'Revisão e PR',
	'website.demo.chapter.interfaces': 'TUI e CLI',
	'website.demo.rail.label': 'Visita guiada da demonstração',
	'website.demo.rail.play': 'Reproduzir',
	'website.demo.rail.pause': 'Pausa',
	'website.demo.rail.chapters': 'Capítulos',
	'website.demo.rail.dark': 'Janela escura',
	'website.demo.title.waiting': '● {product} precisa de si · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
