import type { DesktopTrayMessageId } from '../en-US';

export const frFRDesktopTrayMessages = {
	'desktop.tray.agent': '{name} — {status}',
	'desktop.tray.attentionCount':
		'{count, plural, one {# agent requiert votre attention} other {# agents requièrent votre attention}}',
	'desktop.tray.notice.body':
		'{terminals, plural, one {# terminal continue de fonctionner.} other {# terminaux continuent de fonctionner.}} Cliquez sur l’icône Orchbee en bas à droite pour rouvrir la fenêtre, ou cliquez dessus avec le bouton droit pour arrêter toutes les sessions et quitter.',
	'desktop.tray.notice.menuBarBody':
		'{terminals, plural, one {# terminal continue de fonctionner.} other {# terminaux continuent de fonctionner.}} Cliquez sur Orchbee dans le Dock pour rouvrir la fenêtre, ou cliquez sur l’icône Orchbee dans la barre des menus pour arrêter toutes les sessions et quitter.',
	'desktop.tray.notice.panelBody':
		'{terminals, plural, one {# terminal continue de fonctionner.} other {# terminaux continuent de fonctionner.}} Ouvrez à nouveau Orchbee pour y revenir, ou utilisez l’icône Orchbee du tableau de bord pour arrêter toutes les sessions et quitter.',
	'desktop.tray.notice.title': '{application} continue de s’exécuter en arrière-plan',
	'desktop.tray.open': 'Ouvrir Orchbee',
	'desktop.tray.quitAll': 'Arrêter toutes les sessions et quitter…',
	'desktop.tray.quitAll.cancel': 'Annuler',
	'desktop.tray.quitAll.confirm': 'Tout arrêter et quitter',
	'desktop.tray.quitAll.detail':
		'{terminals, plural, =0 {Aucun terminal n’est en cours d’exécution} one {# terminal va s’arrêter} other {# terminaux vont s’arrêter}}{agents, plural, =0 {.} one {, dont # agent en cours de travail.} other {, dont # agents en cours de travail.}} La disposition et les répertoires de travail sont conservés, mais pas le contenu des écrans ni le travail en cours des agents.',
	'desktop.tray.quitAll.failure.busy': 'Un autre arrêt de cette session est déjà en cours.',
	'desktop.tray.quitAll.failure.close': 'Fermer',
	'desktop.tray.quitAll.failure.notSent':
		'Impossible de joindre la session ; elle n’a donc pas été arrêtée.',
	'desktop.tray.quitAll.failure.refused': 'La session a refusé l’arrêt et continue de s’exécuter.',
	'desktop.tray.quitAll.failure.session': '{session} : {reason}',
	'desktop.tray.quitAll.failure.sessionsTitle': 'Impossible d’arrêter toutes les sessions',
	'desktop.tray.quitAll.failure.stopFailed':
		'La session a commencé à s’arrêter mais n’a pas pu terminer ; certains terminaux sont peut-être encore en cours d’exécution.',
	'desktop.tray.quitAll.failure.title': 'Impossible d’arrêter la session',
	'desktop.tray.quitAll.failure.unconfirmed':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'desktop.tray.quitAll.failure.unmanaged':
		'Cette session ne peut pas être arrêtée depuis Orchbee.',
	'desktop.tray.quitAll.stopping': 'Arrêt de toutes les sessions…',
	'desktop.tray.quitAll.title': 'Arrêter toutes les sessions et quitter Orchbee ?',
	'desktop.tray.quitKeepRunning': 'Quitter Orchbee',
	'desktop.tray.status.session': '{status} · {session}',
	'desktop.tray.tooltip': '{application} · {status}',
} as const satisfies Readonly<Partial<Record<DesktopTrayMessageId, string>>>;
