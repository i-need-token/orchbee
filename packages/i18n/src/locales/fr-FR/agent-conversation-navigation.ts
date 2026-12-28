import type { AgentConversationNavigationMessageId } from '../en-US';

export const frFRAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action} ({reason})',
	'agentConversationNavigation.announce.error': 'Erreur : {text}',
	'agentConversationNavigation.announce.turnEnded': 'Le tour est terminé',
	'agentConversationNavigation.backToPlace': 'Revenir où vous étiez',
	'agentConversationNavigation.conversation.continue': 'Continuer cette conversation',
	'agentConversationNavigation.conversation.continueFailed': 'La conversation n’a pas repris',
	'agentConversationNavigation.conversation.copyFailed': 'Impossible de copier cette conversation',
	'agentConversationNavigation.conversation.earlier': 'Ouvrir une conversation précédente',
	'agentConversationNavigation.conversation.gone': 'elle a peut-être été supprimée',
	'agentConversationNavigation.conversation.new': 'Nouvelle conversation',
	'agentConversationNavigation.conversation.newFailed': 'Aucune nouvelle conversation n’a démarré',
	'agentConversationNavigation.conversation.openAgain': 'Rouvrir {agent}',
	'agentConversationNavigation.conversation.openAgainFailed': '{agent} ne s’est pas ouvert',
	'agentConversationNavigation.conversation.previous': 'Revenir à la conversation précédente',
	'agentConversationNavigation.conversation.previousFailed':
		'Impossible de revenir à la conversation précédente',
	'agentConversationNavigation.conversation.resumeFailed':
		'Cette conversation ne s’est pas ouverte',
	'agentConversationNavigation.earlier.all': 'Tout afficher',
	'agentConversationNavigation.earlier.current': 'Actuelle',
	'agentConversationNavigation.earlier.failed':
		'Impossible de lister les conversations précédentes',
	'agentConversationNavigation.earlier.group.month': '30 derniers jours',
	'agentConversationNavigation.earlier.group.older': 'Plus anciennes',
	'agentConversationNavigation.earlier.group.today': 'Aujourd’hui',
	'agentConversationNavigation.earlier.group.week': '7 derniers jours',
	'agentConversationNavigation.earlier.group.yesterday': 'Hier',
	'agentConversationNavigation.earlier.inTab': 'Ouvrir dans un nouvel onglet',
	'agentConversationNavigation.earlier.inTab.command':
		'Une commande est en cours, la conversation s’ouvrira dans un nouvel onglet',
	'agentConversationNavigation.earlier.inTab.queue':
		'Des messages sont en attente, la conversation s’ouvrira dans un nouvel onglet',
	'agentConversationNavigation.earlier.inTab.starting':
		'{agent} démarre encore, la conversation s’ouvrira dans un nouvel onglet',
	'agentConversationNavigation.earlier.inTab.subagents':
		'Des sous-agents travaillent encore, la conversation s’ouvrira dans un nouvel onglet',
	'agentConversationNavigation.earlier.inTab.turn':
		'Ce tour est en cours, la conversation s’ouvrira dans un nouvel onglet',
	'agentConversationNavigation.earlier.label': 'Conversations précédentes',
	'agentConversationNavigation.earlier.lastActive': 'Dernière activité {ago} ({time})',
	'agentConversationNavigation.earlier.loading': 'Recherche des conversations précédentes…',
	'agentConversationNavigation.earlier.manage': 'Gérer les conversations…',
	'agentConversationNavigation.earlier.manageFailed':
		'Impossible d’ouvrir la liste des conversations',
	'agentConversationNavigation.earlier.menu': 'Ouvrir une conversation précédente…',
	'agentConversationNavigation.earlier.noMatch': 'Aucune conversation ne correspond',
	'agentConversationNavigation.earlier.none': 'Aucune conversation précédente dans ce dossier',
	'agentConversationNavigation.earlier.older':
		'Les conversations plus anciennes ne sont pas listées',
	'agentConversationNavigation.earlier.open': 'Ouverte',
	'agentConversationNavigation.earlier.openOutside': 'Ouverte hors d’Orchbee',
	'agentConversationNavigation.earlier.search': 'Rechercher des conversations',
	'agentConversationNavigation.earlier.untitled': 'Conversation sans titre',
	'agentConversationNavigation.earlier.you': 'Vous : {text}',
	'agentConversationNavigation.elsewhere.copy': 'Continuer dans une copie',
	'agentConversationNavigation.elsewhere.outside':
		'Cette conversation est aussi ouverte hors d’Orchbee. Là-bas, {agent} ne saura pas ce que vous envoyez ici.',
	'agentConversationNavigation.elsewhere.show': 'Aller à cet onglet',
	'agentConversationNavigation.elsewhere.tab':
		'Cette conversation est aussi ouverte dans un autre onglet. Là-bas, {agent} ne saura pas ce que vous envoyez ici.',
	'agentConversationNavigation.file.copyPath': 'Copier le chemin',
	'agentConversationNavigation.file.open': 'Ouvrir',
	'agentConversationNavigation.file.reveal': 'Afficher dans la barre de fichiers',
	'agentConversationNavigation.find': 'Rechercher',
	'agentConversationNavigation.find.close': 'Fermer',
	'agentConversationNavigation.find.label': 'Rechercher dans la conversation',
	'agentConversationNavigation.find.next': 'Résultat suivant',
	'agentConversationNavigation.find.none': 'Aucun résultat',
	'agentConversationNavigation.find.outputs': 'Chercher aussi dans les sorties et la réflexion',
	'agentConversationNavigation.find.position': '{index} sur {total}',
	'agentConversationNavigation.find.previous': 'Résultat précédent',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {Recherche…} one {# pour l’instant…} other {# pour l’instant…}}',
	'agentConversationNavigation.message.next': 'Votre message suivant',
	'agentConversationNavigation.message.previous': 'Votre message précédent',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'Pull request',
	'agentConversationNavigation.start.title': 'Que doit faire {agent} dans {folder} ?',
	'agentConversationNavigation.start.titleNoFolder': 'Que doit faire {agent} ?',
	'agentConversationNavigation.start.worktreeOf': 'un nouvel arbre de travail de {folder}',
	'agentConversationNavigation.statusLine': 'Ligne d’état',
	'agentConversationNavigation.statusLine.copy': 'Copier',
	'agentConversationNavigation.statusLine.hide': 'Masquer la ligne d’état',
	'agentConversationNavigation.step.running': 'En cours',
	'agentConversationNavigation.switch.afterCommand':
		'Pour changer de conversation, attendez la fin de la commande en cours',
	'agentConversationNavigation.switch.afterQueue':
		'Pour changer de conversation, attendez l’envoi des messages en attente',
	'agentConversationNavigation.switch.afterSubagents':
		'Pour changer de conversation, attendez que les sous-agents terminent',
	'agentConversationNavigation.switch.afterTurn':
		'Pour changer de conversation, attendez la fin de ce tour',
	'agentConversationNavigation.switch.alreadyNew': 'Cette conversation est déjà nouvelle',
	'agentConversationNavigation.switch.underWay': 'Changement de conversation…',
	'agentConversationNavigation.unopened.busy': 'Orchbee est occupé. Rouvrez-la dans un instant',
	'agentConversationNavigation.unopened.failed':
		'Orchbee n’a pas pu démarrer {agent} dans ce dossier. Vérifiez que le dossier existe toujours, puis rouvrez la conversation',
	'agentConversationNavigation.unopened.notSent':
		'Orchbee a perdu sa connexion. Une fois qu’elle sera rétablie, rouvrez la conversation',
	'agentConversationNavigation.unopened.terminalTooOld':
		'Une ancienne version d’Orchbee tourne encore en arrière-plan, {agent} n’a donc pas pu démarrer. Redémarrez Orchbee, puis rouvrez la conversation',
	'agentConversationNavigation.unopened.unavailable':
		'Orchbee ne peut pas démarrer {agent} pour le moment. Rouvrez la conversation dans un instant',
	'agentConversationNavigation.unopened.unknown':
		'Orchbee a perdu sa connexion en démarrant {agent}. Si {agent} ne démarre pas, rouvrez la conversation',
	'agentConversationNavigation.unopened.unsupportedShell':
		'{agent} ne peut pas démarrer avec votre profil de lancement par défaut. Dans {place}, choisissez « {button} » pour un profil PowerShell, zsh, bash ou fish 3.1+, puis rouvrez la conversation',
} as const satisfies Readonly<Partial<Record<AgentConversationNavigationMessageId, string>>>;
