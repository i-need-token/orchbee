import type { WorkbenchMessageId } from '../en-US';

export const frFRWorkbenchMessages = {
	'workbench.launch.machineDisconnected':
		'La machine de cet espace de travail est déconnectée. Pour la connecter, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'workbench.launch.requestTooLarge':
		'Impossible de démarrer le terminal ; raccourcissez les arguments ou les variables d’environnement du programme dans Paramètres.',
	'workbench.launch.terminalLimitReached':
		'Cette session a atteint sa limite de 1 024 terminaux. Fermez des terminaux pour en ouvrir de nouveaux.',
	'workbench.machines.change': 'Changer de machine',
	'workbench.machines.changeDisconnected':
		'Cette machine est déconnectée. Pour la connecter, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'workbench.machines.changeDisconnectedNoFolder':
		'Cette machine est déconnectée, et cet espace de travail n’y a pas encore de dossier. Pour la connecter, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'workbench.machines.changeDisconnectedNoFolderNamed':
		'La machine {machine} est déconnectée, et cet espace de travail n’y a pas encore de dossier. Pour la connecter, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'workbench.machines.disconnectedNamed':
		'La machine {machine} est déconnectée. Pour la connecter, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'workbench.machines.changeFailed': 'Impossible de changer de machine.',
	'workbench.machines.moveAlong':
		'Déplacer aussi {terminals, plural, =0 {} one {# terminal inactif} other {# terminaux inactifs}}{both, select, true { et } other {}}{pages, plural, =0 {} one {# page web} other {# pages web}}',
	'workbench.machines.moveAlongUntold':
		'Déplacer aussi ses terminaux inactifs{pages, plural, =0 {} one { et # page web} other { et # pages web}}',
	'workbench.machines.moveConfirm': 'Déplacer',
	'workbench.machines.moveLeft':
		'{failed, plural, =0 {} other {Impossible de déplacer {failedNames}{reason, select, disconnected { ; {machine} est déconnectée} limit { ; cette session a atteint sa limite de terminaux} other {}}.}}{running, plural, =0 {} one {{failed, plural, =0 {} other { }}{runningNames} exécute maintenant quelque chose et reste donc sur place.} other {{failed, plural, =0 {} other { }}{runningNames} exécutent maintenant quelque chose et restent donc sur place.}}',
	'workbench.machines.moveName': '« {name} »{count, plural, =1 {} other { (#)}}',
	'workbench.machines.moveNamesMore': '{count, plural, one {# autre} other {# autres}}',
	'workbench.machines.moveNewTerminals': 'Les nouveaux terminaux s’y ouvriront.',
	'workbench.machines.movePages':
		'{count, plural, one {{names} se recharge là-bas.} other {{names} se rechargent là-bas.}}',
	'workbench.machines.moveReading': 'Recherche des terminaux inactifs…',
	'workbench.machines.moveRunning':
		'{count, plural, one {{names} exécute quelque chose et reste sur place.} other {{names} exécutent quelque chose et restent sur place.}}',
	'workbench.machines.moveTerminals':
		'{count, plural, one {{names} redémarre là-bas, sans sa sortie précédente.} other {{names} redémarrent là-bas, sans leur sortie précédente.}}',
	'workbench.machines.moveTitle': 'Déplacer « {workspace} » vers {machine} ?',
	'workbench.machines.moveTitleHere': 'Déplacer « {workspace} » vers cet ordinateur ?',
	'workbench.machines.moveUnknown':
		'{count, plural, one {Impossible de savoir si {names} est inactif : il reste sur place.} other {Impossible de savoir si {names} sont inactifs : ils restent sur place.}}',
	'workbench.machines.moveUntold':
		'Les terminaux qui exécutent quelque chose restent sur place ; les autres redémarrent là-bas, sans leur sortie précédente.',
	'workbench.machines.restart': 'Redémarrer',
	'workbench.machines.restartStops': '{program} sera arrêté. Les fichiers ne sont pas déplacés.',
	'workbench.machines.restartStopsProgram':
		'Le programme qui s’y exécute sera arrêté. Les fichiers ne sont pas déplacés.',
	'workbench.machines.restartTitle': 'Redémarrer ce terminal sur {machine} ?',
	'workbench.machines.restartTitleHere': 'Redémarrer ce terminal sur cet ordinateur ?',
	'workbench.machines.terminals': '{count, plural, one {# terminal} other {# terminaux}}',
	'workbench.workspaces.moveToProject': 'Déplacer vers un projet',
	'workbench.workspaces.createProject': 'Déplacer vers un nouveau projet',
	'workbench.workspaces.ungroup': 'Retirer du projet',
	'workbench.workspaces.menu.close': 'Fermer',
	'workbench.workspaces.menu.newProject': 'Nouveau projet…',
	'workbench.workspaces.menu.rename': 'Renommer',
	'workbench.workspaces.rename.title': 'Renommer l’espace de travail',
	'workbench.projects.menu.dissolve': 'Dissocier',
	'workbench.projects.menu.rename': 'Renommer',
	'workbench.projects.rename.title': 'Renommer le projet',
	'workbench.names.required': 'Saisissez un nom.',
	'workbench.names.tooLong': 'Utilisez 512 caractères au maximum.',
	'workbench.names.renameSubmit': 'Renommer',
	'workbench.panels.rename.title': 'Renommer le panneau',
	'workbench.panels.rename.menu': 'Renommer',
	'workbench.panels.rename.help': 'Laissez vide pour reprendre le nom d’origine.',
	'workbench.projects.closeAll': 'Fermer tous les espaces de travail',
	'workbench.projects.close.closing': 'Fermeture des espaces de travail du projet · {label}',
	'workbench.projects.closeAll.description':
		'Met fin à tous les terminaux des espaces de travail de « {name} ». Le projet, les branches et les extractions sont conservés.',
	'workbench.projects.closeAll.title':
		'{count, plural, =0 {Fermer les espaces de travail ?} =1 {Fermer l’espace de travail ?} other {Fermer # espaces de travail ?}}',
	'workbench.sidebar.items.newWorkspace': 'Nouvel espace de travail',
	'workbench.projects.new.name': 'Nom',
	'workbench.projects.new.title': 'Nouveau projet',
	'workbench.actions.categories.navigation': 'Navigation',
	'workbench.actions.categories.panels': 'Panneaux',
	'workbench.actions.categories.projects': 'Projets',
	'workbench.actions.categories.search': 'Recherche',
	'workbench.actions.categories.terminal': 'Terminal',
	'workbench.actions.categories.tabs': 'Onglets',
	'workbench.actions.categories.view': 'Affichage',
	'workbench.focus.actions.activeTerminal': 'Focus sur le terminal actif',
	'workbench.focus.actions.nextRegion': 'Focus sur la région suivante',
	'workbench.focus.actions.previousRegion': 'Focus sur la région précédente',
	'workbench.focus.actions.sidebar': 'Focus sur la barre latérale',
	'workbench.focus.actions.tabStrip': 'Focus sur la barre d’onglets',
	'workbench.terminal.actions.closeActive': 'Fermer le terminal actif',
	'workbench.terminal.actions.fontSize.decrease': 'Diminuer la taille de police du terminal',
	'workbench.terminal.actions.fontSize.increase': 'Augmenter la taille de police du terminal',
	'workbench.terminal.actions.fontSize.reset': 'Réinitialiser la taille de police du terminal',
	'workbench.rail.label': 'Projets',
	'workbench.rail.new': 'Nouveau',
	'workbench.rail.allWorkspaces': 'Tous les espaces de travail',
	'workbench.rail.recents': 'Espaces de travail hors projet',
	'workbench.rail.scopeState': '{scope}, {state}',
	'workbench.rail.more': 'Paramètres et plus',
	'workbench.rail.more.inBrowser': '{name}, s’ouvre dans le navigateur système',
	'workbench.rail.more.shortcuts': 'Raccourcis clavier',
	'workbench.rail.more.whatsNew': 'Quoi de neuf',
	'workbench.rail.more.x': 'X (Twitter)',
	'workbench.sidebar.productName': 'Orchbee',
	'workbench.sidebar.label': 'Navigation du Workbench',
	'workbench.sidebar.actions.hide': 'Masquer la barre latérale',
	'workbench.sidebar.actions.show': 'Afficher la barre latérale',
	'workbench.sidebar.actions.toggle': 'Afficher/masquer la barre latérale',
	'workbench.sidebar.items.newTerminal': 'Nouveau terminal',
	'workbench.sidebar.items.search': 'Rechercher',
	'workbench.sidebar.items.settings': 'Paramètres',
	'workbench.settings.actions.openSetting': 'Ouvrir le paramètre',
	'workbench.settings.actions.openFile': 'Ouvrir le fichier de paramètres',
	'workbench.sidebar.items.shortcuts': 'Raccourcis',
	'workbench.sidebar.items.update': 'Mettre à jour',
	'workbench.sidebar.items.updateTooltip':
		'Passer à Orchbee {version}. Les terminaux continuent de s’exécuter.',
	'workbench.repository.star': 'Mettre une étoile sur GitHub',
	'workbench.repository.starButton': 'Mettre une étoile',
	'workbench.repository.starHint':
		'Orchbee vous plaît ? Une étoile sur GitHub aide d’autres personnes à le découvrir.',
	'workbench.update.downloading': 'Téléchargement d’Orchbee {version}…',
	'workbench.update.downloadingProgress':
		'Téléchargement d’Orchbee {version}… {progress, number, percent}',
	'workbench.update.keepsRunning': 'Les terminaux et les agents continuent de s’exécuter.',
	'workbench.update.name': 'Passer à Orchbee {version}',
	'workbench.update.newVersionAt': '{place}, nouvelle version disponible',
	'workbench.update.notice.session': 'La session doit être mise à jour',
	'workbench.update.notice.title': 'Nouvelle version disponible',
	'workbench.update.stopped.backgroundPrograms':
		'En attente de la fin d’une commande configurée ou d’une tâche de plug-in.',
	'workbench.update.stopped.busy': 'En attente de la fin d’une autre mise à jour de la session.',
	'workbench.update.stopped.checkFailed': 'Impossible de rechercher des mises à jour.',
	'workbench.update.stopped.clients':
		'En attente de la fermeture d’une version antérieure d’Orchbee.',
	'workbench.update.stopped.downloadFailed': 'Échec du téléchargement.',
	'workbench.update.stopped.hostRequired':
		'En attente de votre accord : cette mise à jour redémarre tous les terminaux.',
	'workbench.update.stopped.installFailed': 'Impossible d’installer la mise à jour.',
	'workbench.update.stopped.launchFailed': 'Impossible d’ouvrir la nouvelle version.',
	'workbench.update.stopped.other': 'La mise à jour de la session n’a pas abouti.',
	'workbench.update.switching': 'Passage à Orchbee {version}…',
	'workbench.update.unavailable': 'Il n’y a rien à mettre à jour pour le moment.',
	'workbench.update.installing': 'Installation de la mise à jour…',
	'workbench.update.installFailed':
		'Impossible d’installer la mise à jour. Réessayez, ou exécutez orchbee update.',
	'workbench.update.failed':
		'Impossible d’ouvrir la nouvelle version. Appuyez sur Mettre à jour pour réessayer.',
	'workbench.update.failedSessionStopped':
		'Impossible d’ouvrir la nouvelle version après l’arrêt de la session. Appuyez sur Reconnecter pour la redémarrer.',
	'workbench.update.hostReplacementWithdrawn':
		'La session a été mise à jour entre-temps. Aucun terminal ne redémarre.',
	'workbench.update.waiting.backgroundPrograms':
		'La session exécute une version antérieure d’Orchbee pendant qu’une commande configurée ou une tâche de plug-in s’y exécute. Appuyez sur Mettre à jour une fois celle-ci terminée.',
	'workbench.update.waiting.backgroundProgramsByItself':
		'La session exécute une version antérieure d’Orchbee pendant qu’une commande configurée ou une tâche de plug-in s’y exécute. Une fois celle-ci terminée, la session se met à jour d’elle-même.',
	'workbench.update.waiting.busy':
		'La session exécute une version antérieure d’Orchbee pendant qu’une autre mise à jour de celle-ci est encore en cours. Appuyez sur Mettre à jour une fois cette mise à jour terminée.',
	'workbench.update.waiting.busyByItself':
		'La session exécute une version antérieure d’Orchbee pendant qu’une autre mise à jour de celle-ci est encore en cours. Une fois cette mise à jour terminée, la session se met à jour d’elle-même.',
	'workbench.update.waiting.clients':
		'La session exécute une version antérieure d’Orchbee, car une version antérieure d’Orchbee y est connectée. Quittez celle-ci, puis appuyez sur Mettre à jour.',
	'workbench.update.waiting.clientsByItself':
		'La session exécute une version antérieure d’Orchbee, car une version antérieure d’Orchbee y est connectée. Une fois que vous l’aurez quittée, la session se mettra à jour d’elle-même.',
	'workbench.update.waiting.hostRequired':
		'La mise à jour de la session redémarre tous les terminaux ; elle attend donc votre accord : appuyez sur Mettre à jour quand vous le souhaitez.',
	'workbench.update.waiting.other':
		'La session exécute encore une version antérieure d’Orchbee, car sa mise à jour n’a pas abouti. Appuyez sur Mettre à jour pour réessayer.',
	'workbench.update.machines':
		'Mise à jour d’Orchbee sur {count, plural, one {# machine} other {# machines}}…',
	'workbench.update.session.updating':
		'Mise à jour de la session vers Orchbee {version}. Les terminaux continuent de s’exécuter.',
	'workbench.update.session.backgroundPrograms':
		'La session exécute encore Orchbee {sessionVersion} pendant qu’une commande configurée ou une tâche de plug-in s’y exécute. Appuyez sur Mettre à jour une fois celle-ci terminée.',
	'workbench.update.session.backgroundProgramsByItself':
		'La session exécute encore Orchbee {sessionVersion} pendant qu’une commande configurée ou une tâche de plug-in s’y exécute. Une fois celle-ci terminée, la session se met à jour d’elle-même.',
	'workbench.update.session.busy':
		'La session exécute encore Orchbee {sessionVersion} pendant qu’une autre mise à jour de celle-ci est encore en cours. Appuyez sur Mettre à jour une fois cette mise à jour terminée.',
	'workbench.update.session.busyByItself':
		'La session exécute encore Orchbee {sessionVersion} pendant qu’une autre mise à jour de celle-ci est encore en cours. Une fois cette mise à jour terminée, la session se met à jour d’elle-même.',
	'workbench.update.session.clients':
		'La session exécute encore Orchbee {sessionVersion}, car une version antérieure d’Orchbee y est connectée. Quittez celle-ci, puis appuyez sur Mettre à jour.',
	'workbench.update.session.clientsByItself':
		'La session exécute encore Orchbee {sessionVersion}, car une version antérieure d’Orchbee y est connectée. Une fois que vous l’aurez quittée, la session se mettra à jour d’elle-même.',
	'workbench.update.session.hostRequired':
		'La session exécute encore Orchbee {sessionVersion}. Sa mise à jour redémarre tous les terminaux ; elle attend donc votre accord : appuyez sur Mettre à jour quand vous le souhaitez.',
	'workbench.update.session.other':
		'La session exécute encore Orchbee {sessionVersion}, car sa mise à jour n’a pas abouti. Appuyez sur Mettre à jour pour réessayer.',
	'workbench.update.terminalsLeft.notice':
		'{count, plural, offset:1 =1 {« {title} » ({workspace}) n’a pas pu passer à la nouvelle version. Il continue de s’exécuter sur l’ancienne.} one {« {title} » ({workspace}) et # autre terminal n’ont pas pu passer à la nouvelle version. Ils continuent de s’exécuter sur l’ancienne.} other {« {title} » ({workspace}) et # autres terminaux n’ont pas pu passer à la nouvelle version. Ils continuent de s’exécuter sur l’ancienne.}}',
	'workbench.update.terminalsLeft.action':
		'{count, plural, =1 {Afficher le terminal} other {Afficher les terminaux}}',
	'workbench.update.terminalsLeft.title': 'Terminaux sur l’ancienne version',
	'workbench.update.terminalsLeft.description':
		'Ils continuent de s’exécuter tels quels. En redémarrer un met fin au programme qu’il exécute. Un nouveau terminal démarre à sa place, dans son dossier, sur la nouvelle version. Si Restaurer les terminaux après un redémarrage est activé, il affiche la sortie précédente. Un agent pris en charge reprend plutôt sa conversation.',
	'workbench.update.terminalsLeft.goTo': 'Atteindre',
	'workbench.update.terminalsLeft.restart': 'Redémarrer',
	'workbench.update.terminalsLeft.restarting': 'Redémarrage…',
	'workbench.update.terminalsLeft.restartFailed':
		'Impossible de redémarrer. Il continue de s’exécuter sur l’ancienne version.',
	'workbench.update.terminalsLeft.restartAll': 'Tout redémarrer',
	'workbench.update.terminalsLeft.close': 'Fermer',
	'workbench.update.hostReplacement.title': 'Redémarrer les terminaux pour mettre à jour ?',
	'workbench.update.hostReplacement.description':
		'Cette mise à jour ne peut pas maintenir les terminaux en cours d’exécution. Chaque terminal redémarre dans son dossier, et les programmes qui s’y exécutent s’arrêtent.',
	'workbench.update.hostReplacement.confirm': 'Redémarrer',
	'workbench.actions.unavailable': 'Cette action n’est pas disponible pour le moment.',
	'workbench.tabs.rename.notApplied': 'Impossible de renommer l’onglet.',
	'workbench.tabs.move.notApplied': 'Impossible de déplacer l’onglet.',
	'workbench.tabs.move.menu': 'Déplacer vers',
	'workbench.tabs.move.action': 'Déplacer l’onglet vers…',
	'workbench.tabs.switch.notApplied': 'Impossible de changer d’onglet.',
	'workbench.panels.move.notApplied': 'Impossible de déplacer le panneau.',
	'workbench.panels.split.notApplied': 'Impossible de diviser le panneau.',
	'workbench.panels.split.limit':
		'Impossible de diviser ici : il y a déjà trop de divisions. Choisissez un autre emplacement ou un nouvel onglet.',
	'workbench.terminal.paths.notInserted': 'Impossible d’insérer les chemins dans le terminal.',
	'workbench.projects.create.notApplied': 'Impossible de créer le projet.',
	'workbench.projects.rename.notApplied': 'Impossible de renommer le projet.',
	'workbench.workspaces.rename.notApplied': 'Impossible de renommer l’espace de travail.',
	'workbench.workspaces.create.notApplied': 'Impossible de créer l’espace de travail.',
	'workbench.tab.close.notApplied': 'Impossible de fermer l’onglet.',
	'workbench.panel.close.notApplied': 'Impossible de fermer le panneau.',
	'workbench.sidebar.environment.development': 'Dév',
	'workbench.sidebar.environment.test': 'Test',
	'workbench.sidebar.environment.developmentCheckout':
		'Build de développement issu de l’extraction {checkout}',
	'workbench.sidebar.environment.testCheckout': 'Build de test issu de l’extraction {checkout}',
	'workbench.sidebar.sections.project': 'Espaces de travail',
	'workbench.sidebar.sections.recents': 'Espaces de travail',
	'workbench.recents.actions.collapse': 'Réduire les espaces de travail',
	'workbench.recents.actions.expand': 'Développer les espaces de travail',
	'workbench.recents.actions.toggleExpansion': 'Développer/réduire les espaces de travail',
	'workbench.sidebar.drop.endOfProjects': 'Fin des projets',
	'workbench.projects.actions.collapse': 'Réduire le projet',
	'workbench.projects.actions.create': 'Créer le projet',
	'workbench.projects.actions.createWorkspace': 'Nouvel espace de travail',
	'workbench.projects.actions.expand': 'Développer le projet',
	'workbench.projects.actions.manage': 'Gérer le projet…',
	'workbench.projects.actions.new': 'Nouveau projet…',
	'workbench.projects.actions.options': 'Options du projet',
	'workbench.projects.actions.remove': 'Dissocier',
	'workbench.projects.actions.reorder': 'Réorganiser le projet',
	'workbench.sidebar.actions.chooseScope': 'Choisir le projet affiché dans la barre latérale',
	'workbench.projects.actions.toggleExpansion': 'Développer/réduire le projet',
	'workbench.projects.create.description': 'Un terminal s’ouvre dans ce dossier.',
	'workbench.projects.create.path': 'Chemin du dossier',
	'workbench.projects.create.pathDescription':
		'Saisissez un chemin absolu. Le navigateur ne peut pas vérifier qu’il existe.',
	'workbench.projects.create.pathOnMachine':
		'Un dossier sur {machine}.{home, select, known { ~ est son dossier personnel.} other {}}',
	'workbench.projects.create.pathPlaceholder': '/path/to/project',
	'workbench.projects.create.title': 'Ouvrir un dossier',
	'workbench.projects.folderAcquisition.failure.busy':
		'Une autre sélection de dossier est déjà en cours.',
	'workbench.projects.folderAcquisition.failure.controlUnavailable':
		'La sélection de dossier de l’application de bureau n’est plus disponible. Réessayez une fois la fenêtre reconnectée.',
	'workbench.projects.folderAcquisition.failure.dialogFailed':
		'Impossible d’ouvrir le sélecteur de dossier du système.',
	'workbench.projects.folderAcquisition.failure.dismiss': 'OK',
	'workbench.projects.folderAcquisition.failure.title': 'Impossible d’ajouter le dossier',
	'workbench.projects.folderAcquisition.failure.validationFailed':
		'Impossible de vérifier le dossier sélectionné.',
	'workbench.resource.actions.cancel': 'Annuler',
	'workbench.resource.actions.close': 'Fermer',
	'workbench.resource.actions.create': 'Créer',
	'workbench.workspaces.actions.delete': 'Fermer l’espace de travail',
	'workbench.workspaces.actions.activate': 'Activer l’espace de travail',
	'workbench.workspaces.actions.manage': 'Gérer l’espace de travail…',
	'workbench.workspaces.actions.options': 'Options de l’espace de travail',
	'workbench.workspaces.actions.reorder': 'Réorganiser l’espace de travail',
	'workbench.workspaces.agents.actions.collapse':
		'Masquer {count, plural, one {# agent} other {# agents}} dans {workspace}',
	'workbench.workspaces.agents.actions.expand':
		'Afficher {count, plural, one {# agent} other {# agents}} dans {workspace}',
	'workbench.workspaces.agents.actions.navigate': 'Ouvrir l’agent',
	'workbench.workspaces.agents.count':
		'{count, plural, one {# agent actif} other {# agents actifs}}',
	'workbench.workspaces.agents.location': '{tab} · Panneau {panel} · {terminal}',
	'workbench.workspaces.agents.location.childTerminal': 'Terminal {position}',
	'workbench.workspaces.agents.location.primaryTerminal': 'Terminal principal',
	'workbench.workspaces.agents.navigationLabel': '{provider}, {status}, {location}',
	'workbench.workspaces.agents.navigationUnavailable': 'Cet agent n’est plus disponible',
	'workbench.workspaces.close.changed': 'Impossible de fermer l’espace de travail ; il a changé.',
	'workbench.workspaces.close.closing': 'Fermeture de l’espace de travail · {label}',
	'workbench.workspaces.confirmDelete.description':
		'Met fin à tous les terminaux de « {name} ». Les branches et les extractions sont conservées.',
	'workbench.workspaces.confirmDelete.title': 'Fermer l’espace de travail ?',
	'workbench.workspaces.empty.directory': 'Répertoire : {path}',
	'workbench.workspaces.empty.noDirectory': 'Aucun répertoire configuré.',
	'workbench.workspaces.empty.startAgent': 'Démarrer un agent',
	'workbench.workspaces.git.added':
		'{count, plural, one {# ligne ajoutée} other {# lignes ajoutées}}',
	'workbench.workspaces.git.removed':
		'{count, plural, one {# ligne supprimée} other {# lignes supprimées}}',
	'workbench.workspaces.machineBlocked': 'Bloquée',
	'workbench.workspaces.machineDisconnected': 'Déconnectée',
	'workbench.workspaces.names.default': 'Espace de travail',
	'workbench.workspaces.setup.directoryRefused.inaccessible': 'Ce dossier est inaccessible.',
	'workbench.workspaces.setup.directoryRefused.missing': 'Ce dossier n’existe pas.',
	'workbench.workspaces.setup.directoryRefused.notADirectory': 'Ce chemin n’est pas un dossier.',
	'workbench.workspaces.setup.directoryRefused.unavailable': 'Ce dossier ne peut pas être utilisé.',
	'workbench.workspaces.setup.directoryRefusedNotice.inaccessible':
		'Impossible d’utiliser {path} : le dossier est inaccessible.',
	'workbench.workspaces.setup.directoryRefusedNotice.missing':
		'Impossible d’utiliser {path} : le dossier n’existe pas.',
	'workbench.workspaces.setup.directoryRefusedNotice.notADirectory':
		'Impossible d’utiliser {path} : ce n’est pas un dossier.',
	'workbench.workspaces.setup.directoryRefusedNotice.unavailable': 'Impossible d’utiliser {path}.',
	'workbench.workspaces.setup.notApplied': 'Impossible d’appliquer la modification.',
	'workbench.workspaces.setup.outcomeUnknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'workbench.workspaces.setup.stale':
		'Impossible d’appliquer la modification, car un autre changement a eu lieu entre-temps.',
	'workbench.search.dialog.title': 'Rechercher dans Orchbee',
	'workbench.search.dialog.description':
		'Recherchez des agents, des espaces de travail, des actions, des paramètres et des fichiers, puis ouvrez ou exécutez le résultat sélectionné.',
	'workbench.search.filters.label': 'Filtres de recherche',
	'workbench.search.filters.all': 'Tout',
	'workbench.search.filters.agents': 'Agents',
	'workbench.search.filters.workspaces': 'Espaces de travail',
	'workbench.search.filters.actions': 'Actions',
	'workbench.search.filters.settings': 'Paramètres',
	'workbench.search.filters.files': 'Fichiers',
	'workbench.search.input.all':
		'Rechercher des agents, espaces de travail, actions, paramètres et fichiers…',
	'workbench.search.input.agents': 'Rechercher des agents…',
	'workbench.search.input.workspaces': 'Rechercher des espaces de travail…',
	'workbench.search.input.actions': 'Rechercher des actions…',
	'workbench.search.input.settings': 'Rechercher des paramètres…',
	'workbench.search.input.files': 'Rechercher des fichiers par nom…',
	'workbench.search.results.label': 'Résultats de la recherche',
	'workbench.search.results.count':
		'{count, plural, =0 {Aucun résultat} one {# résultat} other {# résultats}}',
	'workbench.search.searching': 'Recherche…',
	'workbench.search.groups.top': 'Meilleur résultat',
	'workbench.search.groups.recent': 'Récents',
	'workbench.search.groups.suggested': 'Suggestions',
	'workbench.search.groups.waiting': 'Vous attendent',
	'workbench.search.showAll.agents': 'Afficher les {count} agents',
	'workbench.search.showAll.workspaces': 'Afficher les {count} espaces de travail',
	'workbench.search.showAll.actions': 'Afficher les {count} actions',
	'workbench.search.showAll.settings': 'Afficher les {count} paramètres',
	'workbench.search.showAll.files': 'Afficher les {count} fichiers',
	'workbench.search.noMatch.all': 'Aucun résultat pour « {query} »',
	'workbench.search.noMatch.agents': 'Aucun agent ne correspond à « {query} »',
	'workbench.search.noMatch.workspaces': 'Aucun espace de travail ne correspond à « {query} »',
	'workbench.search.noMatch.actions': 'Aucune action ne correspond à « {query} »',
	'workbench.search.noMatch.settings': 'Aucun paramètre ne correspond à « {query} »',
	'workbench.search.noMatch.files': 'Aucun fichier ne correspond à « {query} »',
	'workbench.search.noMatch.options': 'Aucune option ne correspond à « {query} »',
	'workbench.search.searchAll':
		'{count, plural, =0 {Rechercher « {query} » partout} one {Rechercher « {query} » partout (# résultat)} other {Rechercher « {query} » partout (# résultats)}}',
	'workbench.search.find.terminal': 'Rechercher « {query} » dans le terminal',
	'workbench.search.find.files': 'Rechercher « {query} » dans les fichiers',
	'workbench.search.empty.all': 'Rien à afficher pour le moment',
	'workbench.search.empty.agents': 'Aucun agent',
	'workbench.search.empty.workspaces': 'Aucun espace de travail',
	'workbench.search.empty.actions': 'Aucune action',
	'workbench.search.empty.settings': 'Aucun paramètre',
	'workbench.search.empty.files': 'Saisissez un nom de fichier pour le trouver',
	'workbench.search.empty.filesIn': 'Saisissez un nom de fichier pour rechercher dans {workspace}',
	'workbench.search.goToLine.noEditor':
		'Ouvrez d’abord un éditeur de texte pour atteindre une ligne.',
	'workbench.search.providers.loading': 'Recherche dans {provider}…',
	'workbench.search.providers.failed': 'Impossible de rechercher dans {provider}.',
	'workbench.search.providers.retry': 'Réessayer',
	'workbench.search.providers.files': 'les fichiers',
	'workbench.search.files.offline':
		'La machine {machine} n’est pas connectée ; ses fichiers ne peuvent donc pas faire l’objet d’une recherche.',
	'workbench.search.files.limited':
		'Affichage des {count} premiers fichiers. Continuez à taper pour affiner les résultats.',
	'workbench.search.workspace.current': 'Actuel',
	'workbench.search.machine.notConnected': 'Non connectée',
	'workbench.notifications.close': 'Fermer la notification',
	'workbench.quickInput.busy': 'Traitement en cours…',
	'workbench.quickInput.cancel': 'Annuler',
	'workbench.quickInput.label': 'Saisie rapide',
	'workbench.quickInput.noMatches': 'Aucun élément correspondant',
	'workbench.quickInput.ok': 'OK',
	'workbench.quickInput.selectedCount': 'Sélectionnés : {count}',
	'workbench.quickInput.step': 'Étape {current} sur {total}',
	'workbench.search.actions.needsContext':
		'Ouvrez l’élément concerné avant d’exécuter cette action.',
	'workbench.search.arguments.prompt': 'Choisissez une option pour {action}',
	'workbench.search.arguments.placeholder': 'Rechercher des options…',
	'workbench.search.footer.select': 'Sélectionner',
	'workbench.search.footer.run': 'Exécuter',
	'workbench.search.footer.openSetting': 'Ouvrir dans Paramètres',
	'workbench.search.footer.openFile': 'Ouvrir le fichier',
	'workbench.search.footer.goToAgent': 'Aller à l’agent',
	'workbench.search.footer.switchWorkspace': 'Basculer vers l’espace de travail',
	'workbench.search.footer.showAll': 'Tout afficher',
	'workbench.search.footer.searchAll': 'Rechercher partout',
	'workbench.search.footer.find': 'Rechercher',
	'workbench.search.footer.filter': 'Filtrer',
	'workbench.search.footer.back': 'Retour',
	'workbench.search.footer.close': 'Fermer',
	'workbench.search.footer.confirm': 'Confirmer',
	'workbench.search.footer.toggle': 'Cocher/décocher',
	'workbench.panels.actions.cancel': 'Annuler',
	'workbench.panels.actions.close': 'Fermer',
	'workbench.panels.actions.equalize': 'Égaliser les panneaux',
	'workbench.panels.actions.maximize': 'Agrandir / Restaurer',
	'workbench.panels.actions.activateChild': 'Afficher le terminal',
	'workbench.panels.actions.showMainTerminal': 'Afficher le terminal principal',
	'workbench.panels.actions.selectNextChildTerminal': 'Sélectionner le terminal enfant suivant',
	'workbench.panels.actions.selectPreviousChildTerminal':
		'Sélectionner le terminal enfant précédent',
	'workbench.panels.actions.toggleChildTerminal': 'Afficher/masquer le terminal enfant',
	'workbench.panels.actions.focus': 'Focus sur le panneau',
	'workbench.panels.actions.focusDown': 'Focus sur le panneau du dessous',
	'workbench.panels.actions.focusLeft': 'Focus sur le panneau de gauche',
	'workbench.panels.actions.focusByPosition': 'Focus sur le panneau par position',
	'workbench.panels.actions.focusNext': 'Focus sur le panneau suivant',
	'workbench.panels.actions.focusPrevious': 'Focus sur le panneau précédent',
	'workbench.panels.actions.focusLast': 'Revenir au dernier panneau actif',
	'workbench.panels.actions.focusRight': 'Focus sur le panneau de droite',
	'workbench.panels.actions.focusUp': 'Focus sur le panneau du dessus',
	'workbench.panels.actions.focusVisible': 'Focus visuel sur un panneau',
	'workbench.panels.actions.move': 'Déplacer le panneau',
	'workbench.panels.actions.moveDown': 'Déplacer le panneau vers le bas',
	'workbench.panels.actions.moveLeft': 'Déplacer le panneau vers la gauche',
	'workbench.panels.actions.moveRight': 'Déplacer le panneau vers la droite',
	'workbench.panels.actions.moveUp': 'Déplacer le panneau vers le haut',
	'workbench.panels.actions.resize': 'Redimensionner le panneau',
	'workbench.panels.actions.resizeChild': 'Redimensionner le terminal enfant',
	'workbench.panels.actions.resizeDown': 'Déplacer le séparateur du panneau vers le bas',
	'workbench.panels.actions.resizeLeft': 'Déplacer le séparateur du panneau vers la gauche',
	'workbench.panels.actions.resizeRight': 'Déplacer le séparateur du panneau vers la droite',
	'workbench.panels.actions.resizeUp': 'Déplacer le séparateur du panneau vers le haut',
	'workbench.panels.actions.more': 'Options du panneau',
	'workbench.panels.actions.split': 'Diviser le panneau',
	'workbench.panels.actions.splitAbove': 'Diviser vers le haut',
	'workbench.panels.actions.splitBelow': 'Diviser vers le bas',
	'workbench.panels.actions.splitLeft': 'Diviser vers la gauche',
	'workbench.panels.actions.splitRight': 'Diviser vers la droite',
	'workbench.panels.actions.swapVisible': 'Échanger visuellement un panneau',
	'workbench.panels.actions.toggleMaximization': 'Agrandir / Restaurer',
	'workbench.panels.menu.maximize': 'Agrandir',
	'workbench.panels.menu.restore': 'Restaurer',
	'workbench.panels.visualSelection.focusLabel':
		'Choisissez le panneau sur lequel placer le focus. Saisissez son étiquette ou appuyez sur Escape pour annuler.',
	'workbench.panels.visualSelection.focusTarget': 'Focus sur le panneau {label}',
	'workbench.panels.visualSelection.start': 'Sélectionner un panneau visuellement',
	'workbench.panels.visualSelection.swapLabel':
		'Choisissez le panneau à échanger. Saisissez son étiquette ou appuyez sur Escape pour annuler.',
	'workbench.panels.visualSelection.swapTarget': 'Échanger avec le panneau {label}',
	'workbench.panels.close.lastPanel':
		'C’est le dernier panneau de l’onglet ; l’onglet se ferme donc aussi.',
	'workbench.panels.close.tab': 'Onglet : {tab}',
	'workbench.panels.close.title': 'Fermer le panneau ?',
	'workbench.panels.update.notApplied': 'Impossible de modifier le panneau.',
	'workbench.panels.resize.failed': 'Impossible de redimensionner le panneau.',
	'workbench.panels.resize.outcomeUnknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'workbench.panels.childTerminals.label': 'Terminaux enfants de ce panneau',
	'workbench.tabs.close.cancelled': 'Impossible de fermer l’onglet ; il a changé.',
	'workbench.tabs.close.closing': '{label} · Fermeture',
	'workbench.tabs.close.failed': 'Impossible de fermer {label}.',
	'workbench.close.warning':
		'{impact, select, running {Met fin à {running, plural, one {# terminal} other {# terminaux}}.} ended {Supprime la sortie de {ended, plural, one {# terminal terminé} other {# terminaux terminés}}.} mixed {Met fin à {running, plural, one {# terminal} other {# terminaux}} et supprime la sortie de {ended, plural, one {# terminal terminé} other {# terminaux terminés}}.} other {Met fin à ses terminaux.}}',
	'workbench.close.stopAsking': 'Ne plus demander',
	'workbench.close.stopAsking.effect':
		'Les onglets et les panneaux se fermeront aussitôt. Vous pouvez changer cela dans les Paramètres.',
	'workbench.close.stopAsking.notSaved':
		'Impossible d’enregistrer le réglage. La confirmation sera encore demandée à la prochaine fermeture.',
	'workbench.tabs.close.description':
		'{names}{more, plural, =0 {} =1 { … et 1 autre onglet} other { … et # autres onglets}}\n{warning}',
	'workbench.tabs.close.notApplied': 'Impossible de fermer les onglets.',
	'workbench.tabs.create.notCreated': 'Impossible de créer l’onglet.',
	'workbench.tabs.create.profileUnavailable':
		'Impossible de créer le terminal ; vérifiez son profil dans Paramètres.',
	'workbench.tabs.duplicate.notCreated': 'Impossible de dupliquer les onglets.',
	'workbench.tabs.update.notApplied': 'Impossible de modifier les onglets.',
	'workbench.tabs.close.setProgress': 'Fermeture des onglets…',
	'workbench.tabs.close.setStopped': 'Impossible de fermer tous les onglets.',
	'workbench.tabs.close.title':
		'{count, plural, =1 {Fermer l’onglet ?} other {Fermer # onglets ?}}',
	'workbench.tabs.label': 'Onglets de terminal',
	'workbench.tabs.mobile.all': 'Onglets',
	'workbench.tabs.mobile.allLabel': 'Onglets ouverts : {count}',
	'workbench.tabs.mobile.current': '{name}, onglet actuel ; afficher tous les onglets',
	'workbench.tabs.titles.commandPrompt': 'Invite de commandes',
	'workbench.tabs.titles.loading': 'Chargement…',
	'workbench.tabs.titles.new': 'Nouvel onglet',
	'workbench.tabs.titles.newConversation': 'Nouvelle conversation',
	'workbench.tabs.titles.position': 'Onglet {position}',
	'workbench.tabs.titles.terminal': 'Terminal',
	'workbench.tabs.actions.new': 'Nouvel onglet',
	'workbench.tabs.actions.newCurrentDirectory': 'Nouvel onglet dans le répertoire actuel',
	'workbench.tabs.actions.newBelow': 'Nouvel onglet en dessous',
	'workbench.tabs.actions.newFile': 'Nouveau fichier',
	'workbench.tabs.actions.newToRight': 'Nouvel onglet à droite',
	'workbench.tabs.actions.close': 'Fermer',
	'workbench.tabs.actions.closeActive': 'Fermer l’onglet…',
	'workbench.tabs.actions.closeBelow': 'Fermer les onglets en dessous…',
	'workbench.tabs.actions.closeToRight': 'Fermer les onglets à droite…',
	'workbench.tabs.actions.duplicate': 'Dupliquer',
	'workbench.tabs.actions.duplicateActive': 'Dupliquer l’onglet',
	'workbench.tabs.actions.select': 'Sélectionner un onglet',
	'workbench.tabs.actions.selectNext': 'Sélectionner l’onglet suivant',
	'workbench.tabs.actions.selectPrevious': 'Sélectionner l’onglet précédent',
	'workbench.tabs.actions.move': 'Déplacer l’onglet',
	'workbench.tabs.actions.moveBackward': 'Déplacer l’onglet actif vers l’arrière',
	'workbench.tabs.actions.moveForward': 'Déplacer l’onglet actif vers l’avant',
	'workbench.tabs.actions.rename': 'Renommer l’onglet',
	'workbench.tabs.actions.moveGroup': 'Déplacer le groupe d’onglets',
	'workbench.tabs.actions.setGroupCollapsed': 'Définir l’état réduit du groupe d’onglets',
	'workbench.tabs.actions.pin': 'Épingler',
	'workbench.tabs.actions.moveToGroup': 'Déplacer les onglets vers un groupe',
	'workbench.tabs.actions.updateGroup': 'Mettre à jour le groupe d’onglets',
	'workbench.tabs.actions.newGroup': 'Nouveau groupe',
	'workbench.tabs.actions.newInGroup': 'Nouvel onglet dans le groupe',
	'workbench.tabs.actions.ungroup': 'Dissocier',
	'workbench.tabs.actions.more': 'Plus d’options',
	'workbench.tabs.menu.addToGroup':
		'{count, plural, =1 {Ajouter au groupe} other {Ajouter les # onglets sélectionnés au groupe}}',
	'workbench.tabs.menu.close':
		'{count, plural, =1 {Fermer} other {Fermer les # onglets sélectionnés…}}',
	'workbench.tabs.menu.closeOthers':
		'{count, plural, one {Fermer # autre onglet…} other {Fermer les # autres onglets…}}',
	'workbench.tabs.menu.newGroup': 'Nouveau groupe…',
	'workbench.tabs.menu.pin':
		'{count, plural, =1 {Épingler} other {Épingler les # onglets sélectionnés}}',
	'workbench.tabs.menu.removeFromGroup':
		'{count, plural, =1 {Retirer du groupe} other {Retirer les # onglets sélectionnés de leurs groupes}}',
	'workbench.tabs.menu.rename': 'Renommer',
	'workbench.tabs.menu.ungroup':
		'{count, plural, one {Dissocier, conserver # onglet} other {Dissocier, conserver # onglets}}',
	'workbench.tabs.menu.unpin':
		'{count, plural, =1 {Désépingler} other {Désépingler les # onglets sélectionnés}}',
	'workbench.tabs.menus.tab': 'Options de l’onglet',
	'workbench.tabs.menus.group': 'Options du groupe',
	'workbench.tabs.menus.new': 'Menu Nouvel onglet',
	'workbench.tabs.profiles.customExecutable': 'Exécutable personnalisé',
	'workbench.tabs.profiles.default': 'Par défaut',
	'workbench.tabs.profiles.systemShell': 'Shell système',
	'workbench.tabs.groups.collection': 'Groupes d’onglets',
	'workbench.tabs.groups.unnamed': 'Groupe sans nom',
	'workbench.tabs.groupName.createTitle': 'Nouveau groupe d’onglets',
	'workbench.tabs.groupName.help': 'Laissez vide pour un groupe sans nom.',
	'workbench.tabs.groupName.renameTitle': 'Renommer le groupe d’onglets',
	'workbench.tabs.groups.color': 'Couleur du groupe',
	'workbench.tabs.groups.colors.grey': 'Gris',
	'workbench.tabs.groups.colors.blue': 'Bleu',
	'workbench.tabs.groups.colors.red': 'Rouge',
	'workbench.tabs.groups.colors.yellow': 'Jaune',
	'workbench.tabs.groups.colors.green': 'Vert',
	'workbench.tabs.groups.colors.pink': 'Rose',
	'workbench.tabs.groups.colors.purple': 'Violet',
	'workbench.tabs.groups.colors.cyan': 'Cyan',
	'workbench.tabs.groups.colors.orange': 'Orange',
	'workbench.tabs.states.previewUnavailable': 'Aperçu indisponible',
	'workbench.tabs.announcements.closed': 'Fermé : {title}',
	'workbench.tabs.announcements.closedMany':
		'{count, plural, one {# onglet fermé} other {# onglets fermés}}',
	'workbench.tabs.announcements.dragComplete': '{label} déplacé en position {position} sur {count}',
	'workbench.tabs.announcements.tabMoveCanceled': 'Déplacement de l’onglet annulé',
	'workbench.tabs.announcements.groupMoveCanceled': 'Déplacement du groupe annulé',
	'workbench.tabs.announcements.groupMoved':
		'{direction, select, left {Groupe déplacé vers la gauche} right {Groupe déplacé vers la droite} up {Groupe déplacé vers le haut} other {Groupe déplacé vers le bas}}',
	'workbench.tabs.announcements.movedFirst': 'Onglet déplacé en première position',
	'workbench.tabs.announcements.movedLast': 'Onglet déplacé en dernière position',
	'workbench.tabs.announcements.movedLeft': 'Onglet déplacé vers la gauche',
	'workbench.tabs.announcements.movedRight': 'Onglet déplacé vers la droite',
	'workbench.tabs.announcements.movedUp': 'Onglet déplacé vers le haut',
	'workbench.tabs.announcements.movedDown': 'Onglet déplacé vers le bas',
	'workbench.tabs.accessibility.groupContent':
		'{firstTitle}{remaining, plural, =0 {} one { et # autre onglet} other { et # autres onglets}}',
	'workbench.tabs.accessibility.groupTooltip':
		'{hasTitle, select, true {{groupTitle} - {contents}} other {{contents}}}',
	'workbench.tabs.accessibility.groupName':
		'{groupTitle}, {tabCount, plural, one {# onglet} other {# onglets}}{tabTitles}{overflow}{state, select, collapsed {, réduit} other {, développé}}{activity, select, true {, nouvelle activité} other {}}',
	'workbench.tabs.accessibility.groupOverflow': ', + {count} de plus',
	'workbench.tabs.accessibility.groupTabTitle': ', •  {title}',
	'workbench.tabs.accessibility.tabName':
		'{title}{groupKind, select, named {, dans le groupe {groupTitle}} unnamed {, dans un groupe sans nom} other {}}{pinned, select, true {, épinglé} other {}}{state, select, discarded {, onglet inactif} other {}}',
	'workbench.tabs.accessibility.preview': 'aperçu',
	'workbench.tabs.accessibility.unsaved': 'modifications non enregistrées',
	'workbench.tabs.announcements.groupMembership':
		'Onglet {action, select, added {ajouté au} other {retiré du}} {groupKind, select, named {groupe {groupTitle}} other {groupe sans nom}}, {contents}',
	'workbench.branches.new': 'Nouvelle branche (arbre de travail)…',
	'workbench.branches.open': 'Ouvrir une branche existante',
	'workbench.branches.onDisk': 'Déjà sur le disque',
	'workbench.branches.others': 'Autres branches',
	'workbench.branches.opened': 'déjà ouverte',
	'workbench.branches.search': 'Rechercher des branches',
	'workbench.branches.noMatch': 'Aucune branche correspondante',
	'workbench.branches.more': 'D’autres branches : saisissez pour les trouver',
	'workbench.branches.reading': 'Lecture des branches…',
	'workbench.branches.none': 'Aucune autre branche',
	'workbench.workspaces.actions.openFolder': 'Ouvrir un dossier…',
	'workbench.workspaces.actions.addRepository': 'Ajouter un dépôt…',
	'workbench.worktrees.form.title': 'Nouvelle branche dans {place}',
	'workbench.worktrees.form.titleUnplaced': 'Nouvelle branche',
	'workbench.worktrees.form.addTitle': 'Ajouter un dépôt à {name}',
	'workbench.worktrees.form.name': 'Nom',
	'workbench.worktrees.form.nameHelp': 'Nomme la branche, son dossier et l’espace de travail.',
	'workbench.worktrees.form.nameTakes':
		'Devient {branch}, car un nom de branche n’a pas d’espaces.',
	'workbench.worktrees.form.branchExists': 'Cette branche existe. Elle s’ouvre telle quelle.',
	'workbench.worktrees.form.repositories': 'Dépôts',
	'workbench.worktrees.form.from': 'depuis {base}',
	'workbench.worktrees.form.hasBranch': 'a cette branche',
	'workbench.worktrees.form.included': 'déjà présent',
	'workbench.worktrees.form.anotherRepository': 'Autre dépôt…',
	'workbench.worktrees.form.repositoryFolder': 'Dossier du dépôt',
	'workbench.worktrees.form.noRepository': 'Aucun dépôt Git dans {path}.',
	'workbench.worktrees.form.open': 'Ouvrir',
	'workbench.worktrees.form.add': 'Ajouter',
	'workbench.worktrees.form.branchInvalid': 'Utilisez un nom de branche valide.',
	'workbench.worktrees.form.base': 'Base',
	'workbench.worktrees.form.baseDefault': 'Base par défaut ou HEAD',
	'workbench.worktrees.form.baseNamed': '{base} ou HEAD',
	'workbench.worktrees.form.baseInvalid':
		'Utilisez une branche, une étiquette ou un commit valide.',
	'workbench.worktrees.form.options': 'Base et emplacement',
	'workbench.worktrees.form.summary': '{base} · {location}',
	'workbench.worktrees.form.path': 'Emplacement',
	'workbench.worktrees.form.pathDefault': 'Chemin absolu pour cet arbre de travail uniquement',
	'workbench.worktrees.form.settings': 'Modifier les valeurs par défaut',
	'workbench.worktrees.form.repositorySettings': 'Paramètres de ce dépôt',
	'workbench.worktrees.form.keep': 'Définir par défaut pour ce dépôt',
	'workbench.worktrees.form.keepTogether': 'Définir par défaut pour ces dépôts',
	'workbench.worktrees.form.keepLocation': 'Les nouveaux arbres de travail iront dans {location}',
	'workbench.worktrees.defaultsNotSaved':
		'Impossible d’enregistrer les valeurs par défaut de ce dépôt.',
	'workbench.worktrees.form.locationUnavailable':
		'Ce dépôt ne peut pas utiliser l’emplacement des arbres de travail. Modifiez-le dans Paramètres.',
	'workbench.worktrees.form.pathInvalid':
		'Saisissez le chemin absolu complet du nouveau dossier (4 096 octets au maximum).',
	'workbench.worktrees.form.tooLong': 'Utilisez 1 024 octets au maximum.',
	'workbench.worktrees.remove': 'Fermer et supprimer l’arbre de travail…',
	'workbench.worktrees.reading': 'Lecture du dépôt…',
	'workbench.worktrees.notRepository': 'Pas dans un dépôt Git',
	'workbench.worktrees.listingUnavailable': 'Branches indisponibles',
	'workbench.worktrees.failure.branchCheckedOut': 'La branche {branch} est ouverte dans {path}.',
	'workbench.worktrees.createRefusedIn':
		'Impossible de créer l’arbre de travail de {repository}. Git : {reason}',
	'workbench.worktrees.failure.folderTaken': '{path} n’est pas vide.',
	'workbench.worktrees.folderKept':
		'Arbres de travail supprimés. {path} contient autre chose et a donc été conservé.',
	'workbench.worktrees.checkingOutFilesOf':
		'{repository} : extraction des fichiers… {share, number, percent}',
	'workbench.worktrees.deletingFilesOf':
		'{repository} : suppression des fichiers… {share, number, percent}',
	'workbench.worktrees.removeTitle':
		'{count, plural, one {Supprimer l’arbre de travail ?} other {Supprimer # arbres de travail ?}}',
	'workbench.worktrees.removeTogether':
		'Orchbee ferme « {workspace} »{terminals, plural, =0 {} one { et son terminal} other { et ses # terminaux}}, puis supprime {path} avec ces arbres de travail.',
	'workbench.worktrees.removeBranchKept': 'La branche {branch} est conservée.',
	'workbench.worktrees.removeDescription':
		'Orchbee ferme « {workspace} »{terminals, plural, =0 {} one { et son terminal} other { et ses # terminaux}}, puis supprime l’extraction située dans {path}.{kept, select, true { La branche {branch} est conservée.} other {}}',
	'workbench.worktrees.removeConfirm': 'Supprimer',
	'workbench.worktrees.removeAnyway': 'Supprimer quand même',
	'workbench.worktrees.removeReading': 'Vérification de l’extraction et de sa branche…',
	'workbench.worktrees.removeUncommitted':
		'{kind, select, changed {L’extraction contient {changed, plural, one {# fichier modifié, qui sera perdu} other {# fichiers modifiés, qui seront perdus}}.} untracked {L’extraction contient {untracked, plural, one {# fichier non suivi, qui sera perdu} other {# fichiers non suivis, qui seront perdus}}.} both {L’extraction contient {changed, plural, one {# fichier modifié} other {# fichiers modifiés}} et {untracked, plural, one {# fichier non suivi} other {# fichiers non suivis}}, qui seront perdus.} many {L’extraction contient de nombreux fichiers non validés, qui seront perdus.} other {L’extraction contient des modifications non validées, qui seront perdues.}}',
	'workbench.worktrees.removeDeleteBranch': 'Supprimer aussi la branche {branch}',
	'workbench.worktrees.removeBranchState':
		'{state, select, merged {Fusionnée dans {target}.} unique {{count, plural, one {# commit absent de {target} sera perdu} other {# commits absents de {target} seront perdus}} si la branche est supprimée.} uniqueUntargeted {{count, plural, one {# commit n’existe que sur cette branche et sera perdu} other {# commits n’existent que sur cette branche et seront perdus}} si elle est supprimée.} held {Non fusionnée dans {target}, mais ses commits se trouvent aussi sur d’autres branches ou étiquettes.} heldUntargeted {Ses commits se trouvent aussi sur d’autres branches ou étiquettes.} unknown {Non fusionnée dans {target}. Ses commits risquent d’être perdus si elle est supprimée.} other {Ses commits risquent d’être perdus si elle est supprimée.}}',
	'workbench.worktrees.left': '{name} est fermé. Ses fichiers sont toujours sur le disque.',
	'workbench.worktrees.leftReopen': 'Rouvrir',
	'workbench.worktrees.leftDelete': 'Supprimer…',
	'workbench.worktrees.deleteTitle': 'Supprimer les fichiers de « {workspace} » ?',
	'workbench.worktrees.deleteDescription':
		'Orchbee supprime l’extraction située dans {path}.{kept, select, true { La branche {branch} est conservée.} other {}}',
	'workbench.worktrees.deleteTogether': 'Orchbee supprime {path} avec ces arbres de travail.',
	'workbench.worktrees.deleteConfirm': 'Supprimer',
	'workbench.worktrees.deleteAnyway': 'Supprimer quand même',
	'workbench.worktrees.branchMoved':
		'Arbre de travail supprimé. La branche {branch} a changé après votre confirmation ; elle a donc été conservée.',
	'workbench.worktrees.branchFailed':
		'Arbre de travail supprimé, mais Git n’a pas pu supprimer la branche {branch}.',
	'workbench.worktrees.branchUnknown':
		'Arbre de travail supprimé. Impossible de savoir si la branche {branch} a été supprimée ; vérifiez-la.',
	'workbench.workspaces.creating': 'Création de l’espace de travail…',
	'workbench.workspaces.closing': 'Fermeture de l’espace de travail…',
	'workbench.workspaces.updating': 'Mise à jour de l’espace de travail…',
	'workbench.projects.updating': 'Mise à jour du projet…',
	'workbench.terminals.starting': 'Démarrage du terminal…',
	'workbench.worktrees.creating': 'Création de l’arbre de travail…',
	'workbench.worktrees.opening': 'Ouverture de l’arbre de travail…',
	'workbench.worktrees.removing': 'Suppression de l’arbre de travail…',
	'workbench.worktrees.deleting': 'Suppression de l’arbre de travail…',
	'workbench.worktrees.checkingOutFiles': 'Extraction des fichiers… {share, number, percent}',
	'workbench.worktrees.deletingFiles': 'Suppression des fichiers… {share, number, percent}',
	'workbench.worktrees.outcomeUnknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'workbench.worktrees.createFailed': 'Impossible de créer l’arbre de travail.',
	'workbench.worktrees.openFailed': 'Impossible d’ouvrir l’arbre de travail.',
	'workbench.worktrees.createRefused': 'Impossible de créer l’arbre de travail. Git : {reason}',
	'workbench.worktrees.openRefused': 'Impossible d’ouvrir l’arbre de travail. Git : {reason}',
	'workbench.worktrees.failure.checkoutInUse':
		'Un autre espace de travail utilise cette extraction. Fermez d’abord cet espace de travail.',
	'workbench.worktrees.failure.checkoutNotFound':
		'Git ne répertorie plus cette extraction comme arbre de travail.',
	'workbench.worktrees.failure.closeIncomplete':
		'Impossible de fermer tous les terminaux. Vérifiez les onglets épinglés et les groupes d’onglets.',
	'workbench.worktrees.failure.configurationUnavailable':
		'Impossible de lire la configuration des arbres de travail. Exécutez orchbee config check.',
	'workbench.worktrees.failure.denied':
		'Cette fenêtre n’est pas autorisée à modifier les arbres de travail.',
	'workbench.worktrees.failure.directoryInUse':
		'Le répertoire de l’extraction est en cours d’utilisation ou ne peut pas être supprimé. Fermez les programmes qui l’utilisent.',
	'workbench.worktrees.failure.fileInUse':
		'Impossible de supprimer l’arbre de travail : {program} utilise {path}. Fermez-le, puis réessayez.',
	'workbench.worktrees.failure.fileInUseUnnamed':
		'Impossible de supprimer l’arbre de travail : un programme utilise {path}. Fermez-le, puis réessayez.',
	'workbench.worktrees.failure.folderUnknown':
		'Impossible de supprimer l’arbre de travail : Git ne reconnaît pas ce répertoire comme arbre de travail, il a donc été conservé. Vous pouvez tout de même fermer l’espace de travail.',
	'workbench.worktrees.failure.folderInUse':
		'Impossible de supprimer l’arbre de travail : son répertoire est en cours d’utilisation, par exemple par un terminal ou un éditeur qui y est ouvert. Fermez-le, puis réessayez.',
	'workbench.worktrees.failure.dirty':
		'L’extraction contient des modifications ou des fichiers non suivis. Validez-les, remisez-les ou nettoyez-les.',
	'workbench.worktrees.failure.git':
		'Impossible de supprimer l’arbre de travail ; Git s’est arrêté en cours de route.',
	'workbench.worktrees.failure.gitFailed':
		'Git n’a pas pu supprimer l’extraction. Si un programme utilise son répertoire, fermez-le.',
	'workbench.worktrees.failure.internal':
		'Impossible de terminer la modification de l’arbre de travail.',
	'workbench.worktrees.failure.mainCheckout':
		'L’extraction principale est protégée et ne peut pas être supprimée.',
	'workbench.worktrees.failure.notSubmitted': 'Impossible de joindre Orchbee. Rien n’a changé.',
	'workbench.worktrees.failure.sessionStopping':
		'La session est en cours d’arrêt. Réessayez après son redémarrage.',
	'workbench.worktrees.failure.sourceChanged':
		'L’extraction ou l’espace de travail a changé. Vérifiez-le avant de continuer.',
	'workbench.worktrees.failure.unsupported':
		'Orchbee ne prend pas en charge les arbres de travail sur cette machine.',
	'workbench.worktrees.failure.workerUnavailable':
		'Orchbee est occupé ou indisponible. Réessayez dans un instant.',
	'workbench.configuredCommands.category': 'Commandes configurées',
	'workbench.configuredCommands.title': '{command}',
	'workbench.configuredCommands.unnamed': 'Commande configurée {number}',
	'workbench.configuredCommands.key.took': 'Prend {shortcut} à {action}',
	'workbench.configuredCommands.key.yielded': '{shortcut} est votre raccourci pour {action}',
	'workbench.configuredCommands.key.tuiOnly': '{shortcut} ne fonctionne que dans la TUI',
	'workbench.configuredCommands.failed': 'Impossible d’exécuter {command}.',
	'workbench.configuredCommands.unknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'workbench.configuredCommands.refused.busy':
		'Impossible d’exécuter {command} : Orchbee est occupé.',
	'workbench.configuredCommands.refused.conflict':
		'Impossible d’exécuter {command} : la configuration a changé.',
	'workbench.configuredCommands.refused.denied':
		'Impossible d’exécuter {command} : cette fenêtre n’y est pas autorisée.',
	'workbench.configuredCommands.refused.invalidIntent':
		'Impossible d’exécuter {command} : sa configuration n’est pas valide.',
	'workbench.configuredCommands.refused.notFound':
		'Impossible d’exécuter {command} : la commande a changé.',
	'workbench.configuredCommands.refused.sessionMismatch':
		'Impossible d’exécuter {command} : la session a changé.',
	'workbench.configuredCommands.refused.sourceExited':
		'Impossible d’exécuter {command} : le terminal de ce panneau s’est arrêté. Placez le focus sur un panneau en cours d’exécution.',
	'workbench.configuredCommands.refused.staleSource':
		'Impossible d’exécuter {command} : un autre changement a eu lieu entre-temps.',
	'workbench.configuredCommands.refused.unavailable':
		'Impossible d’exécuter {command} : Orchbee n’est pas disponible.',
	'workbench.heldRestore.directoryUnavailable':
		'Impossible de démarrer le terminal : son dossier est toujours indisponible.',
	'workbench.heldRestore.agentNotResumed': 'Impossible de reprendre la conversation de l’agent.',
	'workbench.heldRestore.notStarted': 'Impossible de démarrer le terminal.',
	'workbench.agentResume.promptUnconfirmed':
		'Impossible de reprendre la conversation de {agent} : le shell n’était pas à son invite, rien n’a donc été saisi.',
	'workbench.agentResume.terminalTooOld':
		'Impossible de reprendre la conversation de {agent} : une version antérieure d’Orchbee a démarré ce terminal, rien n’a donc été saisi.',
	'workbench.agentStart.notFound': '{product} est introuvable. {key} permet d’en choisir un autre.',
	'workbench.agentStart.notFoundUnbound': '{product} est introuvable.',
	'workbench.agentStart.exited': '{product} s’est arrêté · voir son onglet',
	'workbench.agentStart.unsupportedShell':
		'Impossible de démarrer {product} : Orchbee ne peut pas démarrer d’agents dans ce shell. Exécutez-le vous-même dans ce shell ou utilisez par défaut un profil de lancement PowerShell, zsh, bash ou fish 3.1+.',
	'workbench.agentStart.notAtPrompt':
		'Rien n’a été saisi : le shell n’est pas sur une invite vide. Terminez la commande en cours, ou effacez la ligne et appuyez sur Enter pour obtenir une nouvelle invite, puis réessayez.',
	'workbench.agentStart.terminalTooOld':
		'Rien n’a été saisi : ce terminal a été démarré par une version antérieure d’Orchbee. Ouvrez un nouveau terminal.',
	'workbench.agentStart.notTaken': 'Impossible de démarrer l’agent. Consultez son panneau.',
	'workbench.agentConfirmation.offer':
		'Laisser Orchbee autoriser les confirmations courantes de {agent} ?',
	'workbench.agentConfirmation.run': 'Cet agent uniquement',
	'workbench.agentConfirmation.agentType': 'Toujours pour {agent}',
	'workbench.agentConfirmation.no': 'Non',
	'workbench.agentConfirmation.menu': 'Autoriser les confirmations',
	'workbench.agentConfirmation.off': 'Désactivé',
	'workbench.agentConfirmation.allowedCommand': 'Autorisé : {command}',
	'workbench.agentConfirmation.allowedCreate': 'Autorisé : créer {path}',
	'workbench.agentConfirmation.allowedEdit': 'Autorisé : modifier {path}',
	'workbench.agentConfirmation.stopped':
		'Autorisation interrompue : la même confirmation revient sans cesse.',
	'workbench.agentConfirmation.notChanged': 'Impossible d’appliquer la modification.',
	'workbench.panels.actions.newChildTerminal': 'Nouveau terminal enfant',
	'workbench.panels.actions.newChildTerminalMenu': 'Menu Nouveau terminal enfant',
	'workbench.panels.actions.startAgentInTerminal': 'Démarrer un agent dans ce terminal',
	'workbench.panels.childTerminals.close': 'Fermer {name}',
	'workbench.panels.childTerminals.collapse': 'Réduire',
	'workbench.panels.childTerminals.closeTitle': 'Fermer le terminal enfant {name} ?',
	'workbench.panels.childTerminals.closeBusy':
		'Un autre terminal de ce panneau est encore en cours de fermeture. Fermez de nouveau {name} une fois l’opération terminée.',
	'workbench.panels.childTerminals.notCreated': 'Impossible de créer le terminal enfant.',
	'workbench.panels.childTerminals.notClosed': 'Impossible de fermer le terminal enfant.',
	'workbench.panels.childTerminals.overflow': '+{count}',
	'workbench.panels.childTerminals.overflowLabel':
		'{count, plural, one {# autre terminal} other {# autres terminaux}}',
	'workbench.floating.label': 'Fenêtre flottante',
	'workbench.floating.expand': 'Développer',
	'workbench.floating.restore': 'Restaurer',
	'workbench.floating.pictureInPicture': 'Image dans l’image',
	'workbench.floating.close': 'Fermer la fenêtre flottante',
	'workbench.floating.close.title': 'Fermer la fenêtre flottante ?',
	'workbench.floating.closeCount': 'Fermer la fenêtre flottante ({count} onglets)',
	'workbench.floating.pipCount': '· {count} onglets',
	'workbench.floating.restorePip': 'Restaurer {name}',
	'workbench.panels.contents.closeTitle': 'Fermer {name} ?',
	'workbench.panels.contents.notClosed': 'Impossible de fermer le contenu.',
	'workbench.contents.move.notApplied': 'Impossible de déplacer le contenu.',
	'workbench.areas.merge.notApplied': 'Impossible de fusionner la zone.',
	'workbench.areas.stale': 'La disposition vient de changer, rien n’a donc été déplacé.',
	'workbench.areas.move.notApplied': 'Impossible de déplacer la zone.',
	'workbench.areas.resize.notApplied': 'Impossible de redimensionner les zones.',
	'workbench.areas.menu': 'Plus d’actions…',
	'workbench.areas.maximize': 'Agrandir',
	'workbench.areas.restore': 'Restaurer',
	'workbench.areas.maximizeToggle': 'Agrandir ou restaurer la zone',
	'workbench.areas.close': 'Fermer la zone',
	'workbench.areas.menu.close': 'Fermer',
	'workbench.areas.close.title': 'Fermer la zone ?',
	'workbench.areas.relocate': 'Déplacer la zone',
	'workbench.areas.mergeAction': 'Fusionner la zone',
	'workbench.areas.mergeInto':
		'{side, select, right {Fusionner avec la zone de droite} below {Fusionner avec la zone du dessous} left {Fusionner avec la zone de gauche} above {Fusionner avec la zone du dessus} other {Fusionner avec la disposition}}',
	'workbench.areas.splitResize': 'Redimensionner les zones',
	'workbench.contents.move.menu': 'Déplacer vers',
	'workbench.contents.move.action': 'Déplacer le contenu vers…',
	'workbench.contents.move.side':
		'{side, select, right {À droite} below {En dessous} left {À gauche} other {Au-dessus}}',
	'workbench.contents.move.newTab': 'Nouvel onglet',
	'workbench.contents.move.float': 'Fenêtre flottante',
	'workbench.contents.move.intoTab': 'Dans un onglet',
	'workbench.contents.move.workspace': 'Autre espace de travail',
	'workbench.contents.move.layout': 'Disposition',
	'workbench.contents.close.unsavedElsewhere':
		'Impossible de fermer : un fichier a des modifications non enregistrées dans une autre fenêtre. Enregistrez-les ou ignorez-les d’abord dans cette autre fenêtre.',
	'workbench.contents.leave.unanswered':
		'Une page web ne répond pas, il a donc été impossible de la quitter. Rien n’a changé.',
	'workbench.areas.pinnedRefused':
		'Un nouvel onglet ne peut pas se placer entre des onglets épinglés, rien n’a donc été déplacé.',
	'workbench.panels.actions.moveToNewTab': 'Déplacer le panneau vers un nouvel onglet',
	'workbench.panels.actions.moveToTab': 'Déplacer le panneau vers un onglet',
	'workbench.floating.moveInto': 'Déplacer vers la fenêtre flottante',
	'workbench.floating.moveOut': 'Sortir de la fenêtre flottante',
	'workbench.floating.dock.back': 'Ancrer à nouveau à sa place',
	'workbench.floating.dock.right': 'Ancrer à droite',
	'workbench.floating.dock.tabStrip': 'Ancrer à la barre d’onglets',
	'workbench.floating.dock.layout': 'Ancrer la fenêtre flottante',
	'workbench.floating.newTerminal': 'Nouveau terminal dans la fenêtre flottante',
	'workbench.workspaces.agents.actions.foldSubAgents':
		'Masquer {count, plural, one {# sous-agent} other {# sous-agents}} de {agent}',
	'workbench.workspaces.agents.actions.unfoldSubAgents':
		'Afficher {count, plural, one {# sous-agent} other {# sous-agents}} de {agent}',
	'workbench.workspaces.agents.subAgentSummary':
		'{count, plural, one {# sous-agent} other {# sous-agents}} : {states}',
	'workbench.workspaces.agents.terminalNavigationLabel': '{terminal}, {location}',
	'workbench.sidebar.card.agent': 'Agent',
	'workbench.sidebar.card.agents': 'Agents',
	'workbench.sidebar.card.autoAllow': 'Autorisation auto',
	'workbench.sidebar.card.branch': 'Branche',
	'workbench.sidebar.card.repositories': 'Dépôts',
	'workbench.sidebar.card.folder': 'Dossier',
	'workbench.sidebar.card.machine': 'Machine',
	'workbench.sidebar.card.services': 'Services',
	'workbench.sidebar.card.subAgents': 'Sous-agents',
	'workbench.sidebar.card.workspaces': 'Espaces de travail',
	'workbench.limits.all': '{count, plural, one {Limites de # compte} other {Limites de # comptes}}',
	'workbench.limits.asking': 'Demande à {agent}…',
	'workbench.limits.asOf': 'relevé : {when}',
	'workbench.limits.failed': '{agent} n’a rien indiqué. Réessayez plus tard.',
	'workbench.limits.hide': 'Masquer dans la barre étroite',
	'workbench.limits.seeAll': 'Voir les {count, number} comptes',
	'workbench.limits.noPlan': 'Ce compte n’a pas de forfait avec des limites.',
	'workbench.limits.openUsage': 'Utilisation',
	'workbench.limits.outdated':
		'{agent} est ici trop ancien pour le dire. Mettez-le d’abord à jour.',
	'workbench.limits.pace': 'À ce rythme, limite atteinte {when}',
	'workbench.limits.pastTime': 'Au-delà du trait, risque d’épuisement anticipé',
	'workbench.limits.refresh': 'Actualiser ({agent} demande une fois, sans consommer de tokens)',
	'workbench.limits.resets': 'réinitialisation {when}',
	'workbench.limits.ringHalf':
		'{half, select, left {Moitié gauche de l’anneau} other {Moitié droite de l’anneau}}',
	'workbench.limits.scarce': 'Presque épuisé',
	'workbench.limits.share': '{share} utilisés',
	'workbench.limits.shareAhead': '{share} utilisés, risque d’épuisement anticipé',
	'workbench.limits.shareEstimated':
		'Environ {share} utilisés, estimés d’après le dernier épuisement',
	'workbench.limits.shareScarce': '{share} utilisés, presque épuisé',
	'workbench.limits.show': 'Afficher dans la barre étroite',
	'workbench.limits.signedOut': '{agent} n’est pas connecté à ce compte pour le moment.',
	'workbench.limits.time': 'Temps écoulé',
	'workbench.limits.timeGone': '{share} du temps écoulé',
	'workbench.limits.tooSoon': 'Vient d’être actualisé. Possible de nouveau à {time}.',
	'workbench.limits.untold': 'Pas encore connues. Actualisez pour les voir.',
	'workbench.limits.untoldAll': 'Limites pas encore connues',
	'workbench.limits.untoldHint': 'Actualisez pour les voir. Cela ne consomme aucun token.',
	'workbench.limits.justUpdated': 'actualisé à l’instant',
	'workbench.limits.updated': 'actualisé : {when}',
	'workbench.limits.used': '{window} : {share} utilisés',
	'workbench.sidebar.rowEnd.agent': 'Type d’agent',
	'workbench.sidebar.rowEnd.agentMachine': 'Machine de l’agent',
	'workbench.sidebar.rowEnd.hideAgent': 'Masquer le type d’agent dans la liste',
	'workbench.sidebar.rowEnd.hideMachine': 'Masquer la machine dans la liste',
	'workbench.sidebar.rowEnd.hideTime': 'Masquer la durée dans la liste',
	'workbench.sidebar.rowEnd.label': 'Afficher en fin de ligne',
	'workbench.sidebar.rowEnd.showAgent': 'Afficher le type d’agent dans la liste',
	'workbench.sidebar.rowEnd.showMachine': 'Afficher la machine dans la liste',
	'workbench.sidebar.rowEnd.showTime': 'Afficher la durée dans la liste',
	'workbench.sidebar.rowEnd.time': 'Durée',
	'workbench.sidebar.rowEnd.workspaceMachine': 'Machine de l’espace de travail',
	'workbench.panels.agentView.label': 'Afficher la conversation ou le terminal',
	'workbench.panels.agentView.conversation': 'Conversation',
	'workbench.panels.agentView.terminal': 'Terminal',
	'workbench.panels.actions.agentView': 'Basculer entre la conversation et le terminal',
	'workbench.panels.conversation.locating': 'Recherche de la conversation…',
	'workbench.panels.conversation.opening': 'Ouverture de la conversation…',
	'workbench.panels.conversation.notStarted': 'Aucune conversation pour le moment.',
	'workbench.panels.conversation.notFound':
		'Impossible de trouver où {agent} conserve cette conversation.',
	'workbench.panels.conversation.sharedDirectory':
		'Un autre {agent} s’exécute dans le même dossier, Orchbee ne peut donc pas savoir quelle conversation est celle de ce panneau.',
	'workbench.panels.conversation.unsupportedAgent':
		'Orchbee ne peut pas afficher les conversations de {agent}.',
	'workbench.panels.conversation.noAgent': 'Plus aucun agent ne s’exécute ici.',
	'workbench.panels.conversation.unavailable':
		'Impossible d’obtenir cette conversation depuis la session.',
	'workbench.panels.conversation.unreadable':
		'Impossible de lire l’enregistrement de cette conversation.',
	'workbench.panels.conversation.showFailed': 'Impossible d’afficher cette conversation.',
	'workbench.panels.conversation.loadFailed': 'Impossible de charger la vue de conversation.',
	'workbench.panels.conversation.retry': 'Réessayer',
	'workbench.panels.conversation.notSendable':
		'Il n’est pas encore possible d’envoyer des messages à {agent} d’ici',
	'workbench.panels.conversation.waiting': '{agent} vous attend',
	'workbench.panels.conversation.start.busy':
		'Orchbee est occupé. Envoyez à nouveau dans un instant',
	'workbench.panels.conversation.start.exited':
		'{agent} s’est arrêté avant d’avoir reçu votre message. Regardez ce qu’il a affiché, puis envoyez à nouveau',
	'workbench.panels.conversation.start.exitedBlank':
		'{agent} s’est arrêté avant d’avoir reçu votre message. Envoyez à nouveau pour le redémarrer',
	'workbench.panels.conversation.start.failed':
		'Orchbee n’a pas pu démarrer {agent} dans ce dossier. Vérifiez que le dossier existe toujours, puis envoyez à nouveau',
	'workbench.panels.conversation.start.gone':
		'Cette conversation a été démarrée ou fermée ailleurs',
	'workbench.panels.conversation.start.late':
		'{agent} a bien reçu votre message, mais Orchbee n’a pas encore trouvé l’enregistrement de cette conversation',
	'workbench.panels.conversation.start.neverRan':
		'{agent} n’a pas démarré. Regardez ce que le terminal a affiché. S’il n’est pas encore installé, installez-le et envoyez à nouveau, ou choisissez un autre agent',
	'workbench.panels.conversation.start.neverRanBlank':
		'{agent} n’a pas démarré. S’il n’est pas encore installé, installez-le et envoyez à nouveau, ou choisissez un autre agent',
	'workbench.panels.conversation.start.notSent':
		'Orchbee a perdu sa connexion. Envoyez à nouveau une fois qu’elle sera rétablie',
	'workbench.panels.conversation.start.promptUnconfirmed':
		'{agent} a mis trop de temps à démarrer. Envoyez à nouveau',
	'workbench.panels.conversation.start.terminalTooOld':
		'Une ancienne version d’Orchbee tourne encore en arrière-plan, {agent} n’a donc pas pu démarrer. Redémarrez Orchbee, puis envoyez à nouveau',
	'workbench.panels.conversation.start.unavailable':
		'Orchbee ne peut pas démarrer {agent} pour le moment. Envoyez à nouveau dans un instant',
	'workbench.panels.conversation.start.unknown':
		'Orchbee a perdu sa connexion pendant le démarrage de {agent}. Si {agent} ne démarre pas, envoyez à nouveau',
	'workbench.panels.conversation.start.unsupportedShell':
		'{agent} ne peut pas démarrer avec votre profil de lancement par défaut. Dans {place}, choisissez « {button} » pour un profil PowerShell, zsh, bash ou fish 3.1+, puis envoyez à nouveau',
	'workbench.panels.conversation.toTerminal': 'Passer au terminal',
} as const satisfies Readonly<Partial<Record<WorkbenchMessageId, string>>>;
