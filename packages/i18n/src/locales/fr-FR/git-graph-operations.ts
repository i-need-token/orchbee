import type { GitGraphOperationsMessageId } from '../en-US';

export const frFRGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Abandonner la fusion} rebase {Abandonner la rebase} pick {Abandonner le cherry-pick} other {Abandonner le revert}}',
	'gitGraphOperations.abort.summary':
		'Tout revient à l’état d’avant le début. Les conflits déjà résolus sont perdus.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Abandonner la fusion} rebase {Abandonner la rebase} pick {Abandonner le cherry-pick} other {Abandonner le revert}}',
	'gitGraphOperations.activity':
		'{act, select, delete {Suppression des branches…} fetch {Récupération…} merge {Fusion…} pick {Copie des commits…} pull {Tirage…} push {Envoi…} rebase {Rebase en cours…} revert {Annulation des modifications…} rewrite {Réécriture des commits…} stash {Remisage…} switch {Basculement…} other {Traitement en cours…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Le rétablissement de vos modifications non validées a provoqué des conflits. Décidez ce qui doit rester ; elles sont aussi conservées dans une remise, rien n’est perdu.',
	'gitGraphOperations.autostash.hint': 'Elles sont rétablies juste après.',
	'gitGraphOperations.autostash.label': 'Mettre de côté mes modifications non validées',
	'gitGraphOperations.autostash.note':
		'Vos modifications non validées sont mises de côté, puis rétablies juste après.',
	'gitGraphOperations.banner.abort': 'Abandonner…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {Dans # fichier, à vous de choisir ce qui reste.} other {Dans # fichiers, à vous de choisir ce qui reste.}}',
	'gitGraphOperations.banner.continue': 'Continuer',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Des conflits dans {files} ne sont pas encore résolus.} =2 {Des conflits dans {files} ne sont pas encore résolus.} other {Des conflits dans # fichiers, dont {files}, ne sont pas encore résolus.}}',
	'gitGraphOperations.banner.open': 'Ouvrir les conflits',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {Une fusion est en cours} rebase {Une rebase est en cours} pick {Un cherry-pick est en cours} other {Un revert est en cours}}',
	'gitGraphOperations.banner.ready': 'Il n’y a plus rien à décider. Continuez pour terminer.',
	'gitGraphOperations.banner.rewriting': 'Réécriture des commits de {branch}',
	'gitGraphOperations.banner.skip': 'Passer ce commit',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {Fusion de {name} dans {branch}} rebase {Rebase de {branch} sur {name}} pick {Copie de {name} sur {branch}} other {Annulation des modifications de {name}}}',
	'gitGraphOperations.blocked.along': 'Les emporter',
	'gitGraphOperations.blocked.alongDetail':
		'Elles sont mises de côté, puis rétablies après le basculement. Là où les deux côtés diffèrent, vous devrez peut-être trancher.',
	'gitGraphOperations.blocked.leave': 'Les laisser dans une remise',
	'gitGraphOperations.blocked.leaveDetail':
		'Elles restent dans le graphe jusqu’à ce que vous les appliquiez.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Basculer vers {name} écraserait certaines d’entre elles.} one {Basculer vers {name} écraserait vos modifications dans ce fichier :} other {Basculer vers {name} écraserait vos modifications dans ces # fichiers :}}',
	'gitGraphOperations.blocked.title': 'Vos modifications non validées bloquent le basculement',
	'gitGraphOperations.branch.carries': 'Vos modifications non validées vous suivent.',
	'gitGraphOperations.branch.submit': 'Créer la branche',
	'gitGraphOperations.branch.switch': 'Basculer dessus',
	'gitGraphOperations.branch.title': 'Créer une branche à partir de {name}',
	'gitGraphOperations.category': 'Graphe Git',
	'gitGraphOperations.clean.all': 'Toutes les {count} branches',
	'gitGraphOperations.clean.content': 'Ses modifications sont dans {name}',
	'gitGraphOperations.clean.done':
		'{count, plural, one {Branche {name} supprimée.} other {# branches supprimées.}}',
	'gitGraphOperations.clean.fetch': 'Récupérer d’abord',
	'gitGraphOperations.clean.gone':
		'Sa branche distante a disparu, {count, plural, one {# commit n’existe} other {# commits n’existent}} qu’ici',
	'gitGraphOperations.clean.held': 'D’autres branches en contiennent tous les commits',
	'gitGraphOperations.clean.kept': 'Absente de {main}, mais entièrement dans {name}',
	'gitGraphOperations.clean.list': 'Branches à supprimer',
	'gitGraphOperations.clean.lost':
		'{count, plural, one {Perte de {name}} other {Perte de # commits, le dernier étant {name}}}',
	'gitGraphOperations.clean.merged': 'Entièrement dans {name}',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# commit n’existe} other {# commits n’existent}} qu’ici',
	'gitGraphOperations.clean.reading': 'Comparaison avec {name}…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Supprimer les branches} one {Supprimer # branche} other {Supprimer # branches}}',
	'gitGraphOperations.clean.submitLost':
		'Supprimer {count, plural, one {# branche} other {# branches}} et {lost, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.clean.summary': 'Les branches fusionnées sont cochées d’office.',
	'gitGraphOperations.clean.title': 'Nettoyer les branches',
	'gitGraphOperations.combine.done': '{count} commits combinés en un seul.',
	'gitGraphOperations.combine.message': 'Message du nouveau commit',
	'gitGraphOperations.combine.submit': 'Combiner',
	'gitGraphOperations.combine.title': 'Combiner {count} commits en un seul',
	'gitGraphOperations.commit.name': '« {subject} »',
	'gitGraphOperations.commit.several': '{count, plural, one {# commit} other {# commits}}',
	'gitGraphOperations.commit.stagedHint':
		'Les modifications restent dans Contrôle de code source jusqu’à ce que vous les validiez.',
	'gitGraphOperations.commit.straightAway': 'Valider immédiatement',
	'gitGraphOperations.delete.content':
		'Ses modifications sont déjà dans {main}, comme après une fusion avec squash : rien de ce qu’elle a apporté n’est perdu.',
	'gitGraphOperations.delete.done': 'Suppression effectuée : {name}.',
	'gitGraphOperations.delete.held': 'D’autres branches contiennent tous ses commits.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {Ce commit n’est dans aucune autre branche et serait perdu :} other {Ces # commits ne sont dans aucune autre branche et seraient perdus :}}',
	'gitGraphOperations.delete.merged': 'Tous ses commits sont dans {other}.',
	'gitGraphOperations.delete.remote': 'Supprimer aussi {upstream}',
	'gitGraphOperations.delete.remoteHint':
		'Toutes les autres personnes qui l’utilisent la perdront aussi.',
	'gitGraphOperations.delete.submit': 'Supprimer la branche',
	'gitGraphOperations.delete.title': 'Supprimer {name}',
	'gitGraphOperations.dialog.cancel': 'Annuler',
	'gitGraphOperations.dialog.changed':
		'Vous êtes maintenant sur {branch} : ceci ne s’applique plus. Fermez et recommencez.',
	'gitGraphOperations.dialog.changedDetached':
		'Vous n’êtes plus sur aucune branche : ceci ne s’applique plus. Fermez et recommencez.',
	'gitGraphOperations.dialog.close': 'Fermer',
	'gitGraphOperations.dialog.command': 'Commande Git',
	'gitGraphOperations.dialog.commits': 'Commits',
	'gitGraphOperations.dialog.copied': 'Copiée',
	'gitGraphOperations.dialog.copyCommand': 'Copier la commande',
	'gitGraphOperations.dialog.gone':
		'L’élément concerné a disparu. Fermez, puis regardez à nouveau le graphe.',
	'gitGraphOperations.dialog.how': 'Méthode',
	'gitGraphOperations.dialog.label': '{label} (facultatif)',
	'gitGraphOperations.dialog.message': 'Message',
	'gitGraphOperations.dialog.more': '{count, plural, one {et # de plus} other {et # de plus}}',
	'gitGraphOperations.dialog.name': 'Nom',
	'gitGraphOperations.dialog.reading': 'Lecture…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# fichier revient à l’état du dernier commit} other {# fichiers reviennent à l’état du dernier commit}}{news, plural, one {, et # nouveau fichier est supprimé :} other {, et # nouveaux fichiers sont supprimés :}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# fichier revient à l’état du dernier commit :} other {# fichiers reviennent à l’état du dernier commit :}}',
	'gitGraphOperations.discard.done': 'Vos modifications ont été ignorées.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {# nouveau fichier est supprimé :} other {# nouveaux fichiers sont supprimés :}}',
	'gitGraphOperations.discard.onlyNew':
		'Il n’y a que de nouveaux fichiers. Ils sont conservés, sauf si vous les supprimez aussi.',
	'gitGraphOperations.discard.submit': 'Ignorer les modifications',
	'gitGraphOperations.discard.title': 'Ignorer toutes les modifications non validées',
	'gitGraphOperations.discard.unread':
		'Tous les fichiers modifiés reviennent à l’état du dernier commit.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Supprimer aussi # nouveau fichier} other {Supprimer aussi # nouveaux fichiers}}',
	'gitGraphOperations.drop.back': 'Ramener {name} à {onto}…',
	'gitGraphOperations.drop.compare': 'Comparer {name} avec {onto}',
	'gitGraphOperations.drop.forward': 'Avancer {name} jusqu’à {onto}',
	'gitGraphOperations.drop.merge': 'Fusionner {name} dans {onto}…',
	'gitGraphOperations.drop.move': 'Déplacer {name} vers {onto}…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {Copier {name} sur {onto}…} other {Copier # commits sur {onto}…}}',
	'gitGraphOperations.drop.pull': 'Tirer {name} dans {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': 'Envoyer {name} vers {onto}{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': 'Placer {name} au-dessus de {onto}…',
	'gitGraphOperations.drop.update': 'Mettre à jour {onto} depuis {name}',
	'gitGraphOperations.edit.action': 'Action pour {name}',
	'gitGraphOperations.edit.done':
		'{count, plural, one {# commit modifié} other {# commits modifiés}} sur {branch}.',
	'gitGraphOperations.edit.drop': 'Retirer',
	'gitGraphOperations.edit.fixup': 'Combiner sans son message',
	'gitGraphOperations.edit.keep': 'Conserver',
	'gitGraphOperations.edit.move': 'Déplacer {name} ou le faire glisser',
	'gitGraphOperations.edit.noneBelow': 'Il n’y a aucun commit en dessous avec lequel le combiner.',
	'gitGraphOperations.edit.noneLeft': 'Au moins un commit doit rester.',
	'gitGraphOperations.edit.reword': 'Modifier le message',
	'gitGraphOperations.edit.squash': 'Combiner avec celui du dessous',
	'gitGraphOperations.edit.submit': 'Appliquer',
	'gitGraphOperations.edit.summary':
		'Le plus récent est en haut. Faites glisser les commits pour changer leur ordre.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Modifier le dernier commit} other {Modifier les # derniers commits}} de {branch}',
	'gitGraphOperations.failure.behind':
		'{upstream} contient des commits que vous n’avez pas encore.',
	'gitGraphOperations.failure.copy': 'Impossible de copier.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {Vos modifications non validées bloquent l’opération.} one {Vos modifications non validées dans {files} bloquent l’opération.} =2 {Vos modifications non validées dans {files} bloquent l’opération.} other {Vos modifications non validées dans # fichiers, dont {files}, bloquent l’opération.}}',
	'gitGraphOperations.failure.long':
		'C’est trop en une seule fois. Raccourcissez le texte ou choisissez moins de commits, puis réessayez.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} contient déjà ces modifications, rien n’a donc été ajouté.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} ne contient plus ces modifications, il n’y avait donc rien à annuler.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {La branche distante que suivait {branch} a disparu.} other {{branch} ne suit pas encore de branche distante.}}',
	'gitGraphOperations.failure.operation':
		'Une fusion ou une rebase est encore en cours. Terminez-la ou abandonnez-la d’abord.',
	'gitGraphOperations.failure.own':
		'{branch} a ses propres commits et ne peut donc pas simplement avancer. Basculez dessus et tirez à la place.',
	'gitGraphOperations.failure.remoteMoved':
		'Le dépôt distant a changé depuis votre dernière récupération, rien n’a donc été envoyé.',
	'gitGraphOperations.failure.stale':
		'Le dépôt a changé entre-temps, rien n’a donc été modifié. Regardez le graphe, puis réessayez.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {Il est toujours dans {name}.} other {Ils sont toujours dans {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {Il n’est dans aucune autre branche. Vous pouvez le récupérer avec « Annuler », et plus tard depuis « Positions précédentes de {branch} ».} other {Ils ne sont dans aucune autre branche. Vous pouvez les récupérer avec « Annuler », et plus tard depuis « Positions précédentes de {branch} ».}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {Il est toujours dans une autre branche.} other {Ils sont toujours dans d’autres branches.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} n’est dans aucune autre branche. Vous pouvez le récupérer avec « Annuler », et plus tard depuis « Positions précédentes de {branch} ».} other {# d’entre eux ne sont dans aucune autre branche. Vous pouvez les récupérer avec « Annuler », et plus tard depuis « Positions précédentes de {branch} ».}}',
	'gitGraphOperations.look.branch': 'Travailler à partir d’ici',
	'gitGraphOperations.look.branchDetail': 'Crée une branche sur ce commit et bascule dessus.',
	'gitGraphOperations.look.branchSubmit': 'Créer et basculer',
	'gitGraphOperations.look.only': 'Juste jeter un coup d’œil',
	'gitGraphOperations.look.onlyDetail':
		'Vos fichiers prennent l’état qu’ils avaient à ce commit. Les commits effectués ici n’appartiennent à aucune branche et se perdent facilement.',
	'gitGraphOperations.look.submit': 'Basculer',
	'gitGraphOperations.look.title': 'Basculer vers {name}',
	'gitGraphOperations.menu.branchFrom': 'Créer une branche à partir de {name}…',
	'gitGraphOperations.menu.branchHere': 'Créer une branche ici…',
	'gitGraphOperations.menu.change': 'Modifier ce commit',
	'gitGraphOperations.menu.clean': 'Nettoyer les branches…',
	'gitGraphOperations.menu.combine': 'Combiner avec le commit du dessous…',
	'gitGraphOperations.menu.combineMany': 'Combiner {count} commits en un seul…',
	'gitGraphOperations.menu.commit': 'Valider dans Contrôle de code source',
	'gitGraphOperations.menu.compareFiles': 'Comparer avec vos fichiers',
	'gitGraphOperations.menu.compareTwo': 'Comparer ces deux commits',
	'gitGraphOperations.menu.compareWith': 'Comparer avec {branch}',
	'gitGraphOperations.menu.copy': 'Copier',
	'gitGraphOperations.menu.copyHash':
		'{count, plural, one {Copier le hachage} other {Copier # hachages}}',
	'gitGraphOperations.menu.copyLink': 'Copier le lien',
	'gitGraphOperations.menu.copyMessage': 'Copier le message',
	'gitGraphOperations.menu.copyName': 'Copier le nom',
	'gitGraphOperations.menu.copyPath': 'Copier le chemin',
	'gitGraphOperations.menu.delete': 'Supprimer…',
	'gitGraphOperations.menu.deleteRemote': 'Supprimer sur {remote}…',
	'gitGraphOperations.menu.deleteStash': 'Supprimer la remise',
	'gitGraphOperations.menu.discard': 'Ignorer toutes les modifications…',
	'gitGraphOperations.menu.edit': 'Modifier les commits jusqu’ici…',
	'gitGraphOperations.menu.fetch': 'Récupérer',
	'gitGraphOperations.menu.look': 'Basculer vers ce commit…',
	'gitGraphOperations.menu.lookAt': 'Basculer vers {name}…',
	'gitGraphOperations.menu.merge': 'Fusionner dans {branch}…',
	'gitGraphOperations.menu.moveBack': 'Ramener {branch} ici…',
	'gitGraphOperations.menu.moveHere': 'Déplacer {branch} ici…',
	'gitGraphOperations.menu.moveOther': 'Déplacer une autre branche ici…',
	'gitGraphOperations.menu.pick': 'Copier sur {branch}…',
	'gitGraphOperations.menu.pickCurrent': 'Copier sur la branche actuelle',
	'gitGraphOperations.menu.pickMany': 'Copier {count} commits sur {branch}…',
	'gitGraphOperations.menu.positions': 'Positions précédentes de {branch}…',
	'gitGraphOperations.menu.prune': 'Oublier les branches disparues',
	'gitGraphOperations.menu.publish': 'Publier…',
	'gitGraphOperations.menu.pull': 'Tirer',
	'gitGraphOperations.menu.push': 'Envoyer',
	'gitGraphOperations.menu.pushTag': 'Envoyer vers {remote}',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Envoyer jusqu’ici} one {Envoyer # commit jusqu’ici} other {Envoyer # commits jusqu’ici}}',
	'gitGraphOperations.menu.rebase': 'Placer {branch} au-dessus de ceci…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Retirer de {branch}…} other {Retirer # commits de {branch}…}}',
	'gitGraphOperations.menu.rename': 'Renommer…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Annuler ses modifications…} other {Annuler les modifications de # commits…}}',
	'gitGraphOperations.menu.reword': 'Modifier son message…',
	'gitGraphOperations.menu.showWorkspace': 'Aller à {workspace}',
	'gitGraphOperations.menu.stash': 'Remiser les modifications…',
	'gitGraphOperations.menu.stashApply': 'Appliquer et conserver la remise',
	'gitGraphOperations.menu.stashBranch': 'Créer une branche depuis la remise…',
	'gitGraphOperations.menu.stashPop': 'Appliquer et supprimer la remise',
	'gitGraphOperations.menu.switch': 'Basculer vers {name}',
	'gitGraphOperations.menu.tagHere': 'Créer une étiquette ici…',
	'gitGraphOperations.menu.takeBack': 'Reprendre le dernier commit…',
	'gitGraphOperations.menu.update': 'Mettre à jour depuis {upstream}',
	'gitGraphOperations.menu.upstream': 'Choisir la branche suivie…',
	'gitGraphOperations.menu.web': 'Ouvrir sur {site}',
	'gitGraphOperations.merge.always': 'Toujours créer un commit de fusion',
	'gitGraphOperations.merge.alwaysHint':
		'L’historique montre alors que ces commits viennent d’une branche à part.',
	'gitGraphOperations.merge.done': 'Fusion de {name} dans {branch} effectuée.',
	'gitGraphOperations.merge.forward':
		'{branch} n’a pas de commits propres depuis ce point ; elle avance simplement jusqu’à {name} (avance rapide).',
	'gitGraphOperations.merge.message': 'Message du nouveau commit',
	'gitGraphOperations.merge.submit': 'Fusionner',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Apporte # commit dans {branch}.} other {Apporte # commits dans {branch}.}}',
	'gitGraphOperations.merge.title': 'Fusionner {name} dans {branch}',
	'gitGraphOperations.merge.wayMerge': 'Fusionner',
	'gitGraphOperations.merge.wayMergeDetail':
		'Conserve tous les commits et réunit les deux lignes dans l’historique.',
	'gitGraphOperations.merge.waySquash': 'En un seul commit',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} reçoit toutes les modifications dans un nouveau commit. Git n’enregistrera pas la fusion de {name}.',
	'gitGraphOperations.merge.wayStage': 'Fusionner, mais me laisser valider',
	'gitGraphOperations.merge.wayStageDetail':
		'Les modifications restent dans Contrôle de code source pour que vous les vérifiiez et les validiez.',
	'gitGraphOperations.message.empty': 'Saisissez un message.',
	'gitGraphOperations.message.long': 'Ce message est trop long.',
	'gitGraphOperations.message.longTogether': 'Ensemble, ces messages sont trop longs.',
	'gitGraphOperations.move.branch': 'Branche',
	'gitGraphOperations.move.done': '{branch} est maintenant sur {name}.',
	'gitGraphOperations.move.submit': 'Déplacer la branche',
	'gitGraphOperations.move.title': 'Déplacer une branche vers {name}',
	'gitGraphOperations.name.becomes': 'Le nom sera {name}.',
	'gitGraphOperations.name.beside': '{other} existe, et Git ne peut pas conserver les deux noms.',
	'gitGraphOperations.name.empty': 'Saisissez un nom.',
	'gitGraphOperations.name.exists': '{name} existe déjà.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {Commit {name} copié sur {branch}.} other {# commits copiés sur {branch}.}}',
	'gitGraphOperations.pick.origin': 'Indiquer le commit d’origine dans le message',
	'gitGraphOperations.pick.pause':
		'Si l’un d’eux provoque un conflit, la copie s’arrête là et attend votre décision.',
	'gitGraphOperations.pick.side':
		'Ce commit est une fusion. Quelles modifications faut-il copier ?',
	'gitGraphOperations.pick.submit':
		'{count, plural, one {Copier le commit} other {Copier # commits}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} reçoit un nouveau commit avec les mêmes modifications. L’original reste où il est.} other {{branch} reçoit # nouveaux commits avec les mêmes modifications, les plus anciens d’abord. Les originaux restent où ils sont.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {Copier {name} sur {branch}} other {Copier # commits sur {branch}}}',
	'gitGraphOperations.position.amend': 'Dernier commit modifié',
	'gitGraphOperations.position.commit': 'Commit effectué',
	'gitGraphOperations.position.create': 'Branche créée',
	'gitGraphOperations.position.fetch': 'Mise à jour depuis la branche distante',
	'gitGraphOperations.position.merge': 'Fusion de {name}',
	'gitGraphOperations.position.now': 'Maintenant',
	'gitGraphOperations.position.pick': 'Commit copié',
	'gitGraphOperations.position.pull': 'Tirage effectué',
	'gitGraphOperations.position.rebase': 'Rebase effectuée',
	'gitGraphOperations.position.rename': 'Branche renommée',
	'gitGraphOperations.position.reset': 'Branche déplacée',
	'gitGraphOperations.position.revert': 'Commit annulé',
	'gitGraphOperations.positions.back': 'Ramener {branch}',
	'gitGraphOperations.positions.branchName': 'Nom de la nouvelle branche',
	'gitGraphOperations.positions.empty': 'Git n’a gardé aucune trace des positions de {branch}.',
	'gitGraphOperations.positions.field': 'Positions, les plus récentes d’abord',
	'gitGraphOperations.positions.gone': 'Git a supprimé ce commit entre-temps.',
	'gitGraphOperations.positions.submit': 'Créer une branche à cet endroit',
	'gitGraphOperations.positions.summary':
		'Toutes les positions occupées par {branch}, y compris ce qu’un reset ou une rebase a retiré. Choisissez ce que vous voulez récupérer.',
	'gitGraphOperations.positions.title': 'Positions précédentes de {branch}',
	'gitGraphOperations.preview.busy': 'Recherche de conflits…',
	'gitGraphOperations.preview.clean': 'Aucun conflit.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# fichier est en conflit. Une fois l’opération lancée, vous décidez ce qui reste :} other {# fichiers sont en conflit. Une fois l’opération lancée, vous décidez ce qui reste :}}',
	'gitGraphOperations.preview.failed': 'Impossible de rechercher les conflits.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# fichier sera probablement en conflit :} other {# fichiers seront probablement en conflit :}}',
	'gitGraphOperations.preview.probablyClean': 'Des conflits sont peu probables.',
	'gitGraphOperations.preview.unsupported':
		'La version de Git sur cette machine est trop ancienne pour rechercher les conflits à l’avance.',
	'gitGraphOperations.publish.adds': '{name} existe déjà. Vos commits y sont ajoutés.',
	'gitGraphOperations.publish.name': 'Nom sur {remote}',
	'gitGraphOperations.publish.other': '{name} existe déjà et contient d’autres commits.',
	'gitGraphOperations.publish.remote': 'Dépôt distant',
	'gitGraphOperations.publish.submit': 'Publier',
	'gitGraphOperations.publish.summary':
		'Crée la branche sur le dépôt distant. {branch} la suit à partir de là.',
	'gitGraphOperations.publish.title': 'Publier {branch}',
	'gitGraphOperations.pull.brought': 'Depuis {upstream}',
	'gitGraphOperations.pull.done': 'Tirage de {upstream} dans {branch} effectué.',
	'gitGraphOperations.pull.mergeDetail':
		'Conserve chaque commit tel quel et réunit les deux lignes par un commit de fusion.',
	'gitGraphOperations.pull.rebase': 'Placer mes commits au-dessus',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} n’a en propre que des fusions, elle avance donc simplement jusqu’à {upstream}.} one {Votre commit est refait après ceux de {upstream}, l’historique reste ainsi sur une seule ligne.} other {Vos # commits sont refaits après ceux de {upstream}, l’historique reste ainsi sur une seule ligne.}}',
	'gitGraphOperations.pull.submit': 'Tirer',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# commit arrive} other {# commits arrivent}} depuis {upstream}, et {own, plural, one {# n’existe} other {# n’existent}} qu’ici.',
	'gitGraphOperations.pull.title': 'Tirer {upstream} dans {branch}',
	'gitGraphOperations.push.force': 'Forcer l’envoi',
	'gitGraphOperations.push.forced': '{upstream} est maintenant identique à {branch}.',
	'gitGraphOperations.push.nothing': 'Tout est déjà sur {upstream}.',
	'gitGraphOperations.push.pull': 'Tirer',
	'gitGraphOperations.push.pullAnyway': 'Tirer quand même',
	'gitGraphOperations.push.pullFirst': 'Tirer d’abord',
	'gitGraphOperations.push.rewrittenSummary':
		'Vous avez modifié des commits après les avoir envoyés. Un tirage ramène les anciens à côté des nouveaux ; un envoi forcé les remplace, ce que les autres utilisateurs de {upstream} remarqueront.',
	'gitGraphOperations.push.rewrittenTitle':
		'{upstream} contient encore l’ancienne version de vos commits',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Tirez d’abord pour le conserver. Un envoi forcé le supprime pour tous ceux qui utilisent {upstream}.} other {Tirez d’abord pour les conserver. Un envoi forcé les supprime pour tous ceux qui utilisent {upstream}.}}',
	'gitGraphOperations.push.switchFirst': 'Basculer vers {branch}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Basculez vers {branch} et tirez pour le conserver. Un envoi forcé le supprime pour tous ceux qui utilisent {upstream}.} other {Basculez vers {branch} et tirez pour les conserver. Un envoi forcé les supprime pour tous ceux qui utilisent {upstream}.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} contient un commit que {branch} n’a pas} other {{upstream} contient # commits que {branch} n’a pas}}',
	'gitGraphOperations.rebase.done': '{branch} est maintenant au-dessus de {name}.',
	'gitGraphOperations.rebase.forward':
		'{branch} n’a pas de commits propres, elle avance donc simplement jusqu’à {name}.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {# commit de fusion disparaît. Ce qu’il a apporté reste, sous forme de commits ordinaires.} other {# commits de fusion disparaissent. Ce qu’ils ont apporté reste, sous forme de commits ordinaires.}}',
	'gitGraphOperations.rebase.submit': 'Rebaser',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {Le commit propre à {branch} est refait après {name}, l’historique reste ainsi sur une seule ligne.} other {Les # commits propres à {branch} sont refaits après {name}, l’historique reste ainsi sur une seule ligne.}}',
	'gitGraphOperations.rebase.title': 'Placer {branch} au-dessus de {name}',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'Non consécutifs',
	'gitGraphOperations.refused.away': 'Non connecté',
	'gitGraphOperations.refused.busy': 'Git est occupé',
	'gitGraphOperations.refused.changes': 'Aucune modification non validée',
	'gitGraphOperations.refused.closed': 'Dépôt non ouvert',
	'gitGraphOperations.refused.current': 'Changez d’abord de branche',
	'gitGraphOperations.refused.detached': 'Sur aucune branche',
	'gitGraphOperations.refused.elsewhere': 'Pas dans {branch}',
	'gitGraphOperations.refused.first': 'Premier commit',
	'gitGraphOperations.refused.has': 'Déjà dans {branch}',
	'gitGraphOperations.refused.long': 'Trop de commits',
	'gitGraphOperations.refused.main': 'Branche principale',
	'gitGraphOperations.refused.merge': 'Fusion intermédiaire',
	'gitGraphOperations.refused.mergeItself': 'Commit de fusion',
	'gitGraphOperations.refused.noBranch': 'Aucune autre branche',
	'gitGraphOperations.refused.noRemote': 'Aucun dépôt distant',
	'gitGraphOperations.refused.nothing': 'Rien à nettoyer',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Terminez d’abord la fusion} rebase {Terminez d’abord la rebase} pick {Terminez d’abord le cherry-pick} other {Terminez d’abord le revert}}',
	'gitGraphOperations.refused.own': 'A ses propres commits',
	'gitGraphOperations.refused.pullFirst': 'Tirez d’abord',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Basculez d’abord vers {branch}',
	'gitGraphOperations.refused.unpushed': 'Pas encore envoyé',
	'gitGraphOperations.refused.unread': 'Historique non lu jusque-là',
	'gitGraphOperations.refused.upToDate': 'À jour',
	'gitGraphOperations.refused.worktree': 'Ouverte dans {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {Commit {name} retiré de {branch}.} other {# commits retirés de {branch}.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Retirer le commit} other {Retirer # commits}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {Ses modifications disparaissent aussi de vos fichiers.} other {Leurs modifications disparaissent aussi de vos fichiers.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {Retirer {name} de {branch}} other {Retirer # commits de {branch}}}',
	'gitGraphOperations.rename.keeps': '{upstream} conserve son nom.',
	'gitGraphOperations.rename.submit': 'Renommer',
	'gitGraphOperations.rename.title': 'Renommer {branch}',
	'gitGraphOperations.reset.back': 'Ramener {branch} à {name}',
	'gitGraphOperations.reset.backDone': '{branch} est revenue à {name}.',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} reçoit # commit qu’elle n’avait pas.} other {{branch} reçoit # commits qu’elle n’avait pas.}}',
	'gitGraphOperations.reset.files': 'Ce qu’il advient de vos fichiers',
	'gitGraphOperations.reset.hard': 'Ignorer toutes les modifications',
	'gitGraphOperations.reset.hardDetail':
		'Vos fichiers prennent l’état qu’ils ont à {name}. Les modifications non validées sont définitivement perdues.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# fichier contient des modifications non validées que rien ne permettra de récupérer :} other {# fichiers contiennent des modifications non validées que rien ne permettra de récupérer :}}',
	'gitGraphOperations.reset.keep': 'Mettre aussi les fichiers à jour',
	'gitGraphOperations.reset.keepDetail': 'Ils prennent l’état qu’ils ont à {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'Ils prennent l’état qu’ils ont à {name}. Les modifications non validées sont conservées.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {Ce commit quitte {branch} :} other {Ces # commits quittent {branch} :}}',
	'gitGraphOperations.reset.mixed': 'Conserver toutes les modifications',
	'gitGraphOperations.reset.mixedDetail':
		'Vos fichiers restent exactement tels quels. Les différences apparaissent alors comme des modifications non validées.',
	'gitGraphOperations.reset.soft': 'Tout conserver, prêt à valider',
	'gitGraphOperations.reset.softDetail':
		'Même chose, mais tout est déjà indexé, pour pouvoir refaire un commit immédiatement.',
	'gitGraphOperations.reset.submit':
		'{back, select, true {Ramener ici} other {Déplacer la branche}}',
	'gitGraphOperations.reset.submitHard':
		'{back, select, true {Ramener et tout ignorer} other {Déplacer et tout ignorer}}',
	'gitGraphOperations.reset.takeBack': 'Reprendre {name}',
	'gitGraphOperations.reset.takeBackDone': 'Commit {name} repris.',
	'gitGraphOperations.reset.takeBackSubmit': 'Reprendre',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Reprendre et tout ignorer',
	'gitGraphOperations.reset.to': 'Déplacer {branch} vers {name}',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Modifications de {name} annulées.} other {Modifications de # commits annulées.}}',
	'gitGraphOperations.revert.pause':
		'Si l’un d’eux provoque un conflit, l’opération s’arrête là et attend votre décision.',
	'gitGraphOperations.revert.side':
		'Ce commit est une fusion. Quelles modifications faut-il annuler ?',
	'gitGraphOperations.revert.submit': 'Annuler les modifications',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Ajoute un commit qui les annule. Le commit reste dans l’historique : c’est donc sans risque, même si d’autres l’ont déjà récupéré.} other {Ajoute # commits qui les annulent, les plus récents d’abord. Les commits restent dans l’historique : c’est donc sans risque, même si d’autres les ont déjà récupérés.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Annuler les modifications de {name}} other {Annuler les modifications de # commits}}',
	'gitGraphOperations.reword.done': 'Message modifié.',
	'gitGraphOperations.reword.submit': 'Modifier le message',
	'gitGraphOperations.reword.title': 'Modifier le message de {name}',
	'gitGraphOperations.save.hint': 'Le texte non enregistré reste hors de la remise.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Enregistrer d’abord {name}} other {Enregistrer d’abord # fichiers ouverts}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {Ce commit est déjà sur {remote}.} all {Ces commits sont déjà sur {remote}.} other {{count, plural, one {# de ces commits est déjà} other {# de ces commits sont déjà}} sur {remote}.}} {kind, select, one {Le} other {Les}} modifier crée une seconde version, en plus de celle que d’autres ont peut-être déjà.',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} contient} other {{names} contiennent}} aussi {kind, select, one {ce commit} all {ces commits} other {certains de ces commits}} et {branches, plural, one {conserve} other {conservent}} {kind, select, one {l’ancienne version} other {les anciennes versions}} : les deux versions apparaîtront.',
	'gitGraphOperations.shared.others':
		'{count, plural, one {# autre branche} other {# autres branches}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {Ce commit est déjà sur {remote}.} all {Ces commits sont déjà sur {remote}.} other {{count, plural, one {# de ces commits est déjà} other {# de ces commits sont déjà}} sur {remote}.}} Il faudra forcer l’envoi de {branch}, ce que les autres personnes qui l’utilisent remarqueront.',
	'gitGraphOperations.side.detail': 'Comparé avec {name}',
	'gitGraphOperations.side.label': 'Ce que {other} a apporté à {name}',
	'gitGraphOperations.stash.done': 'Remise {name} supprimée.',
	'gitGraphOperations.stash.submit': 'Remiser',
	'gitGraphOperations.stash.summary':
		'Vos fichiers reviennent au dernier commit. Les modifications sont conservées dans une remise, visible dans le graphe, jusqu’à ce que vous l’appliquiez.',
	'gitGraphOperations.stash.title': 'Remiser vos modifications',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {Inclure # nouveau fichier} other {Inclure # nouveaux fichiers}}',
	'gitGraphOperations.stashBranch.summary':
		'Elle part du commit sur lequel la remise a été créée, avec les modifications remisées dans vos fichiers. La remise est supprimée.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} a # commit de retard sur {upstream}.} other {{branch} a # commits de retard sur {upstream}.}}',
	'gitGraphOperations.switch.other':
		'Une autre branche {name} existe déjà, celle-ci doit donc porter un autre nom.',
	'gitGraphOperations.switch.update': 'Mettre à jour',
	'gitGraphOperations.tag.messageHint':
		'Avec un message, l’étiquette indique aussi qui l’a créée et quand.',
	'gitGraphOperations.tag.push': 'L’envoyer aussi vers {remote}',
	'gitGraphOperations.tag.pushed': 'Étiquette {name} envoyée vers {remote}.',
	'gitGraphOperations.tag.submit': 'Créer l’étiquette',
	'gitGraphOperations.tag.taken': '{remote} contient une autre étiquette nommée {name}.',
	'gitGraphOperations.tag.title': 'Créer une étiquette sur {name}',
	'gitGraphOperations.tagDelete.done': 'Étiquette {name} supprimée.',
	'gitGraphOperations.tagDelete.remote': 'La supprimer aussi sur {remote}',
	'gitGraphOperations.tagDelete.submit': 'Supprimer l’étiquette',
	'gitGraphOperations.tagDelete.title': 'Supprimer l’étiquette {name}',
	'gitGraphOperations.undo.asideSummary':
		'{branch} revient là où elle était, et vos modifications non validées sont rétablies telles qu’elles étaient. Ce que vous avez fait à vos fichiers depuis est perdu.',
	'gitGraphOperations.undo.asideTitle': 'Revenir à l’état d’avant ce changement',
	'gitGraphOperations.undo.moved':
		'{branch} a changé depuis, il n’est donc plus possible d’annuler ici. Ses positions précédentes sont toujours là.',
	'gitGraphOperations.undo.movedDetached':
		'Vous avez changé de position depuis, il n’est donc plus possible d’annuler ici.',
	'gitGraphOperations.undo.positions': 'Positions précédentes…',
	'gitGraphOperations.undo.submit': 'Annuler',
	'gitGraphOperations.upstream.field': 'Branche distante',
	'gitGraphOperations.upstream.none': 'Aucune',
	'gitGraphOperations.upstream.submit': 'Enregistrer',
	'gitGraphOperations.upstream.summary': 'Les commandes Tirer et Envoyer utilisent cette branche.',
	'gitGraphOperations.upstream.title': 'Choisir la branche distante que suit {branch}',
	'gitGraphOperations.web.title': 'Ouvrir sur le Web',
	'gitGraphOperations.word.checkout': 'extraction · checkout',
	'gitGraphOperations.word.detached': 'HEAD détachée',
	'gitGraphOperations.word.drop': 'drop',
	'gitGraphOperations.word.forward': 'avance rapide · fast-forward',
	'gitGraphOperations.word.interactive': 'rebase interactive',
	'gitGraphOperations.word.merge': 'merge',
	'gitGraphOperations.word.pick': 'cherry-pick',
	'gitGraphOperations.word.pop': 'pop',
	'gitGraphOperations.word.prune': 'prune',
	'gitGraphOperations.word.rebase': 'rebase',
	'gitGraphOperations.word.reflog': 'reflog',
	'gitGraphOperations.word.reset': 'réinitialisation · reset',
	'gitGraphOperations.word.revert': 'annulation · revert',
	'gitGraphOperations.word.squash': 'combinaison · squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'amont · upstream',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;
