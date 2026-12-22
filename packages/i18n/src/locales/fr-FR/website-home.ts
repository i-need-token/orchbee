import type { WebsiteHomeMessageId } from '../en-US';

export const frFRWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orchestrez tous vos agents. Un seul espace.',
	'website.home.metaDescription':
		'Lancez Claude Code, Codex, Antigravity CLI et 30 autres agents en même temps, et laissez-les s’orchestrer entre eux. Gratuit et open source.',
	'website.home.title': '<lead>Orchestrez tous vos agents.</lead> <rest>Un seul espace.</rest>',
	'website.home.lead':
		'Lancez Claude Code, Codex, Antigravity CLI et 30 autres agents en même temps, et laissez-les s’orchestrer entre eux.',
	'website.home.starOnGitHub': 'Mettre une étoile sur GitHub',
	'website.home.star': 'Étoile',
	'website.home.facts': 'Gratuit et <repo>open source</repo> · Windows · Sans\u00A0télémétrie',
	'website.home.factsMacos':
		'Gratuit et <repo>open source</repo> · Windows et macOS · Sans\u00A0télémétrie',
	'website.home.factsLinux':
		'Gratuit et <repo>open source</repo> · Windows et Linux · Sans\u00A0télémétrie',
	'website.home.factsAll':
		'Gratuit et <repo>open source</repo> · Windows, macOS et Linux · Sans\u00A0télémétrie',
	'website.home.story.label': 'Démo d’Orchbee',
	'website.home.story.steps': 'Étapes',
	'website.home.story.step': 'Étape {number}',
	'website.home.story.dark': 'Fenêtre sombre',
	'website.home.story.starLead': 'Ça vous plaît ?',
	'website.home.story.onePrompt':
		'<b>Un seul prompt à Claude Code.</b> Trois agents chefs de file, un par onglet, lancent 48 sous-agents.',
	'website.home.story.work':
		'<b>Un terminal pour chaque sous-agent.</b> Chacun porte un module de Zig vers Rust.',
	'website.home.story.sidebar':
		'<b>Les deux barres latérales suivent les 48.</b> Dans l’application comme dans le terminal, sous leurs chefs de file.',
	'website.home.story.build':
		'<b>Un onglet Build et tests</b> relance le build et toute la suite à chaque modification.',
	'website.home.story.needsYou':
		'<b>Un sous-agent a besoin de vous.</b> Son onglet le signale, et vous l’approuvez sur place.',
	'website.home.story.verified':
		'<b>Fermez la fenêtre, les agents continuent.</b> Quelques heures plus tard, les 10\u00A0864 tests passent tous.',
	'website.home.story.review':
		'<b>Rouvrez-la pour faire la revue.</b> Le contrôle de code source liste chaque module ; un clic affiche ses différences.',
	'website.home.story.pullRequest':
		'<b>Approuvez depuis l’une ou l’autre fenêtre.</b> Claude Code crée le commit, le pousse et ouvre une seule pull request.',
	'website.home.story.terminalInterface':
		'<b>La même session dans le terminal.</b> Lancez orchbee dans le terminal de votre choix.',
	'website.home.story.commandLine':
		'<b>Et en ligne de commande,</b> où les scripts et les autres agents peuvent joindre chaque agent.',
	'website.home.features.label': 'Ce que fait Orchbee',
	'website.home.features.orchestration':
		'<b>Les agents s’orchestrent entre eux.</b> Un agent en lance d’autres, confie à chacun une partie du travail et attend qu’ils aient terminé.',
	'website.home.features.orchestration.window':
		'Claude Code et les trois agents qu’il a lancés, dans l’application de bureau',
	'website.home.features.subAgents':
		'<b>Chaque sous-agent dans son propre terminal.</b> Un agent lance chacun d’eux dans un terminal enfant de son panneau, et la barre latérale les liste sous lui avec leur état.',
	'website.home.features.subAgents.window':
		'Codex et les sous-agents qu’il a lancés dans des terminaux enfants, dans l’application de bureau',
	'website.home.features.session':
		'<b>Une session, trois accès.</b> L’application de bureau, l’interface en terminal et la ligne de commande donnent accès aux mêmes agents.',
	'website.home.features.session.window':
		'La même session dans l’application de bureau, l’interface en terminal et la ligne de commande',
	'website.home.features.machines':
		'<b>Vos autres ordinateurs, dans la même session.</b> Ajoutez-en un auquel vous accédez par SSH, et un espace de travail, un onglet ou un simple terminal peut s’y exécuter.',
	'website.home.features.machines.window':
		'Des espaces de travail et des terminaux sur cet ordinateur et deux autres, dans l’application de bureau',
	'website.home.features.review':
		'<b>Passez en revue chaque modification dans l’application de bureau.</b> La barre de fichiers liste les fichiers de l’espace de travail, et le contrôle de code source chaque modification avec ses différences.',
	'website.home.features.review.window':
		'Des différences et le contrôle de code source dans la barre de fichiers de l’application de bureau',
	'website.home.features.search':
		'<b>Trouvez n’importe quel agent, espace de travail, action ou paramètre.</b> La recherche de l’application de bureau et de l’interface en terminal place en tête les agents qui vous attendent, et l’application de bureau trouve aussi les fichiers.',
	'website.home.features.search.window':
		'La recherche dans l’application de bureau, avec en premier résultat l’agent qui vous attend',
	'website.home.features.states': 'Voyez d’un coup d’œil quel agent a besoin de vous.',
	'website.home.features.background': 'Fermez la fenêtre, les agents continuent de travailler.',
	'website.home.features.agents':
		'Claude Code, Codex et plus de 30 autres CLI d’agents s’exécutent tels quels.',
	'website.home.install.kicker': 'bêta',
	'website.home.install.title': 'Installation',
	'website.home.install.lead':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) ; les versions macOS et Linux sont en préparation.',
	'website.home.install.releaseNotes': '{version} · Notes de version',
	'website.home.install.leadMacos':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) et macOS 13 ou version ultérieure ; les versions Linux sont en préparation.',
	'website.home.install.leadLinux':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) et Linux (x86_64 et ARM64) ; les versions macOS sont en préparation.',
	'website.home.install.leadAll':
		'Orchbee est en bêta. Il fonctionne sous Windows (x86_64), macOS 13 ou version ultérieure et Linux (x86_64 et ARM64).',
	'website.home.install.source': 'Récupérez le code source et installez ses dépendances',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Nécessite Git, Node.js 22+, Corepack, Rust 1.97.0 et Zig 0.16.0.',
	'website.home.install.sourceStart': 'Lancez l’application de bureau',
	'website.home.install.sourceNote':
		'Les applications précompilées ne sont pas encore disponibles ; cette méthode compile à partir du code source.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
