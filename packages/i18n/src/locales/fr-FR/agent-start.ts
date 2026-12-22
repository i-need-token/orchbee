import type { AgentStartMessageId } from '../en-US';

export const frFRAgentStartMessages = {
	'agentStart.cancel': 'Annuler',
	'agentStart.detail.cantCheck': 'vérification impossible',
	'agentStart.detail.notFound': 'introuvable',
	'agentStart.fold.both': 'Autres agents introuvables ou non vérifiés : {count}',
	'agentStart.fold.cantCheck': 'Autres agents non vérifiables : {count}',
	'agentStart.fold.notFound': 'Autres agents introuvables sur cet ordinateur : {count}',
	'agentStart.group.cantCheck': 'Non vérifiés',
	'agentStart.group.installed': 'Installés',
	'agentStart.group.notChecked': 'Non vérifiés sur cette machine',
	'agentStart.group.notFound': 'Introuvables',
	'agentStart.group.notFoundOrCantCheck': 'Introuvables ou non vérifiés',
	'agentStart.group.recent': 'Récents',
	'agentStart.list': 'Agents',
	'agentStart.opensIn': 'Ouvrir dans',
	'agentStart.place.newTab': 'Nouvel onglet',
	'agentStart.place.newWorktree': 'Nouvel arbre de travail…',
	'agentStart.place.splitDown': 'Diviser vers le bas',
	'agentStart.place.splitRight': 'Diviser vers la droite',
	'agentStart.search': 'Rechercher',
	'agentStart.start': 'Démarrer',
	'agentStart.status.couldntCheck': 'Impossible de vérifier les agents installés',
	'agentStart.status.looking': 'Recherche des agents installés…',
	'agentStart.status.noMatch': 'Aucun agent ne correspond.',
	'agentStart.status.noInstalled': 'Aucun agent installé trouvé.',
	'agentStart.status.unsupported':
		'Le démarrage d’un agent n’est pas pris en charge sur cette plateforme.',
	'agentStart.title': 'Démarrer un agent',
	'agentStart.titleInWorkspace': 'Démarrer un agent dans {name}',
	'agentStart.unavailable.otherMachine':
		'Impossible de démarrer des agents sur une autre machine pour l’instant',
} as const satisfies Readonly<Partial<Record<AgentStartMessageId, string>>>;
