import type { ProjectedTerminalMessageId } from '../en-US';

export const frFRProjectedTerminalMessages = {
	'terminal.projected.action.category': 'Terminal',
	'terminal.projected.action.clear': 'Effacer le terminal',
	'terminal.projected.action.copy': 'Copier',
	'terminal.projected.action.copyLink': 'Copier le lien ou le chemin',
	'terminal.projected.action.findNext': 'Résultat suivant',
	'terminal.projected.action.findOpen': 'Rechercher dans le terminal',
	'terminal.projected.action.findPrevious': 'Résultat précédent',
	'terminal.projected.action.hintsOpen': 'Sélection rapide',
	'terminal.projected.action.insertPaths': 'Insérer des chemins',
	'terminal.projected.action.insertText': 'Insérer du texte',
	'terminal.projected.action.openLink': 'Ouvrir le lien ou le fichier',
	'terminal.projected.action.paste': 'Coller',
	'terminal.projected.action.promptNext': 'Défiler jusqu’à l’invite du shell suivante',
	'terminal.projected.action.promptPrevious': 'Défiler jusqu’à l’invite du shell précédente',
	'terminal.projected.action.reset': 'Réinitialiser le terminal',
	'terminal.projected.action.scrollLineDown': 'Défiler d’une ligne vers le bas',
	'terminal.projected.action.scrollLineUp': 'Défiler d’une ligne vers le haut',
	'terminal.projected.action.scrollPageDown': 'Défiler d’une page vers le bas',
	'terminal.projected.action.scrollPageUp': 'Défiler d’une page vers le haut',
	'terminal.projected.action.scrollToBottom': 'Défiler jusqu’en bas',
	'terminal.projected.action.scrollToTop': 'Défiler jusqu’en haut',
	'terminal.projected.action.selectAll': 'Tout sélectionner',
	'terminal.projected.action.takeControl': 'Saisir ici',
	'terminal.projected.action.quotaResumeDecline':
		'Ne pas reprendre après la réinitialisation du quota',
	'terminal.projected.action.quotaResumeRequest': 'Reprendre après la réinitialisation du quota',
	'terminal.projected.unavailable.disconnected': 'Terminal déconnecté',
	'terminal.projected.unavailable.noSelection': 'Sélectionnez d’abord du texte',
	'terminal.projected.accessibility.deleted': 'Supprimé : {text}',
	'terminal.projected.accessibility.row': 'Ligne {row} du terminal : {text}',
	'terminal.projected.accessibility.screenCursor':
		'Écran du terminal, curseur à la ligne {row}, colonne {column}',
	'terminal.projected.accessibility.selection': 'Texte sélectionné : {text}',
	'terminal.projected.connectionFailure': 'La connexion au terminal a échoué.',
	'terminal.projected.connectionRecovering': 'Reconnexion…',
	'terminal.projected.disconnected': 'Déconnecté',
	'terminal.projected.exited': 'Le terminal s’est arrêté',
	'terminal.projected.connectionRetry': 'Réessayer',
	'terminal.projected.machine.disconnected': 'Machine déconnectée',
	'terminal.projected.machine.disconnectedDescription':
		'Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé. Pour connecter la machine, sélectionnez Connecter sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect ».',
	'terminal.projected.machine.givenUpDescription':
		'Orchbee a cessé de tenter de se reconnecter à la machine de ce terminal et ne peut pas joindre ses terminaux. Un nouveau terminal sur cette machine relancera la tentative.',
	'terminal.projected.machine.heldBySession': 'En attente d’une autre session',
	'terminal.projected.machine.heldBySessionDescription':
		'La session « {session} » exécute encore Orchbee {version} et conserve les connexions aux machines. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé. Une fois cette session mise à jour, les machines se connectent ici automatiquement. Basculer vers cette session la met à jour.',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'Une autre session exécute encore Orchbee {version} et conserve les connexions aux machines. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé. Une fois cette session mise à jour, les machines se connectent ici automatiquement. Basculer vers une session plus ancienne la met à jour.',
	'terminal.projected.machine.hubElevated': 'Bloqué par un Orchbee administrateur',
	'terminal.projected.machine.hubElevatedDescription':
		'Un Orchbee exécuté en tant qu’administrateur sur cet ordinateur, par exemple ouvert via SSH ou dans un terminal administrateur, conserve les connexions aux machines ; la machine de ce terminal ne peut donc pas se reconnecter. Fermez cet Orchbee et la machine se reconnectera automatiquement. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé.',
	'terminal.projected.machine.localNeedsUpdate': 'Cet ordinateur doit être mis à jour',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'Orchbee sur la machine de ce terminal est plus récent que sur cet ordinateur. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé. Pour mettre à jour cet ordinateur, ouvrez Paramètres › À propos › Mises à jour.',
	'terminal.projected.machine.needsUpdate': 'La machine doit être mise à jour',
	'terminal.projected.machine.needsUpdateDescription':
		'Orchbee sur la machine de ce terminal est plus ancien que sur cet ordinateur. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez n’est pas envoyé. Pour la mettre à jour, sélectionnez Mettre à jour sur sa page dans Paramètres › Machines, ou exécutez « orchbee machine connect --install ».',
	'terminal.projected.machine.reconnectingDescription':
		'Orchbee a perdu le contact avec la machine de ce terminal et tente de se reconnecter. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez d’ici là n’est pas envoyé.',
	'terminal.projected.machine.removed': 'Machine retirée',
	'terminal.projected.machine.stopped': 'Arrêté par {machine}',
	'terminal.projected.machine.stoppedDescription':
		'{machine} a repris ces terminaux, et les programmes qu’ils contenaient se sont arrêtés. Un nouveau terminal sur {machine} l’emprunte de nouveau.',
	'terminal.projected.machine.stoppedUnnamed': 'Arrêté par sa machine',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'Leur machine a repris ces terminaux, et les programmes qu’ils contenaient se sont arrêtés. Un nouveau terminal sur cette machine l’emprunte de nouveau.',
	'terminal.projected.machine.switchToSession': 'Basculer vers {session}',
	'terminal.projected.machine.update': 'Mettre à jour',
	'terminal.projected.machine.updateThisComputer': 'Mettre à jour cet ordinateur',
	'terminal.projected.machine.updating': 'Mise à jour de la machine…',
	'terminal.projected.machine.updatingDescription':
		'Orchbee met à jour la machine de ce terminal vers la version de cet ordinateur. Les programmes continuent de s’exécuter sur la machine ; ce que vous tapez d’ici là n’est pas envoyé.',
	'terminal.projected.runtime.givenUp': 'Impossible de se reconnecter',
	'terminal.projected.runtime.givenUpDescription':
		'Les programmes continuent de s’exécuter, mais Orchbee ne peut pas les joindre et continue d’essayer. Arrêter toutes les sessions et quitter les arrête ; le prochain démarrage rouvre votre disposition.',
	'terminal.projected.runtime.reconnectingDescription':
		'Orchbee a perdu le contact avec ses terminaux et tente de se reconnecter. Les programmes continuent de s’exécuter ; ce que vous tapez d’ici là n’est pas envoyé.',
	'terminal.projected.control.busy':
		'Impossible de saisir ici : les fenêtres d’Orchbee affichent trop de terminaux à la fois. Affichez-en moins, puis réessayez.',
	'terminal.projected.control.outcomeUnknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'terminal.projected.control.refused': 'Impossible de diriger la saisie vers cette fenêtre.',
	'terminal.projected.control.take': 'Saisir ici',
	'terminal.projected.control.taking': 'Basculement…',
	'terminal.projected.control.viewOnly': 'Affichage seul',
	'terminal.projected.control.viewOnlyCropped': 'Affichage seul · Affichage partiel',
	'terminal.projected.control.viewOnlyCroppedReason':
		'Envoyez votre saisie vers ce terminal. D’ici là, seule la partie autour du curseur est affichée ; faites défiler vers le haut pour lire le reste.',
	'terminal.projected.control.viewOnlyReason': 'Envoyez votre saisie vers ce terminal.',
	'terminal.projected.quotaResume.accept': 'Reprendre',
	'terminal.projected.quotaResume.decline': 'Ne pas reprendre',
	'terminal.projected.quotaResume.dismiss': 'Ignorer',
	'terminal.projected.quotaResume.due':
		'Reprise en cours · {sends, select, prompt {envoie : {prompt}} other {envoie votre brouillon}}',
	'terminal.projected.quotaResume.failed': 'Impossible de reprendre',
	'terminal.projected.quotaResume.held':
		'Reprise dès que vous avez fini · {sends, select, prompt {envoie : {prompt}} other {envoie votre brouillon}}',
	'terminal.projected.quotaResume.inUse': 'Pas de reprise : le terminal était utilisé',
	'terminal.projected.quotaResume.notChanged': 'Impossible d’appliquer la modification.',
	'terminal.projected.quotaResume.now': 'Reprendre maintenant',
	'terminal.projected.quotaResume.offered': 'Reprendre ({time}) ?',
	'terminal.projected.quotaResume.waiting':
		'Reprise : {time} · {sends, select, prompt {envoie : {prompt}} other {envoie votre brouillon}}',
	'terminal.projected.failure.control':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
	'terminal.projected.failure.input': 'Impossible d’envoyer la saisie.',
	'terminal.projected.failure.request': 'Impossible de terminer l’action du terminal.',
	'terminal.projected.failure.resize': 'Impossible de redimensionner le terminal.',
	'terminal.projected.failure.selection': 'Impossible de mettre à jour la sélection.',
	'terminal.projected.runtimeFailure': 'Échec du terminal',
	'terminal.projected.copy.failed': 'Impossible de copier la sélection.',
	'terminal.projected.clipboard.writeFailed':
		'Impossible de copier le texte dans le presse-papiers.',
	'terminal.projected.commandCompleted.body':
		'Commande terminée en {duration, number} secondes avec le code de sortie {exitCode, number}.',
	'terminal.projected.commandCompleted.title': 'Commande du terminal terminée',
	'terminal.projected.find.close': 'Fermer la recherche',
	'terminal.projected.find.idle': 'Rechercher dans la sortie conservée du terminal.',
	'terminal.projected.find.invalidRegex': 'Entrez une expression régulière valide.',
	'terminal.projected.find.label': 'Rechercher dans le terminal',
	'terminal.projected.find.matchCase': 'Respecter la casse',
	'terminal.projected.find.next': 'Résultat suivant',
	'terminal.projected.find.noResults': 'Aucun résultat',
	'terminal.projected.find.placeholder': 'Rechercher',
	'terminal.projected.find.previous': 'Résultat précédent',
	'terminal.projected.find.result': 'Résultat {current, number} sur {total, number}',
	'terminal.projected.find.resultLimit': 'Affichage des {total, number} premiers résultats.',
	'terminal.projected.find.searching': 'Recherche dans la sortie conservée du terminal…',
	'terminal.projected.find.timeout': 'Recherche arrêtée : le délai maximal a été atteint.',
	'terminal.projected.find.unavailable': 'Impossible de rechercher dans la sortie du terminal.',
	'terminal.projected.find.useRegex': 'Utiliser une expression régulière',
	'terminal.projected.find.wholeWord': 'Mot entier',
	'terminal.projected.history.evicted':
		'La sortie antérieure du terminal a été retirée de l’historique conservé.',
	'terminal.projected.history.range':
		'Affichage des lignes {start} à {end} du terminal sur {total}.',
	'terminal.projected.history.unavailable':
		'L’historique conservé du terminal n’est pas disponible pour cette connexion.',
	'terminal.projected.hints.active':
		'{count, plural, one {# indicateur de terminal est actif.} other {# indicateurs de terminal sont actifs.}} Tapez une étiquette ou appuyez sur Escape pour annuler.',
	'terminal.projected.hints.failed': 'Impossible d’utiliser la cible sélectionnée.',
	'terminal.projected.hints.loading': 'Recherche des indicateurs du terminal…',
	'terminal.projected.hints.noMatches':
		'Aucune cible prise en charge n’est visible dans le terminal.',
	'terminal.projected.hints.stale': 'Impossible de sélectionner la cible : la sortie a changé.',
	'terminal.projected.hints.unavailable':
		'Impossible de rechercher des cibles dans la sortie visible.',
	'terminal.projected.input': 'Saisie du terminal',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': 'Flèche bas',
	'terminal.projected.mobile.arrowLeft': 'Flèche gauche',
	'terminal.projected.mobile.arrowRight': 'Flèche droite',
	'terminal.projected.mobile.arrowUp': 'Flèche haut',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'Commandes mobiles du terminal',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'Masquer le clavier',
	'terminal.projected.mobile.keyboard.show': 'Afficher le clavier',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'Progression de la tâche du terminal',
	'terminal.projected.link.actions': 'Actions sur le lien',
	'terminal.projected.link.blocked':
		'Impossible d’ouvrir le lien : les liens de ce type sont bloqués.',
	'terminal.projected.link.copied': 'Copié',
	'terminal.projected.link.copy': 'Copier le lien',
	'terminal.projected.link.copyEmail': 'Copier l’adresse e-mail',
	'terminal.projected.link.copyFailed': 'Impossible de copier le lien.',
	'terminal.projected.link.copyPath': 'Copier le chemin',
	'terminal.projected.link.failed': 'Impossible d’ouvrir le lien ou le fichier.',
	'terminal.projected.link.fileMissing': 'Impossible d’ouvrir le fichier : il n’existe pas.',
	'terminal.projected.link.fileOutside':
		'Impossible d’ouvrir le fichier : il se trouve en dehors du répertoire actuel de l’espace de travail.',
	'terminal.projected.link.folder': 'Impossible d’afficher l’aperçu d’un dossier.',
	'terminal.projected.link.onlyOn': 'Accessible uniquement sur {machine}',
	'terminal.projected.link.openEmail': 'Rédiger un e-mail',
	'terminal.projected.link.openFile': 'Ouvrir le fichier',
	'terminal.projected.link.openInOrchbee': 'Ouvrir dans Orchbee',
	'terminal.projected.link.openInSystemBrowser': 'Ouvrir dans le navigateur système',
	'terminal.projected.link.openUrl': 'Ouvrir le lien',
	'terminal.projected.link.shortcut': '{modifier} + clic',
	'terminal.projected.link.stale': 'Impossible d’ouvrir la cible : elle a changé.',
	'terminal.projected.paste.failed': 'Impossible de coller le texte du presse-papiers.',
	'terminal.projected.paste.sendFailed':
		'Impossible de coller : les fichiers ne sont pas parvenus à la machine de ce terminal.',
	'terminal.projected.paste.sending': 'Envoi vers la machine de ce terminal…',
	'terminal.projected.paste.sendNoSpace':
		'Impossible de coller : la machine de ce terminal n’a plus d’espace disque.',
	'terminal.projected.paste.sendTooLarge':
		'Impossible de coller : un collage vers une autre machine est limité à 64 Mo.',
	'terminal.projected.paste.sendUnreadable':
		'Impossible de coller : un fichier n’a pas pu être lu. Les dossiers ne peuvent pas être collés vers une autre machine.',
	'terminal.projected.pasteReview.cancel': 'Annuler',
	'terminal.projected.pasteReview.confirm': 'Coller',
	'terminal.projected.pasteReview.controls':
		'{count, plural, one {# caractère de contrôle sera remplacé} other {# caractères de contrôle seront remplacés}} par des espaces.',
	'terminal.projected.pasteReview.description': 'Vérifiez ce texte avant de l’envoyer au terminal.',
	'terminal.projected.pasteReview.multiline':
		'Ce collage contient plusieurs lignes et peut exécuter plusieurs commandes.',
	'terminal.projected.pasteReview.original': 'Texte collé d’origine',
	'terminal.projected.pasteReview.title': 'Vérifier le collage dans le terminal',
	'terminal.projected.pasteReview.truncated': 'Aperçu tronqué.',
	'terminal.projected.screen': 'Écran du terminal',
	'terminal.projected.selection.evicted':
		'La sélection du terminal a été retirée de l’historique conservé.',
	'terminal.projected.launch.close': 'Fermer',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {Ce dossier n’est pas accessible.} named {Ce dossier n’est pas accessible sur {machine}.} other {Ce dossier n’est pas accessible sur la machine de ce terminal.}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {Ce dossier n’existe pas.} named {Ce dossier n’existe pas sur {machine}.} other {Ce dossier n’existe pas sur la machine de ce terminal.}}',
	'terminal.projected.launch.executableFailed':
		'Impossible de démarrer le programme. Vérifiez que le fichier existe et qu’il est accessible.',
	'terminal.projected.launch.failed': 'Impossible de créer le terminal',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {Ce chemin n’est pas un dossier.} named {Ce chemin n’est pas un dossier sur {machine}.} other {Ce chemin n’est pas un dossier sur la machine de ce terminal.}}',
	'terminal.projected.newTab': 'Nouvel onglet',
	'terminal.projected.newChildTerminal': 'Nouveau terminal enfant',
	'terminal.projected.launch.shellFailed':
		'Impossible de démarrer le shell. Vérifiez son profil de lancement et son répertoire de travail.',
	'terminal.projected.launch.unavailable': 'Terminal indisponible',
	'terminal.projected.heldRestore.title': 'Dossier indisponible',
	'terminal.projected.heldRestore.retry': 'Réessayer',
	'terminal.projected.heldRestore.startInHome': 'Démarrer dans le dossier personnel',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {Le terminal s’est arrêté avant le redémarrage · code {code}} signaled {Le terminal s’est terminé avant le redémarrage · signal {signal}} failed {Le terminal s’est arrêté avant le redémarrage après une défaillance d’exécution} other {Le terminal s’est terminé avant le redémarrage · code de sortie indisponible}}',
	'terminal.projected.endedBeforeRestart.reopen': 'Rouvrir',
	'terminal.projected.display.failed': 'Impossible d’afficher ce terminal',
	'terminal.projected.display.failedDescription':
		'Le terminal continue de s’exécuter. Réessayez pour l’afficher de nouveau.',
	'terminal.projected.display.retry': 'Réessayer',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
