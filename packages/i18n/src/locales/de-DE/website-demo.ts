import type { WebsiteDemoMessageId } from '../en-US';

export const deDEWebsiteDemoMessages = {
	'website.demo.failure.title': 'Die Demo wurde angehalten',
	'website.demo.failure.description':
		'Auf dieser Seite ist ein Fehler aufgetreten. Laden Sie sie neu, um die Demo erneut zu starten.',
	'website.demo.failure.reload': 'Neu laden',
	'website.demo.cli.header.handle': 'HANDLE',
	'website.demo.cli.header.agent': 'AGENT',
	'website.demo.cli.header.name': 'NAME',
	'website.demo.cli.header.state': 'STATUS',
	'website.demo.cli.header.directory': 'VERZEICHNIS',
	'website.demo.cli.state.idle': 'Bereit',
	'website.demo.cli.state.working': 'Arbeitet',
	'website.demo.cli.state.blocked': 'Blockiert',
	'website.demo.cli.state.done': 'Fertig',
	'website.demo.cli.moreAgents': 'Es gibt weitere Sitzungen; fortsetzen mit --cursor {cursor}',
	'website.demo.cli.started.here': '{product} in Panel {panel} gestartet.',
	'website.demo.cli.started.child':
		'{product} in einem neuen Unterterminal von Panel {panel} gestartet (Terminal {terminal}).',
	'website.demo.cli.next': 'Weiter: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} hat {conditions} bei Statusfolgenummer {sequence} nach {elapsed} ms erreicht',
	'website.demo.cli.noAgentThere':
		'Kein Agent passt zum Ziel. Führen Sie orchbee agent list aus, um die aktuellen Ziele anzuzeigen.',
	'website.demo.cli.agentsAmbiguous':
		'Mehr als ein Agent passt. Wählen Sie unten einen der aktuellen Kandidaten:',
	'website.demo.cli.noTarget':
		'Kein {resource} passt zu {target}. Führen Sie „orchbee {resource} list“ aus, um gültige Ziele anzuzeigen.',
	'website.demo.cli.readNoTarget':
		'„orchbee agent read“ benötigt {requirement}. Führen Sie „orchbee agent read --help“ aus.',
	'website.demo.cli.invalidLimit':
		'Ungültiger Wert {value} für „--limit“ (erwartet wird eine Dezimalzahl von 1 bis 100). Führen Sie „orchbee agent list --help“ aus.',
	'website.demo.cli.invalidCursor':
		'Ungültiger Wert {value} für „--cursor“ (erwartet wird der unveränderte Cursor, den derselbe Befehl und dasselbe Backend zurückgegeben haben). Führen Sie „orchbee agent list --help“ aus.',
	'website.demo.cli.cursorRestart':
		'Die Agentenliste hat sich geändert oder ihr Cursor ist veraltet. Starten Sie orchbee agent list erneut ohne --cursor.',
	'website.demo.cli.unknownCommand':
		'Diese Demo führt „{command}“ nicht aus. Führen Sie orchbee --help aus, um zu sehen, was sie ausführt.',
	'website.demo.cli.worktreeOpened':
		'Arbeitsbereich verknüpft\nVorgang: {operation}\nArbeitsbereich: {workspace}\nPfad: {path}\nBranch: {branch}\nTerminal: started',
	'website.demo.cli.tabCreated': 'Tab „{label}“ erstellt.',
	'website.demo.cli.tabRenamed': 'Tab in „{label}“ umbenannt.',
	'website.demo.cli.panelSplit': 'Panel geteilt.',
	'website.demo.cli.receipt.tab': 'Tab',
	'website.demo.cli.receipt.panel': 'Panel',
	'website.demo.cli.receipt.newPanel': 'Neues Panel',
	'website.demo.cli.receipt.label': 'Bezeichnung',
	'website.demo.cli.receipt.direction': 'Richtung',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'gestartet ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Weiter: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'An Terminal {terminal} gesendet.',
	'website.demo.cli.promptSubmitted': 'Prompt an {handle} übermittelt.',
	'website.demo.cli.commandCompleted': 'Befehl in Terminal {terminal} erfolgreich abgeschlossen.',
	'website.demo.story.coordinator.prompt':
		'Portiere die Runtime von Zig nach Rust: Teile die Module in drei Teile auf, geleitet von OpenCode, Antigravity CLI und Codex in je einem eigenen Tab, ein Sub-Agent pro Modul, und öffne einen PR, sobald die bestehenden Tests bestehen',
	'website.demo.story.coordinator.task': 'Runtime nach Rust portieren',
	'website.demo.story.coordinator.plan':
		'{modules} Module, {lines, number} Zeilen Zig. Ich teile sie in drei etwa gleich große Teile auf und starte den leitenden Agenten jedes Teils in einem eigenen Tab.',
	'website.demo.story.coordinator.tabs':
		'Ich füge einen Tab „{build}“ hinzu: ein Release-Build bei jeder Änderung, die gesamte Testsuite bei jedem neuen Build und die Zig-Baseline daneben.',
	'website.demo.story.coordinator.waiting':
		'Die drei leitenden Agenten portieren in ihren Tabs. Jeder meldet sich hier, sobald sein Teil fertig ist.',
	'website.demo.story.coordinator.ack':
		'Teil {part} ist fertig; {left, plural, one {ein Teil wird} other {# Teile werden}} noch portiert.',
	'website.demo.story.coordinator.suite':
		'Alle drei Teile sind fertig. Ich warte auf die gesamte Testsuite des letzten Builds und führe dann einmal die Benchmarks aus.',
	'website.demo.story.coordinator.commit':
		'Alle {tests, number} bestehenden Tests bestehen mit dem Rust-Build, und er hält mit Zig Schritt. Ich committe die Portierung, pushe den Branch und öffne einen PR.',
	'website.demo.story.coordinator.commitDescription':
		'Portierung committen, Branch pushen und PR öffnen',
	'website.demo.story.tab.part': 'Teil {part}',
	'website.demo.story.tab.build': 'Build & Test',
	'website.demo.story.coordinator.done':
		'PR #{pr} geöffnet: die Runtime in Rust, und alle {tests, number} bestehenden Tests bestehen.',
	'website.demo.story.lead.prompt':
		'Portiere die {count} Module in {file} nach Rust, ein Sub-Agent pro Modul: Starte jeden mit {start} und warte dann auf sie, wie es die Weiter-Zeile angibt. Sobald jedes Modul seine bestehenden Tests besteht, melde dich mit {report}.',
	'website.demo.story.lead.task': 'Portierung, Teil {part}',
	'website.demo.story.lead.plan':
		'{count} Module. Ich starte für jedes einen Sub-Agenten in einem Unterterminal.',
	'website.demo.story.lead.waiting': 'Die Sub-Agenten portieren. Ich warte auf jeden von ihnen.',
	'website.demo.story.lead.background':
		'Das Warten läuft im Hintergrund weiter; ich mache weiter, sobald es endet.',
	'website.demo.story.lead.report':
		'Teil {part} ist fertig: {count} Module in Rust, und alle {tests, number} ihrer bestehenden Tests bestehen.',
	'website.demo.story.lead.reportShape': 'Teil {part} ist fertig: …',
	'website.demo.story.lead.done': 'An Claude Code gemeldet: Teil {part} ist fertig.',
	'website.demo.story.sub.prompt':
		'Portiere src/{module} nach Rust; fertig, sobald seine bestehenden Tests bestehen',
	'website.demo.story.sub.task': '{module} portieren',
	'website.demo.story.sub.shared': 'Ich füge zeroed_aligned zu crates/bridge/src/alloc.rs hinzu.',
	'website.demo.story.sub.done':
		'src/{module} portiert: alle {tests, number} bestehenden Tests bestehen.',
	'website.demo.note.onePrompt':
		'Ein Prompt an Claude Code: eine JavaScript-Runtime mit rund 68.000 Zeilen von Zig nach Rust portieren.',
	'website.demo.note.leads':
		'Claude legt einen Worktree an und startet drei leitende Agenten, OpenCode, Antigravity CLI und Codex: drei Tabs, je ein Teil.',
	'website.demo.note.children':
		'Jeder leitende Agent öffnet 16 Unterterminals: 48 Sub-Agenten, einer pro Modul.',
	'website.demo.note.subAgents':
		'Die Seitenleiste verfolgt alle 48 unter ihren leitenden Agenten, von „Arbeitet“ bis „Fertig“.',
	'website.demo.note.work':
		'Jeder Sub-Agent liest das Zig, schreibt das Rust und korrigiert es, bis cargo build und die Tests des Moduls bestehen.',
	'website.demo.note.build':
		'Ein Tab „Build & Test“ baut die Runtime bei jeder Änderung neu und führt bei jedem Build die gesamte Testsuite aus.',
	'website.demo.note.needsYou':
		'Ein Sub-Agent braucht Sie: Er möchte den Allokator ändern, den alle Module gemeinsam nutzen.',
	'website.demo.note.approve': 'Öffnen Sie ihn und genehmigen Sie die Änderung direkt dort.',
	'website.demo.note.verified':
		'Stunden später ist jeder Teil fertig: Alle 10.864 Tests bestehen mit dem Rust-Build, und er hält mit Zig Schritt.',
	'website.demo.note.sourceControl': 'Die Quellcodeverwaltung listet jedes portierte Modul auf.',
	'website.demo.note.diff':
		'Öffnen Sie eine beliebige Datei, um ihren Diff zu lesen, etwa Buffer, jetzt in Rust.',
	'website.demo.note.approveCommit':
		'Eine Genehmigung: Claude committet, pusht den Branch und öffnet den PR.',
	'website.demo.note.pr': 'Ein PR für die gesamte Portierung.',
	'website.demo.note.tui':
		'Dieselbe Sitzung in der Terminaloberfläche: Führen Sie orchbee in einem beliebigen Terminal aus.',
	'website.demo.note.cli':
		'Jeder Agent lässt sich auch mit dem Befehl orchbee steuern, für Skripte und für andere Agenten.',
	'website.demo.chapter.onePrompt': 'Ein Prompt, 48 Sub-Agenten',
	'website.demo.chapter.needsYou': 'Braucht Sie',
	'website.demo.chapter.review': 'Prüfung & PR',
	'website.demo.chapter.interfaces': 'TUI & CLI',
	'website.demo.rail.label': 'Demo-Tour',
	'website.demo.rail.play': 'Abspielen',
	'website.demo.rail.pause': 'Pausieren',
	'website.demo.rail.chapters': 'Kapitel',
	'website.demo.rail.dark': 'Dunkles Fenster',
	'website.demo.title.waiting': '● {product} braucht Sie · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
