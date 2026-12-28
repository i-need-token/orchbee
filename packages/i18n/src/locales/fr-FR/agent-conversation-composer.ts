import type { AgentConversationComposerMessageId } from '../en-US';

export const frFRAgentConversationComposerMessages = {
	'agentConversationComposer.add': 'Ajouter au message',
	'agentConversationComposer.add.files': 'Ajouter des fichiers…',
	'agentConversationComposer.add.images': 'Ajouter des images…',
	'agentConversationComposer.add.imagesOrFiles': 'Ajouter des images ou des fichiers…',
	'agentConversationComposer.add.mention': 'Référencer un fichier du dossier',
	'agentConversationComposer.agentCommand.addDir': 'Ajouter à {agent} un autre dossier de travail',
	'agentConversationComposer.agentCommand.agents':
		'Voir les sous-agents et vos agents personnalisés',
	'agentConversationComposer.agentCommand.argument.folder': "'<dossier>'",
	'agentConversationComposer.agentCommand.argument.asked': '[question]',
	'agentConversationComposer.agentCommand.argument.instruction': '[consigne]',
	'agentConversationComposer.agentCommand.argument.level': "'<niveau>'",
	'agentConversationComposer.agentCommand.argument.name': "'<nom>'",
	'agentConversationComposer.agentCommand.argument.question': "'<question>'",
	'agentConversationComposer.agentCommand.artifact':
		'Examiner les plans et autres documents produits par {agent}',
	'agentConversationComposer.agentCommand.browser':
		'Confier une action sur le Web à un agent navigateur',
	'agentConversationComposer.agentCommand.btw':
		'Poser une question annexe sans interrompre le travail',
	'agentConversationComposer.agentCommand.changelog': 'Voir les nouveautés dans {agent}',
	'agentConversationComposer.agentCommand.customizations':
		'Demander comment personnaliser {agent} : compétences, règles, plugins et hooks',
	'agentConversationComposer.agentCommand.config': 'Ouvrir les paramètres {agent}',
	'agentConversationComposer.attachment.noSpace':
		'l’ordinateur qui exécute {agent} n’a plus d’espace disque',
	'agentConversationComposer.attachment.unreached':
		'il n’est pas parvenu à l’ordinateur qui exécute {agent}',
	'agentConversationComposer.attachment.unreadable':
		'lecture impossible ; un dossier ne peut pas être ajouté ainsi',
	'agentConversationComposer.command.afterCommand':
		'{command} doit attendre la fin de la commande en cours',
	'agentConversationComposer.command.copy': 'Copier la dernière réponse donnée par {agent}',
	'agentConversationComposer.command.copied': 'Dernière réponse copiée',
	'agentConversationComposer.command.copyNothing': 'Aucune réponse à copier pour le moment',
	'agentConversationComposer.command.compactNothing': 'Il n’y a encore rien à compacter',
	'agentConversationComposer.command.copyFailed': 'Impossible de la copier',
	'agentConversationComposer.agentCommand.credits': 'Voir vos crédits d’IA',
	'agentConversationComposer.agentCommand.diff':
		'Voir les modifications non validées, aussi par tour',
	'agentConversationComposer.agentCommand.effort': 'Choisir à quel point {agent} réfléchit',
	'agentConversationComposer.agentCommand.goal':
		'Travailler jusqu’à ce qu’un objectif soit entièrement atteint',
	'agentConversationComposer.agentCommand.grillMe':
		'Se faire questionner par {agent} jusqu’à ce que le plan soit clair',
	'agentConversationComposer.agentCommand.guide':
		'Se renseigner sur {agent} : modèles, forfaits et limites',
	'agentConversationComposer.agentCommand.hooks':
		'Exécuter vos propres commandes quand {agent} fait quelque chose',
	'agentConversationComposer.agentCommand.learn':
		'Transformer ce qui a marché, ou vos corrections, en compétences et en règles',
	'agentConversationComposer.agentCommand.mcp': 'Voir et redémarrer les serveurs MCP',
	'agentConversationComposer.agentCommand.permissions':
		'Choisir ce qui est permis à {agent} sans confirmation',
	'agentConversationComposer.agentCommand.plan': 'Établir un plan détaillé avant de commencer',
	'agentConversationComposer.agentCommand.plugin': 'Trouver, installer et désactiver des plugins',
	'agentConversationComposer.agentCommand.projects': 'Créer et modifier des projets',
	'agentConversationComposer.agentCommand.rename': 'Renommer cette conversation',
	'agentConversationComposer.agentCommand.rewind': 'Revenir à un message précédent',
	'agentConversationComposer.agentCommand.runWorkflow':
		'Exécuter un workflow mené par de nombreux agents',
	'agentConversationComposer.agentCommand.schedule':
		'Planifier une tâche pour {agent}, récurrente ou ponctuelle',
	'agentConversationComposer.agentCommand.skills': 'Voir les compétences disponibles pour {agent}',
	'agentConversationComposer.agentCommand.swarm':
		'Faire travailler plusieurs agents à la fois sur une tâche ; consomme beaucoup de quota',
	'agentConversationComposer.agentCommand.tasks':
		'Voir les tâches en arrière-plan lancées par {agent}',
	'agentConversationComposer.command.noFiles':
		'Une commande ne peut pas recevoir de fichiers. Retirez-les d’abord.',
	'agentConversationComposer.command.noQuotes':
		'Une commande ne peut pas recevoir de citations. Retirez-les d’abord.',
	'agentConversationComposer.command.runs':
		'S’exécute comme une commande. {agent} ne voit pas le résultat.',
	'agentConversationComposer.placeholder.afterCommand': 'Envoyer après la commande…',
	'agentConversationComposer.queue.afterCommand': 'Après la commande',
	'agentConversationComposer.reopen.noEffect': '{agent} n’a pas démarré',
	'agentConversationComposer.reopen.notReady':
		'Le shell où il s’exécutait n’est pas encore prêt. Réessayez dans un instant.',
	'agentConversationComposer.reopen.occupied':
		'Un autre programme s’exécute là où il tournait. Réessayez une fois ce programme terminé.',
	'agentConversationComposer.reopen.textWaits':
		'Du texte attend là où il s’exécutait. Passez à « Terminal », puis exécutez-le ou effacez-le d’abord.',
	'agentConversationComposer.reopen.unsupported':
		'Impossible de le rouvrir ici. Démarrez une conversation dans un nouvel onglet, puis choisissez-y « Ouvrir une conversation précédente ».',
	'agentConversationComposer.send.afterCommand': 'Envoyer après la commande',
	'agentConversationComposer.start.agent': 'Agent',
	'agentConversationComposer.start.folder': 'Dossier',
	'agentConversationComposer.start.lastShown': 'Dernier écran affiché par {agent} avant son arrêt',
	'agentConversationComposer.start.newWorktree': 'Nouvel arbre de travail',
	'agentConversationComposer.start.notChanged': 'Choix de départ inchangé',
	'agentConversationComposer.start.starting': '{agent} démarre…',
	'agentConversationComposer.start.taking': 'Transmission de votre message à {agent}…',
	'agentConversationComposer.start.terminalShown': 'Ce que le terminal affichait',
	'agentConversationComposer.start.terminalWaits':
		'{agent} n’a pas encore démarré. Le terminal attend peut-être votre réponse.',
	'agentConversationComposer.start.toTerminal': 'Passer au terminal',
	'agentConversationComposer.start.workspaceFolder': 'Dossier de l’espace de travail',
	'agentConversationComposer.answerFirst': 'Répondez d’abord à la question ci-dessus',
	'agentConversationComposer.attachment.blocks':
		'Un fichier n’a pas pu être ajouté : retirez-le ou réessayez',
	'agentConversationComposer.attachment.failed': 'Impossible de l’ajouter',
	'agentConversationComposer.attachment.list': 'Fichiers du prochain message',
	'agentConversationComposer.attachment.noFiles':
		'{name} n’a pas été ajouté : {agent} n’accepte pas les fichiers',
	'agentConversationComposer.attachment.noImages':
		'{name} n’a pas été ajouté : {agent} n’accepte pas les images',
	'agentConversationComposer.attachment.reading': 'Ajout de {name}, {share, number, percent}',
	'agentConversationComposer.attachment.refused':
		'{name} n’a pas été ajouté : {agent} ne l’a pas accepté',
	'agentConversationComposer.attachment.refusedReason': '{name} n’a pas été ajouté : {reason}',
	'agentConversationComposer.attachment.remove': 'Retirer {name}',
	'agentConversationComposer.attachment.removeShort': 'Retirer',
	'agentConversationComposer.attachment.tooLarge':
		'{name} n’a pas été ajouté : il fait {size}, et {agent} accepte jusqu’à {limit}',
	'agentConversationComposer.attachment.waiting': 'Envoi dès que les fichiers sont ajoutés',
	'agentConversationComposer.autoAllow.failed':
		'Impossible de modifier « Autoriser les confirmations »',
	'agentConversationComposer.autoAllow.on': 'Autorisation auto',
	'agentConversationComposer.backToMain': 'Retour à la conversation principale',
	'agentConversationComposer.background.command': 'Commande',
	'agentConversationComposer.background.commands':
		'{count, plural, one {# commande en cours} other {# commandes en cours}}',
	'agentConversationComposer.background.label': 'Tâches en arrière-plan',
	'agentConversationComposer.background.monitor': 'Surveillance',
	'agentConversationComposer.background.nextFire': 'Prochaine : {time}',
	'agentConversationComposer.background.open': 'Ouvrir la conversation',
	'agentConversationComposer.background.output': 'Sortie',
	'agentConversationComposer.background.outputFailed': 'Impossible d’afficher la sortie de {title}',
	'agentConversationComposer.background.started': 'Aller à son lancement',
	'agentConversationComposer.background.schedule': 'Planification',
	'agentConversationComposer.background.stopFailed': 'Impossible d’arrêter {title}',
	'agentConversationComposer.background.subagent': 'Sous-agent',
	'agentConversationComposer.background.subagents':
		'{count, plural, one {# sous-agent en cours} other {# sous-agents en cours}}',
	'agentConversationComposer.background.summary':
		'{count, plural, one {# tâche en arrière-plan en cours} other {# tâches en arrière-plan en cours}}',
	'agentConversationComposer.background.unknown': 'État inconnu',
	'agentConversationComposer.background.waiting': 'En attente',
	'agentConversationComposer.discardAndSend': 'Abandonner et envoyer',
	'agentConversationComposer.discardUnsure':
		'Impossible de savoir si le texte a été abandonné, votre message n’a donc pas été envoyé',
	'agentConversationComposer.collaboration.defaultDescription': 'Se met directement au travail',
	'agentConversationComposer.collaboration.planDescription':
		'Établit d’abord un plan et commence après votre accord',
	'agentConversationComposer.command.compact':
		'Demander à {agent} de compacter la conversation jusqu’ici',
	'agentConversationComposer.command.afterTurn': '{command} doit attendre la fin de ce tour',
	'agentConversationComposer.command.context': 'Voir le contexte utilisé',
	'agentConversationComposer.command.earlier': 'Ouvrir une conversation précédente',
	'agentConversationComposer.command.fork': 'Continuer dans une copie de cette conversation',
	'agentConversationComposer.command.fresh': 'Démarrer une nouvelle conversation',
	'agentConversationComposer.command.group.agent': 'Autres commandes {agent}',
	'agentConversationComposer.command.group.conversation': 'Conversation',
	'agentConversationComposer.command.group.model': 'Modèle et mode',
	'agentConversationComposer.command.group.recent': 'Utilisées récemment',
	'agentConversationComposer.command.group.skill': 'Compétences',
	'agentConversationComposer.command.group.view': 'Affichage',
	'agentConversationComposer.command.group.yours': 'Vos commandes',
	'agentConversationComposer.command.help': 'Lister les commandes',
	'agentConversationComposer.command.model': 'Ouvrir le menu des modèles',
	'agentConversationComposer.command.needs': '{command} doit être suivie de {argument}',
	'agentConversationComposer.command.notHere':
		'{command} ne peut pas être utilisée dans une conversation',
	'agentConversationComposer.command.open': 'Ouvrir un fichier',
	'agentConversationComposer.command.openArgument': "'<fichier>'",
	'agentConversationComposer.command.usage': 'Ouvrir les détails d’utilisation',
	'agentConversationComposer.compact.failed': 'Les messages précédents n’ont pas été compactés',
	'agentConversationComposer.compact.nothing': 'il n’y a peut-être encore rien à compacter',
	'agentConversationComposer.control.collaboration': 'Collaboration',
	'agentConversationComposer.control.agentDefaultModeName': 'Mode par défaut',
	'agentConversationComposer.control.agentDefaultModelName': 'Modèle par défaut',
	'agentConversationComposer.control.agentDefaultMode': 'Le mode sur lequel {agent} est réglé',
	'agentConversationComposer.control.agentDefaultModel': 'Le modèle sur lequel {agent} est réglé',
	'agentConversationComposer.control.custom': 'Personnalisé',
	'agentConversationComposer.control.effort': 'Effort',
	'agentConversationComposer.control.failed': 'Impossible de passer à {value}',
	'agentConversationComposer.control.label': '{group} : {value}',
	'agentConversationComposer.control.locked': 'Modifiable après ce tour',
	'agentConversationComposer.control.mode': 'Mode',
	'agentConversationComposer.control.model': 'Modèle',
	'agentConversationComposer.control.modelEffort': '{model} · {effort}',
	'agentConversationComposer.control.more': 'Plus',
	'agentConversationComposer.control.noValues': '{agent} ne propose aucune valeur à choisir ici',
	'agentConversationComposer.control.permissions': 'Autorisations',
	'agentConversationComposer.control.stopped':
		'Impossible de passer à {value} ; arrêt sur {stopped}',
	'agentConversationComposer.control.stoppedFreer':
		'Impossible de passer à {value} ; arrêt sur {stopped}, qui vous sollicite moins qu’avant',
	'agentConversationComposer.control.switching': 'Changement…',
	'agentConversationComposer.dealWithAbove': 'Traitez d’abord l’étape ci-dessus',
	'agentConversationComposer.disabled.disconnected': 'Connexion à {agent} perdue',
	'agentConversationComposer.disabled.ended': '{agent} s’est arrêté',
	'agentConversationComposer.disabled.replay':
		'Impossible d’envoyer des messages dans une relecture',
	'agentConversationComposer.disabled.subagent':
		'Ce sous-agent ne reçoit de messages que de l’agent principal',
	'agentConversationComposer.dismiss': 'Fermer',
	'agentConversationComposer.divider.effort': 'Effort passé à {value}',
	'agentConversationComposer.divider.join': '{before} · {after}',
	'agentConversationComposer.divider.mode': 'Mode passé à {value}',
	'agentConversationComposer.divider.model': 'Modèle passé à {value}',
	'agentConversationComposer.draftKept': 'Votre message est conservé : « {text} »',
	'agentConversationComposer.draftKept.pieces':
		'Ce que vous avez ajouté à votre message est conservé',
	'agentConversationComposer.effort.default': 'Par défaut',
	'agentConversationComposer.effort.defaultDescription':
		'Autant que le modèle réfléchit de lui-même',
	'agentConversationComposer.effort.high': 'Élevé',
	'agentConversationComposer.effort.highDescription':
		'Réfléchit plus longtemps ; pour les problèmes difficiles',
	'agentConversationComposer.effort.low': 'Faible',
	'agentConversationComposer.effort.lowDescription':
		'Réfléchit peu et répond vite ; pour les changements simples',
	'agentConversationComposer.effort.max': 'Maximal',
	'agentConversationComposer.effort.maxDescription':
		'Réfléchit aussi longtemps que nécessaire ; le plus lent',
	'agentConversationComposer.effort.medium': 'Moyen',
	'agentConversationComposer.effort.mediumDescription':
		'Équilibre vitesse et profondeur ; pour la plupart des tâches',
	'agentConversationComposer.effort.minimal': 'Minimal',
	'agentConversationComposer.effort.minimalDescription': 'Réfléchit à peine ; le plus rapide',
	'agentConversationComposer.effort.none': 'Aucun',
	'agentConversationComposer.effort.noneDescription': 'Répond sans réfléchir au préalable',
	'agentConversationComposer.effort.xhigh': 'Très élevé',
	'agentConversationComposer.effort.xhighDescription':
		'Réfléchit bien plus longtemps ; pour les problèmes les plus durs',
	'agentConversationComposer.exit.armed': 'Appuyez de nouveau sur {keys} pour quitter {agent}',
	'agentConversationComposer.exit.notTyped': '{keys} n’a pas atteint {agent}',
	'agentConversationComposer.input.label': 'Message à {agent}',
	'agentConversationComposer.mode.acceptEdits': 'Accepter les modifications',
	'agentConversationComposer.mode.acceptEditsDescription':
		'Modifie les fichiers sans demander ; demande toujours avant d’exécuter des commandes',
	'agentConversationComposer.mode.acceptEditsRestDescription':
		'Modifie les fichiers sans demander ; le reste dépend des autorisations réglées dans {agent}',
	'agentConversationComposer.mode.asksFirst': 'Demander d’abord',
	'agentConversationComposer.mode.asksNothing': 'Rien ne vous est demandé au préalable',
	'agentConversationComposer.mode.auto': 'Auto',
	'agentConversationComposer.mode.autoDescription': 'Décide seul ; ne demande qu’en cas de risque',
	'agentConversationComposer.mode.bypassPermissions': 'Ignorer toutes les confirmations',
	'agentConversationComposer.mode.default': 'Par défaut',
	'agentConversationComposer.mode.defaultDescription':
		'Demande avant de modifier des fichiers ou d’exécuter des commandes',
	'agentConversationComposer.mode.defaultOwnDescription':
		'{agent} demande selon son propre réglage d’autorisation',
	'agentConversationComposer.mode.fullAccess': 'Accès complet',
	'agentConversationComposer.mode.fullAccessDescription':
		'Rien ne vous est demandé, et il n’y a pas de bac à sable',
	'agentConversationComposer.mode.notOffered': '{agent} ne propose pas ce mode ici',
	'agentConversationComposer.mode.plan': 'Plan',
	'agentConversationComposer.mode.planDescription':
		'Analyse et rédige un plan avant de faire des modifications',
	'agentConversationComposer.mode.readOnly': 'Lecture seule',
	'agentConversationComposer.mode.readOnlyDescription':
		'Peut seulement consulter ; demande avant de modifier des fichiers ou d’exécuter des commandes',
	'agentConversationComposer.mode.sandboxAutoDescription':
		'Travaille en autonomie dans un bac à sable',
	'agentConversationComposer.mode.workspaceAutoDescription':
		'Travaille dans l’espace de travail sans demander ; demande avant d’en sortir ou d’aller en ligne',
	'agentConversationComposer.modelList.closeFailed': 'La liste des modèles ne s’est pas fermée',
	'agentConversationComposer.modelList.openFailed': 'Impossible d’ouvrir la liste des modèles',
	'agentConversationComposer.modelList.opening': 'Lecture des modèles…',
	'agentConversationComposer.modelList.search': 'Rechercher un modèle',
	'agentConversationComposer.modelList.noMatch': 'Aucun modèle ne correspond',
	'agentConversationComposer.modelList.cut': '{agent} a d’autres modèles que ceux listés ici',
	'agentConversationComposer.notDiscarded': 'Impossible de l’abandonner',
	'agentConversationComposer.notSent':
		'Non envoyé ; votre message est revenu dans la zone de saisie',
	'agentConversationComposer.handedBack': 'Le texte non envoyé est revenu dans la zone de saisie',
	'agentConversationComposer.option.afterTurn': 'Après ce tour',
	'agentConversationComposer.option.fromNextMessage':
		'S’applique dès votre prochain message ; ce tour continue comme avant',
	'agentConversationComposer.pasted.characters':
		'Texte collé · {count, plural, one {# caractère} other {# caractères}}',
	'agentConversationComposer.pasted.lines':
		'Texte collé · {lines, plural, one {# ligne} other {# lignes}}',
	'agentConversationComposer.pasted.list': 'Texte collé',
	'agentConversationComposer.pasted.remove': 'Retirer le texte collé',
	'agentConversationComposer.placeholder.afterTurn':
		'Mettre un message en attente jusqu’à la fin du tour…',
	'agentConversationComposer.placeholder.idle': 'Envoyer un message à {agent}',
	'agentConversationComposer.placeholder.intoTurn': 'Ajouter à ce tour…',
	'agentConversationComposer.placeholder.stopAndSend': 'Arrêter ce tour et envoyer…',
	'agentConversationComposer.putBack': 'Remettre dans la saisie',
	'agentConversationComposer.queue.afterTurn': 'Après ce tour',
	'agentConversationComposer.queue.edit': 'Modifier',
	'agentConversationComposer.queue.editBlocked':
		'Videz la zone de saisie pour modifier un message en attente',
	'agentConversationComposer.queue.editFailed': 'Impossible de reprendre le message en attente',
	'agentConversationComposer.queue.intoTurn': 'Pendant ce tour',
	'agentConversationComposer.queue.label': 'Messages en attente',
	'agentConversationComposer.queue.remove': 'Retirer',
	'agentConversationComposer.queue.removeFailed': 'Impossible de retirer le message en attente',
	'agentConversationComposer.queue.removing': 'Retrait…',
	'agentConversationComposer.queue.sendNow': 'Envoyer maintenant',
	'agentConversationComposer.queue.sendNowFailed':
		'Impossible d’envoyer le message en attente maintenant',
	'agentConversationComposer.queue.summary':
		'{count, plural, one {# en attente} other {# en attente}}',
	'agentConversationComposer.queue.taking': 'Reprise…',
	'agentConversationComposer.queuedInstead': 'Mis en attente jusqu’à la fin du tour',
	'agentConversationComposer.quote.list': 'Citations',
	'agentConversationComposer.quote.remove': 'Retirer la citation',
	'agentConversationComposer.refused.agentGone': '{agent} s’est arrêté',
	'agentConversationComposer.refused.busy': 'l’action précédente est encore en cours',
	'agentConversationComposer.refused.draftPresent':
		'un long texte antérieur n’a jamais été envoyé, et seule une partie est lisible ici',
	'agentConversationComposer.refused.noEffect': '{agent} n’a pas répondu',
	'agentConversationComposer.refused.notDelivered': 'la demande n’est pas parvenue à {agent}',
	'agentConversationComposer.refused.personTyped':
		'une autre saisie est parvenue à {agent} en même temps, l’opération s’est donc arrêtée',
	'agentConversationComposer.refused.stateChanged':
		'{agent} venait de passer à autre chose ; réessayez',
	'agentConversationComposer.refused.terminalChanged': '{agent} a changé ici',
	'agentConversationComposer.refused.terminalTooOld':
		'{agent} tourne dans un terminal resté sur une ancienne version d’Orchbee ; redémarrez ce terminal pour l’utiliser ici',
	'agentConversationComposer.refused.tooLong':
		'il dépasse 128 Ko, trop pour un seul envoi ; envoyez-le en plusieurs parties',
	'agentConversationComposer.refused.turnRunning':
		'{agent} travaille encore, réessayez quand il aura terminé',
	'agentConversationComposer.refused.unknownCommand': '{agent} ne connaît pas cette commande',
	'agentConversationComposer.refused.unknownScreen':
		'Orchbee n’a pas pu lire ce qui s’affiche dans {agent}',
	'agentConversationComposer.refused.unreachable': 'Orchbee n’a pas pu joindre {agent}',
	'agentConversationComposer.refused.unsendable':
		'il contient des caractères non acceptés par {agent}',
	'agentConversationComposer.refused.unsupported': '{agent} ne propose pas cela pour le moment',
	'agentConversationComposer.send': 'Envoyer',
	'agentConversationComposer.send.afterTurn': 'Envoyer après ce tour',
	'agentConversationComposer.send.intoTurn': 'Envoyer dans ce tour',
	'agentConversationComposer.send.otherWays': 'Autres façons d’envoyer',
	'agentConversationComposer.send.stopAndSend': 'Arrêter, puis envoyer',
	'agentConversationComposer.sending': 'Envoi…',
	'agentConversationComposer.shortcut.focusRequest': 'Aller à ce qui vous attend',
	'agentConversationComposer.shortcut.interrupt': 'Interrompre ou quitter l’agent',
	'agentConversationComposer.shortcut.sendOtherWay': 'Envoyer de l’autre façon',
	'agentConversationComposer.shortcut.stop': 'Arrêter l’agent',
	'agentConversationComposer.stop': 'Arrêter',
	'agentConversationComposer.stop.failed': 'Impossible d’arrêter {agent}',
	'agentConversationComposer.stop.noResponse': '{agent} ne répond pas à la demande d’arrêt',
	'agentConversationComposer.stop.queueKept':
		'Arrêté ; {count, plural, one {# message en attente n’a pas été envoyé} other {# messages en attente n’ont pas été envoyés}}',
	'agentConversationComposer.stop.waiting': 'Ne plus attendre. La commande continue de s’exécuter.',
	'agentConversationComposer.stopping': 'Arrêt…',
	'agentConversationComposer.suggestion.commands': 'Commandes',
	'agentConversationComposer.suggestion.files': 'Fichiers à mentionner',
	'agentConversationComposer.suggestion.looking': 'Recherche…',
	'agentConversationComposer.suggestion.more': 'Recherche toujours en cours…',
	'agentConversationComposer.suggestion.noCommands': 'Aucune commande correspondante',
	'agentConversationComposer.suggestion.noFiles': 'Aucun fichier correspondant',
	'agentConversationComposer.tryAgain': 'Réessayer',
	'agentConversationComposer.unsure': 'Envoi non confirmé',
	'agentConversationComposer.usage.compactNow': 'Compacter maintenant',
	'agentConversationComposer.usage.compacted':
		'La quantité utilisée réapparaît après la prochaine réponse',
	'agentConversationComposer.usage.compactsAt':
		'À {at} tokens, {agent} compacte de lui-même les messages précédents',
	'agentConversationComposer.usage.compactsNext':
		'{agent} va maintenant compacter les messages précédents',
	'agentConversationComposer.usage.compactsWhenFull':
		'Quand le contexte est presque plein, {agent} compacte de lui-même les messages précédents',
	'agentConversationComposer.usage.context': 'Contexte',
	'agentConversationComposer.usage.contextChip': 'Contexte {used}',
	'agentConversationComposer.usage.contextCompacted': 'Contexte tout juste compacté',
	'agentConversationComposer.usage.contextDetails': 'Voir ce qui le remplit',
	'agentConversationComposer.usage.contextFill':
		'Contexte : {share, number, percent} utilisés, {left} restants',
	'agentConversationComposer.usage.contextTaken': 'Contexte : {used} utilisés',
	'agentConversationComposer.usage.cost': 'Coût : {cost}',
	'agentConversationComposer.usage.duration': 'Durée : {duration}',
	'agentConversationComposer.usage.label': 'Détails d’utilisation',
	'agentConversationComposer.usage.left': '{left} restants',
	'agentConversationComposer.usage.quotaChip':
		'Utilisation {share, number, percent}, réinitialisation : {time}',
	'agentConversationComposer.usage.quotaChipNoReset': 'Utilisation {share, number, percent}',
	'agentConversationComposer.usage.used': '{used} utilisés',
	'agentConversationComposer.waitForTurn': 'Vous pourrez envoyer à la fin de ce tour',
	'agentConversationComposer.waitForStep': 'Attendez la fin de l’étape ci-dessus',
	'agentConversationComposer.withReason': '{text} : {reason}',
} as const satisfies Readonly<Partial<Record<AgentConversationComposerMessageId, string>>>;
