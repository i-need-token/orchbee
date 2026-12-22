import type { AgentStartMessageId } from '../en-US';

export const deDEAgentStartMessages = {
	'agentStart.cancel': 'Abbrechen',
	'agentStart.detail.cantCheck': 'nicht prüfbar',
	'agentStart.detail.notFound': 'nicht gefunden',
	'agentStart.fold.both': '{count} weitere nicht gefunden oder nicht geprüft',
	'agentStart.fold.cantCheck': '{count} weitere konnten nicht geprüft werden',
	'agentStart.fold.notFound': '{count} weitere nicht auf diesem Computer gefunden',
	'agentStart.group.cantCheck': 'Nicht geprüft',
	'agentStart.group.installed': 'Installiert',
	'agentStart.group.notChecked': 'Auf dieser Maschine nicht geprüft',
	'agentStart.group.notFound': 'Nicht gefunden',
	'agentStart.group.notFoundOrCantCheck': 'Nicht gefunden oder nicht geprüft',
	'agentStart.group.recent': 'Zuletzt verwendet',
	'agentStart.list': 'Agenten',
	'agentStart.opensIn': 'Öffnen in',
	'agentStart.place.newTab': 'Neuer Tab',
	'agentStart.place.newWorktree': 'Neuer Worktree…',
	'agentStart.place.splitDown': 'Nach unten teilen',
	'agentStart.place.splitRight': 'Nach rechts teilen',
	'agentStart.search': 'Suchen',
	'agentStart.start': 'Starten',
	'agentStart.status.couldntCheck': 'Installierte Agenten konnten nicht geprüft werden',
	'agentStart.status.looking': 'Installierte Agenten werden gesucht…',
	'agentStart.status.noMatch': 'Kein passender Agent.',
	'agentStart.status.noInstalled': 'Keine installierten Agenten gefunden.',
	'agentStart.status.unsupported':
		'Das Starten eines Agenten wird auf dieser Plattform nicht unterstützt.',
	'agentStart.title': 'Agent starten',
	'agentStart.titleInWorkspace': 'Agent in {name} starten',
	'agentStart.unavailable.otherMachine':
		'Agenten können noch nicht auf einer anderen Maschine starten',
} as const satisfies Readonly<Partial<Record<AgentStartMessageId, string>>>;
