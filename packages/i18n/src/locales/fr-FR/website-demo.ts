import type { WebsiteDemoMessageId } from '../en-US';

export const frFRWebsiteDemoMessages = {
	'website.demo.failure.title': 'La démo s’est arrêtée',
	'website.demo.failure.description':
		'Un problème est survenu sur cette page. Rechargez-la pour relancer la démo.',
	'website.demo.failure.reload': 'Recharger',
	'website.demo.cli.header.handle': 'IDENTIFIANT',
	'website.demo.cli.header.agent': 'AGENT',
	'website.demo.cli.header.name': 'NOM',
	'website.demo.cli.header.state': 'ÉTAT',
	'website.demo.cli.header.directory': 'RÉPERTOIRE',
	'website.demo.cli.state.idle': 'Inactif',
	'website.demo.cli.state.working': 'Au travail',
	'website.demo.cli.state.blocked': 'Bloqué',
	'website.demo.cli.state.done': 'Terminé',
	'website.demo.cli.moreAgents': 'D’autres sessions existent ; continuez avec --cursor {cursor}',
	'website.demo.cli.started.here': '{product} démarré dans le panneau {panel}.',
	'website.demo.cli.started.child':
		'{product} démarré dans un nouveau terminal enfant du panneau {panel} (terminal {terminal}).',
	'website.demo.cli.next': 'Étape suivante : orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle} a atteint {conditions} à la séquence d’état {sequence} après {elapsed} ms',
	'website.demo.cli.noAgentThere':
		'Aucun agent ne correspond à la cible. Exécutez orchbee agent list pour examiner les cibles actuelles.',
	'website.demo.cli.agentsAmbiguous':
		'Plusieurs agents correspondent. Choisissez l’un des candidats actuels ci-dessous :',
	'website.demo.cli.noTarget':
		'Aucun {resource} ne correspond à {target}. Exécutez « orchbee {resource} list » pour voir les cibles valides.',
	'website.demo.cli.readNoTarget':
		'« orchbee agent read » nécessite {requirement}. Exécutez « orchbee agent read --help ».',
	'website.demo.cli.invalidLimit':
		'Valeur {value} non valide pour « --limit » (entier décimal de 1 à 100 attendu). Exécutez « orchbee agent list --help ».',
	'website.demo.cli.invalidCursor':
		'Valeur {value} non valide pour « --cursor » (le curseur renvoyé par la même commande et le même backend est attendu, sans modification). Exécutez « orchbee agent list --help ».',
	'website.demo.cli.cursorRestart':
		'La liste des agents a changé ou son curseur est obsolète. Relancez orchbee agent list sans --cursor.',
	'website.demo.cli.unknownCommand':
		'Cette démo n’exécute pas « {command} ». Exécutez orchbee --help pour voir ce qu’elle exécute.',
	'website.demo.cli.worktreeOpened':
		'Espace de travail associé\nOpération : {operation}\nEspace de travail : {workspace}\nChemin : {path}\nBranche : {branch}\nTerminal : started',
	'website.demo.cli.tabCreated': 'Onglet « {label} » créé.',
	'website.demo.cli.tabRenamed': 'Onglet renommé en « {label} ».',
	'website.demo.cli.panelSplit': 'Panneau divisé.',
	'website.demo.cli.receipt.tab': 'Onglet',
	'website.demo.cli.receipt.panel': 'Panneau',
	'website.demo.cli.receipt.newPanel': 'Nouveau panneau',
	'website.demo.cli.receipt.label': 'Libellé',
	'website.demo.cli.receipt.direction': 'Direction',
	'website.demo.cli.receipt.terminal': 'Terminal',
	'website.demo.cli.receipt.started': 'démarré ({columns}x{rows})',
	'website.demo.cli.receipt.next': 'Étape suivante : orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'Envoyé au terminal {terminal}.',
	'website.demo.cli.promptSubmitted': 'Prompt envoyé à {handle}.',
	'website.demo.cli.commandCompleted': 'Commande terminée avec succès dans le terminal {terminal}.',
	'website.demo.story.coordinator.prompt':
		'Portez le runtime de Zig vers Rust : répartissez les modules en trois parties, menées par OpenCode, Antigravity CLI et Codex, chacun dans un onglet, avec un sous-agent par module, et ouvrez une PR une fois que les tests existants passent',
	'website.demo.story.coordinator.task': 'Porter le runtime vers Rust',
	'website.demo.story.coordinator.plan':
		'{modules} modules, {lines, number} lignes de Zig. Je vais les répartir en trois parties de taille à peu près égale et lancer le chef de file de chaque partie dans son propre onglet.',
	'website.demo.story.coordinator.tabs':
		'Je vais ajouter un onglet « {build} » : un build release à chaque modification, la suite complète à chaque nouveau build, et la référence Zig à côté.',
	'website.demo.story.coordinator.waiting':
		'Les trois chefs de file portent leur partie dans leurs onglets. Chacun me fera son rapport ici une fois sa partie terminée.',
	'website.demo.story.coordinator.ack':
		'La partie {part} est terminée ; {left, plural, one {une partie est encore en cours de portage} other {# parties sont encore en cours de portage}}.',
	'website.demo.story.coordinator.suite':
		'Les trois parties sont terminées. J’attends la suite complète sur le dernier build, puis je lance les benchmarks une fois.',
	'website.demo.story.coordinator.commit':
		'Les {tests, number} tests existants passent tous sur le build Rust, qui tient le rythme de Zig. Je vais créer le commit du portage, pousser la branche et ouvrir une seule PR.',
	'website.demo.story.coordinator.commitDescription':
		'Créer le commit du portage, pousser la branche et ouvrir la PR',
	'website.demo.story.tab.part': 'Partie {part}',
	'website.demo.story.tab.build': 'Build et tests',
	'website.demo.story.coordinator.done':
		'PR #{pr} ouverte : le runtime en Rust, et les {tests, number} tests existants passent tous.',
	'website.demo.story.lead.prompt':
		'Portez les {count} modules de {file} vers Rust, avec un sous-agent par module : lancez chacun avec {start}, puis attendez-les comme l’indique sa ligne « Étape suivante ». Une fois que chaque module passe ses tests existants, faites votre rapport avec {report}.',
	'website.demo.story.lead.task': 'Portage, partie {part}',
	'website.demo.story.lead.plan':
		'{count} modules. Je vais lancer un sous-agent pour chacun, dans un terminal enfant.',
	'website.demo.story.lead.waiting':
		'Les sous-agents sont en plein portage. Je vais attendre chacun d’eux.',
	'website.demo.story.lead.background':
		'L’attente continue en arrière-plan ; je reprendrai quand elle se terminera.',
	'website.demo.story.lead.report':
		'La partie {part} est terminée : {count} modules en Rust, et leurs {tests, number} tests existants passent tous.',
	'website.demo.story.lead.reportShape': 'La partie {part} est terminée : …',
	'website.demo.story.lead.done': 'Rapport envoyé à Claude Code : la partie {part} est terminée.',
	'website.demo.story.sub.prompt':
		'Portez src/{module} vers Rust ; c’est terminé quand ses tests existants passent',
	'website.demo.story.sub.task': 'Porter {module}',
	'website.demo.story.sub.shared': 'Je vais ajouter zeroed_aligned à crates/bridge/src/alloc.rs.',
	'website.demo.story.sub.done':
		'src/{module} porté : ses {tests, number} tests existants passent tous.',
	'website.demo.note.onePrompt':
		'Un seul prompt à Claude Code : porter de Zig vers Rust un runtime JavaScript d’environ 68\u00A0000 lignes.',
	'website.demo.note.leads':
		'Claude crée un arbre de travail et lance trois agents chefs de file, OpenCode, Antigravity CLI et Codex : trois onglets, une partie chacun.',
	'website.demo.note.children':
		'Chaque chef de file ouvre 16 terminaux enfants : 48 sous-agents, un par module.',
	'website.demo.note.subAgents':
		'La barre latérale suit les 48 sous leurs chefs de file, du travail en cours jusqu’à la fin.',
	'website.demo.note.work':
		'Chaque sous-agent lit le Zig, écrit le Rust et le corrige jusqu’à ce que cargo build et les tests du module passent.',
	'website.demo.note.build':
		'Un onglet « Build et tests » recompile le runtime à chaque modification et exécute la suite complète sur chaque build.',
	'website.demo.note.needsYou':
		'Un sous-agent a besoin de vous : il veut modifier l’allocateur que partagent tous les modules.',
	'website.demo.note.approve': 'Ouvrez-le et approuvez la modification sur place.',
	'website.demo.note.verified':
		'Quelques heures plus tard, toutes les parties sont terminées : les 10\u00A0864 tests passent sur le build Rust, qui tient le rythme de Zig.',
	'website.demo.note.sourceControl': 'Le contrôle de code source liste chaque module porté.',
	'website.demo.note.diff':
		'Ouvrez n’importe quel fichier pour lire ses différences, comme Buffer, désormais en Rust.',
	'website.demo.note.approveCommit':
		'Une seule approbation : Claude crée le commit, pousse la branche et ouvre la PR.',
	'website.demo.note.pr': 'Une seule PR pour tout le portage.',
	'website.demo.note.tui':
		'La même session dans l’interface en terminal : lancez orchbee dans n’importe quel terminal.',
	'website.demo.note.cli':
		'Chaque agent répond aussi à la commande orchbee, pour les scripts comme pour les autres agents.',
	'website.demo.chapter.onePrompt': 'Un prompt, 48 sous-agents',
	'website.demo.chapter.needsYou': 'Besoin de vous',
	'website.demo.chapter.review': 'Revue et PR',
	'website.demo.chapter.interfaces': 'TUI et CLI',
	'website.demo.rail.label': 'Visite guidée de la démo',
	'website.demo.rail.play': 'Lecture',
	'website.demo.rail.pause': 'Pause',
	'website.demo.rail.chapters': 'Chapitres',
	'website.demo.rail.dark': 'Fenêtre sombre',
	'website.demo.title.waiting': '● {product} a besoin de vous · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
