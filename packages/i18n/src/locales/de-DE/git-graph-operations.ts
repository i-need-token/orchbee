import type { GitGraphOperationsMessageId } from '../en-US';

export const deDEGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {Merge abbrechen} rebase {Rebase abbrechen} pick {Cherry-Pick abbrechen} other {Revert abbrechen}}',
	'gitGraphOperations.abort.summary':
		'Alles wird wieder so, wie es vor dem Start war. Bereits gelöste Konflikte gehen verloren.',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {Merge abbrechen} rebase {Rebase abbrechen} pick {Cherry-Pick abbrechen} other {Revert abbrechen}}',
	'gitGraphOperations.activity':
		'{act, select, delete {Branches werden gelöscht…} fetch {Wird abgerufen…} merge {Wird zusammengeführt…} pick {Commits werden kopiert…} pull {Pull läuft…} push {Push läuft…} rebase {Rebase läuft…} revert {Änderungen werden rückgängig gemacht…} rewrite {Commits werden umgeschrieben…} stash {Wird gestasht…} switch {Wird gewechselt…} other {Wird verarbeitet…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done} }}Beim Zurückholen Ihrer nicht committeten Änderungen gab es Konflikte. Entscheiden Sie, was bleibt; die Änderungen liegen außerdem in einem Stash, es geht also nichts verloren.',
	'gitGraphOperations.autostash.hint': 'Direkt danach werden sie zurückgeholt.',
	'gitGraphOperations.autostash.label': 'Meine nicht committeten Änderungen solange beiseitelegen',
	'gitGraphOperations.autostash.note':
		'Ihre nicht committeten Änderungen werden solange beiseitegelegt und direkt danach zurückgeholt.',
	'gitGraphOperations.banner.abort': 'Abbrechen…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, one {Bei # Datei müssen Sie entscheiden, was bleibt.} other {Bei # Dateien müssen Sie entscheiden, was bleibt.}}',
	'gitGraphOperations.banner.continue': 'Fortfahren',
	'gitGraphOperations.banner.left':
		'{count, plural, one {Die Konflikte in {files} sind noch nicht gelöst.} =2 {Die Konflikte in {files} sind noch nicht gelöst.} other {Die Konflikte in # Dateien, darunter {files}, sind noch nicht gelöst.}}',
	'gitGraphOperations.banner.open': 'Konflikte öffnen',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {Ein Merge läuft} rebase {Ein Rebase läuft} pick {Ein Cherry-Pick läuft} other {Ein Revert läuft}}',
	'gitGraphOperations.banner.ready':
		'Es gibt nichts mehr zu entscheiden. Fahren Sie fort, um den Vorgang abzuschließen.',
	'gitGraphOperations.banner.rewriting': 'Commits von {branch} werden umgeschrieben',
	'gitGraphOperations.banner.skip': 'Diesen Commit überspringen',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {Merge von {name} in {branch}} rebase {Rebase von {branch} auf {name}} pick {Kopieren von {name} auf {branch}} other {Änderungen von {name} werden rückgängig gemacht}}',
	'gitGraphOperations.blocked.along': 'Mitnehmen',
	'gitGraphOperations.blocked.alongDetail':
		'Sie werden beiseitegelegt und nach dem Wechsel zurückgeholt. Wo sich beide Seiten unterscheiden, müssen Sie eventuell entscheiden.',
	'gitGraphOperations.blocked.leave': 'In einem Stash lassen',
	'gitGraphOperations.blocked.leaveDetail': 'Sie warten im Diagramm, bis Sie sie anwenden.',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {Ein Wechsel zu {name} würde einige davon überschreiben.} one {Ein Wechsel zu {name} würde Ihre Änderungen in dieser Datei überschreiben:} other {Ein Wechsel zu {name} würde Ihre Änderungen in diesen # Dateien überschreiben:}}',
	'gitGraphOperations.blocked.title': 'Ihre nicht committeten Änderungen sind im Weg',
	'gitGraphOperations.branch.carries': 'Ihre nicht committeten Änderungen kommen mit.',
	'gitGraphOperations.branch.submit': 'Branch erstellen',
	'gitGraphOperations.branch.switch': 'Zum neuen Branch wechseln',
	'gitGraphOperations.branch.title': 'Branch aus {name} erstellen',
	'gitGraphOperations.category': 'Git-Diagramm',
	'gitGraphOperations.clean.all': 'Alle {count} Branches',
	'gitGraphOperations.clean.content': 'Die Änderungen sind in {name} enthalten',
	'gitGraphOperations.clean.done':
		'{count, plural, one {{name} wurde gelöscht.} other {# Branches wurden gelöscht.}}',
	'gitGraphOperations.clean.fetch': 'Zuerst abrufen',
	'gitGraphOperations.clean.gone':
		'Remotebranch gelöscht, {count, plural, one {# Commit ist} other {# Commits sind}} nur hier',
	'gitGraphOperations.clean.held': 'Andere Branches enthalten alles davon',
	'gitGraphOperations.clean.kept': 'Nicht in {main}, aber vollständig in {name}',
	'gitGraphOperations.clean.list': 'Zu löschende Branches',
	'gitGraphOperations.clean.lost':
		'{count, plural, one {{name} geht verloren} other {# Commits gehen verloren, der neueste ist {name}}}',
	'gitGraphOperations.clean.merged': 'Vollständig in {name} enthalten',
	'gitGraphOperations.clean.only':
		'{count, plural, one {# Commit ist} other {# Commits sind}} nur hier',
	'gitGraphOperations.clean.reading': 'Wird mit {name} verglichen…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {Branches löschen} one {# Branch löschen} other {# Branches löschen}}',
	'gitGraphOperations.clean.submitLost':
		'{count, plural, one {# Branch} other {# Branches}} und {lost, plural, one {# Commit} other {# Commits}} löschen',
	'gitGraphOperations.clean.summary': 'Zusammengeführte Branches sind bereits ausgewählt.',
	'gitGraphOperations.clean.title': 'Branches aufräumen',
	'gitGraphOperations.combine.done': '{count} Commits wurden zu einem zusammengefasst.',
	'gitGraphOperations.combine.message': 'Nachricht des neuen Commits',
	'gitGraphOperations.combine.submit': 'Zusammenfassen',
	'gitGraphOperations.combine.title': '{count} Commits zu einem zusammenfassen',
	'gitGraphOperations.commit.name': '„{subject}“',
	'gitGraphOperations.commit.several': '{count, plural, one {# Commit} other {# Commits}}',
	'gitGraphOperations.commit.stagedHint':
		'Die Änderungen warten in der Quellcodeverwaltung, bis Sie sie committen.',
	'gitGraphOperations.commit.straightAway': 'Sofort committen',
	'gitGraphOperations.delete.content':
		'Die Änderungen sind bereits in {main} enthalten, wie nach einem Squash-Merge. Es geht also nichts davon verloren.',
	'gitGraphOperations.delete.done': '{name} gelöscht.',
	'gitGraphOperations.delete.held': 'Alle Commits sind auch in anderen Branches vorhanden.',
	'gitGraphOperations.delete.lost':
		'{count, plural, one {Dieser Commit ist in keinem anderen Branch und ginge verloren:} other {Diese # Commits sind in keinem anderen Branch und gingen verloren:}}',
	'gitGraphOperations.delete.merged': 'Alle zugehörigen Commits sind in {other} enthalten.',
	'gitGraphOperations.delete.remote': '{upstream} ebenfalls löschen',
	'gitGraphOperations.delete.remoteHint':
		'Auch alle anderen, die damit arbeiten, verlieren den Zugriff darauf.',
	'gitGraphOperations.delete.submit': 'Branch löschen',
	'gitGraphOperations.delete.title': '{name} löschen',
	'gitGraphOperations.dialog.cancel': 'Abbrechen',
	'gitGraphOperations.dialog.changed':
		'Sie sind jetzt auf {branch}, daher trifft dies nicht mehr zu. Schließen Sie den Dialog und beginnen Sie von vorn.',
	'gitGraphOperations.dialog.changedDetached':
		'Sie sind jetzt auf keinem Branch, daher trifft dies nicht mehr zu. Schließen Sie den Dialog und beginnen Sie von vorn.',
	'gitGraphOperations.dialog.close': 'Schließen',
	'gitGraphOperations.dialog.command': 'Git-Befehl',
	'gitGraphOperations.dialog.commits': 'Commits',
	'gitGraphOperations.dialog.copied': 'Kopiert',
	'gitGraphOperations.dialog.copyCommand': 'Befehl kopieren',
	'gitGraphOperations.dialog.gone':
		'Worum es hier geht, ist nicht mehr vorhanden. Schließen Sie den Dialog und sehen Sie sich das Diagramm erneut an.',
	'gitGraphOperations.dialog.how': 'Vorgehensweise',
	'gitGraphOperations.dialog.label': '{label} (optional)',
	'gitGraphOperations.dialog.message': 'Nachricht',
	'gitGraphOperations.dialog.more': '{count, plural, one {und # mehr} other {und # mehr}}',
	'gitGraphOperations.dialog.name': 'Name',
	'gitGraphOperations.dialog.reading': 'Wird gelesen…',
	'gitGraphOperations.discard.both':
		'{count, plural, one {# Datei wird auf den Stand des letzten Commits zurückgesetzt} other {# Dateien werden auf den Stand des letzten Commits zurückgesetzt}}{news, plural, one {, und # neue Datei wird gelöscht:} other {, und # neue Dateien werden gelöscht:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, one {# Datei wird auf den Stand des letzten Commits zurückgesetzt:} other {# Dateien werden auf den Stand des letzten Commits zurückgesetzt:}}',
	'gitGraphOperations.discard.done': 'Ihre Änderungen wurden verworfen.',
	'gitGraphOperations.discard.new':
		'{count, plural, one {# neue Datei wird gelöscht:} other {# neue Dateien werden gelöscht:}}',
	'gitGraphOperations.discard.onlyNew':
		'Es gibt nur neue Dateien. Sie bleiben erhalten, sofern Sie sie nicht auch löschen.',
	'gitGraphOperations.discard.submit': 'Änderungen verwerfen',
	'gitGraphOperations.discard.title': 'Alle nicht committeten Änderungen verwerfen',
	'gitGraphOperations.discard.unread':
		'Jede geänderte Datei wird auf den Stand des letzten Commits zurückgesetzt.',
	'gitGraphOperations.discard.untracked':
		'{count, plural, one {Auch # neue Datei löschen} other {Auch # neue Dateien löschen}}',
	'gitGraphOperations.drop.back': '{name} auf {onto} zurücksetzen…',
	'gitGraphOperations.drop.compare': '{name} mit {onto} vergleichen',
	'gitGraphOperations.drop.forward': '{name} auf {onto} vorrücken',
	'gitGraphOperations.drop.merge': '{name} in {onto} zusammenführen…',
	'gitGraphOperations.drop.move': '{name} auf {onto} verschieben…',
	'gitGraphOperations.drop.pick':
		'{count, plural, one {{name} auf {onto} kopieren…} other {# Commits auf {onto} kopieren…}}',
	'gitGraphOperations.drop.pull': '{name} in {onto} pullen{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': '{name} nach {onto} pushen{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': '{name} auf {onto} aufsetzen…',
	'gitGraphOperations.drop.update': '{onto} aus {name} aktualisieren',
	'gitGraphOperations.edit.action': 'Was mit {name} geschieht',
	'gitGraphOperations.edit.done':
		'{count, plural, one {# Commit} other {# Commits}} von {branch} bearbeitet.',
	'gitGraphOperations.edit.drop': 'Entfernen',
	'gitGraphOperations.edit.fixup': 'Zusammenfassen, Nachricht verwerfen',
	'gitGraphOperations.edit.keep': 'Beibehalten',
	'gitGraphOperations.edit.move': '{name} verschieben (auch per Ziehen)',
	'gitGraphOperations.edit.noneBelow': 'Darunter gibt es nichts zum Zusammenfassen.',
	'gitGraphOperations.edit.noneLeft': 'Mindestens ein Commit muss bleiben.',
	'gitGraphOperations.edit.reword': 'Nachricht ändern',
	'gitGraphOperations.edit.squash': 'Mit dem darunter zusammenfassen',
	'gitGraphOperations.edit.submit': 'Übernehmen',
	'gitGraphOperations.edit.summary':
		'Der neueste Commit steht oben. Ziehen Sie Commits, um die Reihenfolge zu ändern.',
	'gitGraphOperations.edit.title':
		'{count, plural, one {Letzten Commit von {branch} bearbeiten} other {Letzte # Commits von {branch} bearbeiten}}',
	'gitGraphOperations.failure.behind': '{upstream} hat Commits, die Sie noch nicht haben.',
	'gitGraphOperations.failure.copy': 'Es konnte nichts kopiert werden.',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {Ihre nicht committeten Änderungen sind im Weg.} one {Ihre nicht committeten Änderungen in {files} sind im Weg.} =2 {Ihre nicht committeten Änderungen in {files} sind im Weg.} other {Ihre nicht committeten Änderungen in # Dateien, darunter {files}, sind im Weg.}}',
	'gitGraphOperations.failure.long':
		'Das ist zu viel auf einmal. Kürzen Sie den Text oder wählen Sie weniger Commits und versuchen Sie es dann erneut.',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch} hat diese Änderungen bereits, daher wurde nichts hinzugefügt.',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch} enthält diese Änderungen nicht mehr, es gab also nichts rückgängig zu machen.',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {Der von {branch} verfolgte Remotebranch existiert nicht mehr.} other {{branch} verfolgt noch keinen Remotebranch.}}',
	'gitGraphOperations.failure.operation':
		'Ein Merge oder Rebase läuft noch. Schließen Sie ihn zuerst ab oder brechen Sie ihn ab.',
	'gitGraphOperations.failure.own':
		'{branch} hat eigene Commits und kann daher nicht einfach vorrücken. Wechseln Sie zu diesem Branch und führen Sie dort einen Pull aus.',
	'gitGraphOperations.failure.remoteMoved':
		'Das Remote hat sich seit Ihrem letzten Abruf geändert, daher wurde nichts gepusht.',
	'gitGraphOperations.failure.stale':
		'Im Repository hat sich inzwischen etwas geändert, daher wurde nichts ausgeführt. Sehen Sie sich das Diagramm an und versuchen Sie es dann erneut.',
	'gitGraphOperations.kept.all':
		'{count, plural, one {Der Commit ist weiterhin in {name}.} other {Die Commits sind weiterhin in {name}.}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, one {Der Commit ist in keinem anderen Branch. Sie können ihn mit „Rückgängig“ zurückholen und auch später über „Frühere Positionen von {branch}“.} other {Die Commits sind in keinem anderen Branch. Sie können sie mit „Rückgängig“ zurückholen und auch später über „Frühere Positionen von {branch}“.}}',
	'gitGraphOperations.kept.others':
		'{count, plural, one {Der Commit ist weiterhin in einem anderen Branch.} other {Die Commits sind weiterhin in anderen Branches.}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, one {{name} ist in keinem anderen Branch. Sie können den Commit mit „Rückgängig“ zurückholen und auch später über „Frühere Positionen von {branch}“.} other {# davon sind in keinem anderen Branch. Sie können sie mit „Rückgängig“ zurückholen und auch später über „Frühere Positionen von {branch}“.}}',
	'gitGraphOperations.look.branch': 'Von hier aus weiterarbeiten',
	'gitGraphOperations.look.branchDetail':
		'Erstellt einen Branch bei diesem Commit und wechselt dorthin.',
	'gitGraphOperations.look.branchSubmit': 'Erstellen und wechseln',
	'gitGraphOperations.look.only': 'Nur umsehen',
	'gitGraphOperations.look.onlyDetail':
		'Ihre Dateien erhalten den Stand dieses Commits. Commits, die Sie hier erstellen, gehören zu keinem Branch und gehen leicht verloren.',
	'gitGraphOperations.look.submit': 'Wechseln',
	'gitGraphOperations.look.title': 'Zu {name} wechseln',
	'gitGraphOperations.menu.branchFrom': 'Branch aus {name} erstellen…',
	'gitGraphOperations.menu.branchHere': 'Branch hier erstellen…',
	'gitGraphOperations.menu.change': 'Diesen Commit bearbeiten',
	'gitGraphOperations.menu.clean': 'Branches aufräumen…',
	'gitGraphOperations.menu.combine': 'Mit dem Commit darunter zusammenfassen…',
	'gitGraphOperations.menu.combineMany': '{count} Commits zu einem zusammenfassen…',
	'gitGraphOperations.menu.commit': 'In Quellcodeverwaltung committen',
	'gitGraphOperations.menu.compareFiles': 'Mit Ihren Dateien vergleichen',
	'gitGraphOperations.menu.compareTwo': 'Diese beiden vergleichen',
	'gitGraphOperations.menu.compareWith': 'Mit {branch} vergleichen',
	'gitGraphOperations.menu.copy': 'Kopieren',
	'gitGraphOperations.menu.copyHash':
		'{count, plural, one {Hash kopieren} other {# Hashes kopieren}}',
	'gitGraphOperations.menu.copyLink': 'Link kopieren',
	'gitGraphOperations.menu.copyMessage': 'Commitnachricht kopieren',
	'gitGraphOperations.menu.copyName': 'Namen kopieren',
	'gitGraphOperations.menu.copyPath': 'Pfad kopieren',
	'gitGraphOperations.menu.delete': 'Löschen…',
	'gitGraphOperations.menu.deleteRemote': 'Auf {remote} löschen…',
	'gitGraphOperations.menu.deleteStash': 'Stash löschen',
	'gitGraphOperations.menu.discard': 'Alle Änderungen verwerfen…',
	'gitGraphOperations.menu.edit': 'Commits bis hierher bearbeiten…',
	'gitGraphOperations.menu.fetch': 'Abrufen',
	'gitGraphOperations.menu.look': 'Zu diesem Commit wechseln…',
	'gitGraphOperations.menu.lookAt': 'Zu {name} wechseln…',
	'gitGraphOperations.menu.merge': 'In {branch} zusammenführen…',
	'gitGraphOperations.menu.moveBack': '{branch} hierher zurücksetzen…',
	'gitGraphOperations.menu.moveHere': '{branch} hierher verschieben…',
	'gitGraphOperations.menu.moveOther': 'Anderen Branch hierher verschieben…',
	'gitGraphOperations.menu.pick': 'Auf {branch} kopieren…',
	'gitGraphOperations.menu.pickCurrent': 'Auf den aktuellen Branch kopieren',
	'gitGraphOperations.menu.pickMany': '{count} Commits auf {branch} kopieren…',
	'gitGraphOperations.menu.positions': 'Frühere Positionen von {branch}…',
	'gitGraphOperations.menu.prune': 'Alte Remotebranches entfernen',
	'gitGraphOperations.menu.publish': 'Veröffentlichen…',
	'gitGraphOperations.menu.pull': 'Pull',
	'gitGraphOperations.menu.push': 'Push',
	'gitGraphOperations.menu.pushTag': 'Nach {remote} pushen',
	'gitGraphOperations.menu.pushUpTo':
		'{count, plural, =0 {Bis hierher pushen} one {# Commit bis hierher pushen} other {# Commits bis hierher pushen}}',
	'gitGraphOperations.menu.rebase': '{branch} hierauf aufsetzen…',
	'gitGraphOperations.menu.remove':
		'{count, plural, one {Aus {branch} entfernen…} other {# Commits aus {branch} entfernen…}}',
	'gitGraphOperations.menu.rename': 'Umbenennen…',
	'gitGraphOperations.menu.revert':
		'{count, plural, one {Änderungen rückgängig machen…} other {Änderungen von # Commits rückgängig machen…}}',
	'gitGraphOperations.menu.reword': 'Commitnachricht ändern…',
	'gitGraphOperations.menu.showWorkspace': 'Zu {workspace} wechseln',
	'gitGraphOperations.menu.stash': 'Änderungen stashen…',
	'gitGraphOperations.menu.stashApply': 'Anwenden und Stash behalten',
	'gitGraphOperations.menu.stashBranch': 'Branch aus dem Stash erstellen…',
	'gitGraphOperations.menu.stashPop': 'Anwenden und Stash löschen',
	'gitGraphOperations.menu.switch': 'Zu {name} wechseln',
	'gitGraphOperations.menu.tagHere': 'Tag hier erstellen…',
	'gitGraphOperations.menu.takeBack': 'Letzten Commit zurücknehmen…',
	'gitGraphOperations.menu.update': 'Aus {upstream} aktualisieren',
	'gitGraphOperations.menu.upstream': 'Verfolgten Branch wählen…',
	'gitGraphOperations.menu.web': 'Auf {site} öffnen',
	'gitGraphOperations.merge.always': 'Immer einen Merge-Commit erstellen',
	'gitGraphOperations.merge.alwaysHint':
		'Der Verlauf zeigt dann, dass diese Commits aus einem eigenen Branch stammen.',
	'gitGraphOperations.merge.done': '{name} wurde in {branch} zusammengeführt.',
	'gitGraphOperations.merge.forward':
		'{branch} hat seitdem keine eigenen Commits und rückt daher einfach auf {name} vor (Fast-Forward).',
	'gitGraphOperations.merge.message': 'Nachricht des neuen Commits',
	'gitGraphOperations.merge.submit': 'Zusammenführen',
	'gitGraphOperations.merge.summary':
		'{count, plural, one {Bringt # Commit in {branch}.} other {Bringt # Commits in {branch}.}}',
	'gitGraphOperations.merge.title': '{name} in {branch} zusammenführen',
	'gitGraphOperations.merge.wayMerge': 'Zusammenführen',
	'gitGraphOperations.merge.wayMergeDetail':
		'Behält jeden Commit und verbindet die beiden Linien im Verlauf.',
	'gitGraphOperations.merge.waySquash': 'Als ein einziger Commit',
	'gitGraphOperations.merge.waySquashDetail':
		'{branch} erhält alle Änderungen in einem neuen Commit. Git weiß dann nicht, dass {name} zusammengeführt wurde.',
	'gitGraphOperations.merge.wayStage': 'Zusammenführen, aber selbst committen',
	'gitGraphOperations.merge.wayStageDetail':
		'Die Änderungen warten in der Quellcodeverwaltung, bis Sie sie geprüft und committet haben.',
	'gitGraphOperations.message.empty': 'Geben Sie eine Nachricht ein.',
	'gitGraphOperations.message.long': 'Diese Nachricht ist zu lang.',
	'gitGraphOperations.message.longTogether': 'Zusammen sind diese Nachrichten zu lang.',
	'gitGraphOperations.move.branch': 'Branch',
	'gitGraphOperations.move.done': '{branch} steht jetzt auf {name}.',
	'gitGraphOperations.move.submit': 'Branch verschieben',
	'gitGraphOperations.move.title': 'Branch auf {name} verschieben',
	'gitGraphOperations.name.becomes': 'Als Name wird {name} verwendet.',
	'gitGraphOperations.name.beside':
		'{other} ist bereits vorhanden, und Git kann nicht beide Namen behalten.',
	'gitGraphOperations.name.empty': 'Geben Sie einen Namen ein.',
	'gitGraphOperations.name.exists': '{name} ist bereits vorhanden.',
	'gitGraphOperations.pick.done':
		'{count, plural, one {{name} wurde auf {branch} kopiert.} other {# Commits wurden auf {branch} kopiert.}}',
	'gitGraphOperations.pick.origin': 'Ursprünglichen Commit in der Nachricht vermerken',
	'gitGraphOperations.pick.pause':
		'Tritt bei einem davon ein Konflikt auf, hält das Kopieren dort an und wartet auf Ihre Entscheidung.',
	'gitGraphOperations.pick.side':
		'Dieser Commit ist ein Merge. Welche Änderungen sollen kopiert werden?',
	'gitGraphOperations.pick.submit':
		'{count, plural, one {Commit kopieren} other {# Commits kopieren}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, one {{branch} erhält einen neuen Commit mit denselben Änderungen. Das Original bleibt, wo es ist.} other {{branch} erhält # neue Commits mit denselben Änderungen, die ältesten zuerst. Die Originale bleiben, wo sie sind.}}',
	'gitGraphOperations.pick.title':
		'{count, plural, one {{name} auf {branch} kopieren} other {# Commits auf {branch} kopieren}}',
	'gitGraphOperations.position.amend': 'Letzten Commit geändert',
	'gitGraphOperations.position.commit': 'Committet',
	'gitGraphOperations.position.create': 'Branch erstellt',
	'gitGraphOperations.position.fetch': 'Aus dem Remotebranch aktualisiert',
	'gitGraphOperations.position.merge': '{name} zusammengeführt',
	'gitGraphOperations.position.now': 'Jetzt',
	'gitGraphOperations.position.pick': 'Commit kopiert',
	'gitGraphOperations.position.pull': 'Gepullt',
	'gitGraphOperations.position.rebase': 'Rebase durchgeführt',
	'gitGraphOperations.position.rename': 'Branch umbenannt',
	'gitGraphOperations.position.reset': 'Branch verschoben',
	'gitGraphOperations.position.revert': 'Commit rückgängig gemacht',
	'gitGraphOperations.positions.back': '{branch} zurücksetzen',
	'gitGraphOperations.positions.branchName': 'Name des neuen Branches',
	'gitGraphOperations.positions.empty': 'Git hat nicht aufgezeichnet, wo {branch} war.',
	'gitGraphOperations.positions.field': 'Positionen, neueste zuerst',
	'gitGraphOperations.positions.gone': 'Git hat diesen Commit inzwischen entfernt.',
	'gitGraphOperations.positions.submit': 'Branch dort erstellen',
	'gitGraphOperations.positions.summary':
		'Alle Stellen, an denen {branch} war, auch was ein Reset oder Rebase entfernt hat. Wählen Sie, was Sie zurückholen möchten.',
	'gitGraphOperations.positions.title': 'Frühere Positionen von {branch}',
	'gitGraphOperations.preview.busy': 'Auf Konflikte wird geprüft…',
	'gitGraphOperations.preview.clean': 'Keine Konflikte.',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, one {# Datei hat Konflikte. Nach dem Start entscheiden Sie, was bleibt:} other {# Dateien haben Konflikte. Nach dem Start entscheiden Sie, was bleibt:}}',
	'gitGraphOperations.preview.failed': 'Auf Konflikte konnte nicht geprüft werden.',
	'gitGraphOperations.preview.probably':
		'{count, plural, one {# Datei wird wahrscheinlich Konflikte haben:} other {# Dateien werden wahrscheinlich Konflikte haben:}}',
	'gitGraphOperations.preview.probablyClean': 'Konflikte sind unwahrscheinlich.',
	'gitGraphOperations.preview.unsupported':
		'Git auf dieser Maschine ist zu alt, um vorab auf Konflikte zu prüfen.',
	'gitGraphOperations.publish.adds':
		'{name} ist bereits vorhanden. Ihre Commits werden dort angefügt.',
	'gitGraphOperations.publish.name': 'Name auf {remote}',
	'gitGraphOperations.publish.other': '{name} ist bereits vorhanden und hat andere Commits.',
	'gitGraphOperations.publish.remote': 'Remote',
	'gitGraphOperations.publish.submit': 'Veröffentlichen',
	'gitGraphOperations.publish.summary':
		'Erstellt den Branch auf dem Remote. {branch} verfolgt ihn von da an.',
	'gitGraphOperations.publish.title': '{branch} veröffentlichen',
	'gitGraphOperations.pull.brought': 'Von {upstream}',
	'gitGraphOperations.pull.done': '{upstream} wurde in {branch} gepullt.',
	'gitGraphOperations.pull.mergeDetail':
		'Behält jeden Commit unverändert und verbindet die beiden Linien mit einem Merge-Commit.',
	'gitGraphOperations.pull.rebase': 'Meine Commits darauf aufsetzen',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch} hat nur eigene Merges und rückt daher einfach auf {upstream} vor.} one {Ihr Commit wird nach denen von {upstream} neu erstellt, sodass der Verlauf eine Linie bleibt.} other {Ihre # Commits werden nach denen von {upstream} neu erstellt, sodass der Verlauf eine Linie bleibt.}}',
	'gitGraphOperations.pull.submit': 'Pull',
	'gitGraphOperations.pull.summary':
		'{count, plural, one {# Commit kommt} other {# Commits kommen}} von {upstream}, und {own, plural, one {# ist} other {# sind}} nur hier.',
	'gitGraphOperations.pull.title': '{upstream} in {branch} pullen',
	'gitGraphOperations.push.force': 'Push erzwingen',
	'gitGraphOperations.push.forced': '{upstream} entspricht jetzt {branch}.',
	'gitGraphOperations.push.nothing': 'Alles ist bereits auf {upstream}.',
	'gitGraphOperations.push.pull': 'Pull',
	'gitGraphOperations.push.pullAnyway': 'Trotzdem pullen',
	'gitGraphOperations.push.pullFirst': 'Zuerst pullen',
	'gitGraphOperations.push.rewrittenSummary':
		'Sie haben Commits geändert, nachdem sie gepusht wurden. Ein Pull holt die alten neben den neuen zurück. Ein erzwungener Push ersetzt sie, und das bemerken alle, die sonst noch {upstream} verwenden.',
	'gitGraphOperations.push.rewrittenTitle': '{upstream} hat noch die alte Version Ihrer Commits',
	'gitGraphOperations.push.summary':
		'{count, plural, one {Führen Sie zuerst einen Pull aus, um ihn zu behalten. Ein erzwungener Push verwirft ihn für alle, die {upstream} verwenden.} other {Führen Sie zuerst einen Pull aus, um sie zu behalten. Ein erzwungener Push verwirft sie für alle, die {upstream} verwenden.}}',
	'gitGraphOperations.push.switchFirst': 'Zu {branch} wechseln',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, one {Wechseln Sie zu {branch} und führen Sie einen Pull aus, um ihn zu behalten. Ein erzwungener Push verwirft ihn für alle, die {upstream} verwenden.} other {Wechseln Sie zu {branch} und führen Sie einen Pull aus, um sie zu behalten. Ein erzwungener Push verwirft sie für alle, die {upstream} verwenden.}}',
	'gitGraphOperations.push.title':
		'{count, plural, one {{upstream} hat einen Commit, den {branch} nicht hat} other {{upstream} hat # Commits, die {branch} nicht hat}}',
	'gitGraphOperations.rebase.done': '{branch} ist jetzt auf {name} aufgesetzt.',
	'gitGraphOperations.rebase.forward':
		'{branch} hat keine eigenen Commits und rückt daher einfach auf {name} vor.',
	'gitGraphOperations.rebase.merges':
		'{count, plural, one {# Merge-Commit verschwindet. Was er eingebracht hat, bleibt in Form normaler Commits erhalten.} other {# Merge-Commits verschwinden. Was sie eingebracht haben, bleibt in Form normaler Commits erhalten.}}',
	'gitGraphOperations.rebase.submit': 'Rebasen',
	'gitGraphOperations.rebase.summary':
		'{count, plural, one {Der Commit, den nur {branch} hat, wird nach {name} neu erstellt, sodass der Verlauf eine Linie bleibt.} other {Die # Commits, die nur {branch} hat, werden nach {name} neu erstellt, sodass der Verlauf eine Linie bleibt.}}',
	'gitGraphOperations.rebase.title': '{branch} auf {name} aufsetzen',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': 'Nicht benachbart',
	'gitGraphOperations.refused.away': 'Nicht verbunden',
	'gitGraphOperations.refused.busy': 'Git ist beschäftigt',
	'gitGraphOperations.refused.changes': 'Keine nicht committeten Änderungen',
	'gitGraphOperations.refused.closed': 'Repository nicht geöffnet',
	'gitGraphOperations.refused.current': 'Zuerst Branch wechseln',
	'gitGraphOperations.refused.detached': 'Auf keinem Branch',
	'gitGraphOperations.refused.elsewhere': 'Nicht in {branch}',
	'gitGraphOperations.refused.first': 'Der erste Commit',
	'gitGraphOperations.refused.has': 'Bereits in {branch}',
	'gitGraphOperations.refused.long': 'Zu viele Commits',
	'gitGraphOperations.refused.main': 'Der Hauptbranch',
	'gitGraphOperations.refused.merge': 'Ein Merge dazwischen',
	'gitGraphOperations.refused.mergeItself': 'Ein Merge-Commit',
	'gitGraphOperations.refused.noBranch': 'Kein anderer Branch',
	'gitGraphOperations.refused.noRemote': 'Kein Remote',
	'gitGraphOperations.refused.nothing': 'Nichts aufzuräumen',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {Zuerst Merge abschließen} rebase {Zuerst Rebase abschließen} pick {Zuerst Cherry-Pick abschließen} other {Zuerst Revert abschließen}}',
	'gitGraphOperations.refused.own': 'Hat eigene Commits',
	'gitGraphOperations.refused.pullFirst': 'Zuerst pullen',
	'gitGraphOperations.refused.sentence': '{reason}.',
	'gitGraphOperations.refused.switchFirst': 'Zuerst zu {branch} wechseln',
	'gitGraphOperations.refused.unpushed': 'Noch nicht gepusht',
	'gitGraphOperations.refused.unread': 'Noch nicht so weit gelesen',
	'gitGraphOperations.refused.upToDate': 'Auf dem neuesten Stand',
	'gitGraphOperations.refused.worktree': 'Geöffnet in {place}',
	'gitGraphOperations.remove.done':
		'{count, plural, one {{name} wurde aus {branch} entfernt.} other {# Commits wurden aus {branch} entfernt.}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, one {Commit entfernen} other {# Commits entfernen}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, one {Was er geändert hat, verschwindet auch aus Ihren Dateien.} other {Was sie geändert haben, verschwindet auch aus Ihren Dateien.}}',
	'gitGraphOperations.remove.title':
		'{count, plural, one {{name} aus {branch} entfernen} other {# Commits aus {branch} entfernen}}',
	'gitGraphOperations.rename.keeps': '{upstream} behält seinen Namen.',
	'gitGraphOperations.rename.submit': 'Umbenennen',
	'gitGraphOperations.rename.title': '{branch} umbenennen',
	'gitGraphOperations.reset.back': '{branch} auf {name} zurücksetzen',
	'gitGraphOperations.reset.backDone': '{branch} steht wieder auf {name}.',
	'gitGraphOperations.reset.comes':
		'{count, plural, one {{branch} erhält # Commit, der dort bisher fehlte.} other {{branch} erhält # Commits, die dort bisher fehlten.}}',
	'gitGraphOperations.reset.files': 'Was mit Ihren Dateien geschieht',
	'gitGraphOperations.reset.hard': 'Alle Änderungen verwerfen',
	'gitGraphOperations.reset.hardDetail':
		'Ihre Dateien erhalten den Stand von {name}. Nicht committete Änderungen sind endgültig verloren.',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, one {# Datei hat nicht committete Änderungen, die sich nicht wiederherstellen lassen:} other {# Dateien haben nicht committete Änderungen, die sich nicht wiederherstellen lassen:}}',
	'gitGraphOperations.reset.keep': 'Auch die Dateien aktualisieren',
	'gitGraphOperations.reset.keepDetail': 'Sie erhalten den Stand von {name}.',
	'gitGraphOperations.reset.keepDetailStays':
		'Sie erhalten den Stand von {name}. Nicht committete Änderungen bleiben erhalten.',
	'gitGraphOperations.reset.leaves':
		'{count, plural, one {Dieser Commit verlässt {branch}:} other {Diese # Commits verlassen {branch}:}}',
	'gitGraphOperations.reset.mixed': 'Alle Änderungen behalten',
	'gitGraphOperations.reset.mixedDetail':
		'Ihre Dateien bleiben genau so, wie sie sind. Die Unterschiede erscheinen dann als nicht committete Änderungen.',
	'gitGraphOperations.reset.soft': 'Alle Änderungen behalten, bereit zum Committen',
	'gitGraphOperations.reset.softDetail':
		'Ebenso, aber bereits bereitgestellt, sodass Sie sie sofort neu committen können.',
	'gitGraphOperations.reset.submit':
		'{back, select, true {Zurücksetzen} other {Branch verschieben}}',
	'gitGraphOperations.reset.submitHard':
		'{back, select, true {Zurücksetzen und verwerfen} other {Verschieben und verwerfen}}',
	'gitGraphOperations.reset.takeBack': '{name} zurücknehmen',
	'gitGraphOperations.reset.takeBackDone': '{name} wurde zurückgenommen.',
	'gitGraphOperations.reset.takeBackSubmit': 'Zurücknehmen',
	'gitGraphOperations.reset.takeBackSubmitHard': 'Zurücknehmen und verwerfen',
	'gitGraphOperations.reset.to': '{branch} auf {name} verschieben',
	'gitGraphOperations.revert.done':
		'{count, plural, one {Die Änderungen von {name} wurden rückgängig gemacht.} other {Die Änderungen von # Commits wurden rückgängig gemacht.}}',
	'gitGraphOperations.revert.pause':
		'Tritt bei einem davon ein Konflikt auf, hält der Vorgang dort an und wartet auf Ihre Entscheidung.',
	'gitGraphOperations.revert.side':
		'Dieser Commit ist ein Merge. Welche Änderungen sollen rückgängig gemacht werden?',
	'gitGraphOperations.revert.submit': 'Änderungen rückgängig machen',
	'gitGraphOperations.revert.summary':
		'{count, plural, one {Fügt einen Commit hinzu, der sie zurücknimmt. Der ursprüngliche Commit bleibt im Verlauf, daher ist das auch dann sicher, wenn andere ihn schon haben.} other {Fügt # Commits hinzu, die sie zurücknehmen, die neuesten zuerst. Die ursprünglichen Commits bleiben im Verlauf, daher ist das auch dann sicher, wenn andere sie schon haben.}}',
	'gitGraphOperations.revert.title':
		'{count, plural, one {Änderungen von {name} rückgängig machen} other {Änderungen von # Commits rückgängig machen}}',
	'gitGraphOperations.reword.done': 'Die Commitnachricht wurde geändert.',
	'gitGraphOperations.reword.submit': 'Nachricht ändern',
	'gitGraphOperations.reword.title': 'Nachricht von {name} ändern',
	'gitGraphOperations.save.hint': 'Nicht gespeicherter Text wird nicht mitgestasht.',
	'gitGraphOperations.save.label':
		'{count, plural, one {Zuerst {name} speichern} other {Zuerst # geöffnete Dateien speichern}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {Dieser Commit ist bereits auf {remote}. Wenn Sie ihn ändern, entsteht eine zweite Version neben der, die andere vielleicht haben.} all {Diese Commits sind bereits auf {remote}. Wenn Sie sie ändern, entsteht eine zweite Version neben der, die andere vielleicht haben.} other {{count, plural, one {# dieser Commits ist} other {# dieser Commits sind}} bereits auf {remote}. Wenn Sie sie ändern, entsteht eine zweite Version neben der, die andere vielleicht haben.}}',
	'gitGraphOperations.shared.local':
		'{branches, plural, one {{names} hat} other {{names} haben}} {kind, select, one {diesen Commit} all {diese Commits} other {einige dieser Commits}} ebenfalls und {branches, plural, one {behält} other {behalten}} die {kind, select, one {alte Version} other {alten Versionen}}, sodass beide angezeigt werden.',
	'gitGraphOperations.shared.others':
		'{count, plural, one {# anderer Branch} other {# weitere Branches}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {Dieser Commit ist bereits auf {remote}.} all {Diese Commits sind bereits auf {remote}.} other {{count, plural, one {# dieser Commits ist} other {# dieser Commits sind}} bereits auf {remote}.}} Für {branch} ist dann ein erzwungener Push nötig, und das bemerken alle, die den Branch ebenfalls verwenden.',
	'gitGraphOperations.side.detail': 'Verglichen mit {name}',
	'gitGraphOperations.side.label': 'Was {other} in {name} eingebracht hat',
	'gitGraphOperations.stash.done': 'Stash {name} gelöscht.',
	'gitGraphOperations.stash.submit': 'Stashen',
	'gitGraphOperations.stash.summary':
		'Ihre Dateien werden auf den letzten Commit zurückgesetzt. Die Änderungen warten in einem Stash, der im Diagramm erscheint, bis Sie ihn anwenden.',
	'gitGraphOperations.stash.title': 'Änderungen stashen',
	'gitGraphOperations.stash.untracked':
		'{count, plural, one {# neue Datei einschließen} other {# neue Dateien einschließen}}',
	'gitGraphOperations.stashBranch.summary':
		'Der Branch beginnt bei dem Commit, auf dem der Stash erstellt wurde, und die gestashten Änderungen liegen in Ihren Dateien. Der Stash wird gelöscht.',
	'gitGraphOperations.switch.behind':
		'{count, plural, one {{branch} liegt # Commit hinter {upstream}.} other {{branch} liegt # Commits hinter {upstream}.}}',
	'gitGraphOperations.switch.other':
		'Sie haben bereits einen anderen Branch {name}, daher braucht dieser einen eigenen Namen.',
	'gitGraphOperations.switch.update': 'Aktualisieren',
	'gitGraphOperations.tag.messageHint':
		'Mit einer Nachricht hält das Tag auch fest, wer es wann erstellt hat.',
	'gitGraphOperations.tag.push': 'Auch nach {remote} pushen',
	'gitGraphOperations.tag.pushed': '{name} wurde nach {remote} gepusht.',
	'gitGraphOperations.tag.submit': 'Tag erstellen',
	'gitGraphOperations.tag.taken': '{remote} hat ein anderes Tag namens {name}.',
	'gitGraphOperations.tag.title': 'Tag bei {name} erstellen',
	'gitGraphOperations.tagDelete.done': 'Tag {name} gelöscht.',
	'gitGraphOperations.tagDelete.remote': 'Auch auf {remote} löschen',
	'gitGraphOperations.tagDelete.submit': 'Tag löschen',
	'gitGraphOperations.tagDelete.title': 'Tag {name} löschen',
	'gitGraphOperations.undo.asideSummary':
		'{branch} kehrt zum früheren Stand zurück, und Ihre nicht committeten Änderungen kommen so wieder, wie sie waren. Was Sie seitdem an Ihren Dateien geändert haben, geht verloren.',
	'gitGraphOperations.undo.asideTitle': 'Zum Stand vor dieser Änderung zurückkehren',
	'gitGraphOperations.undo.moved':
		'{branch} hat sich seitdem weiterbewegt, daher lässt sich dies hier nicht mehr rückgängig machen. Die früheren Positionen sind noch vorhanden.',
	'gitGraphOperations.undo.movedDetached':
		'Sie haben seitdem gewechselt oder committet, daher lässt sich dies hier nicht mehr rückgängig machen.',
	'gitGraphOperations.undo.positions': 'Frühere Positionen…',
	'gitGraphOperations.undo.submit': 'Rückgängig',
	'gitGraphOperations.upstream.field': 'Remotebranch',
	'gitGraphOperations.upstream.none': 'Keiner',
	'gitGraphOperations.upstream.submit': 'Speichern',
	'gitGraphOperations.upstream.summary': 'Pull und Push verwenden diesen Branch.',
	'gitGraphOperations.upstream.title': 'Remotebranch wählen, den {branch} verfolgt',
	'gitGraphOperations.web.title': 'Im Web öffnen',
	'gitGraphOperations.word.checkout': 'Auschecken checkout',
	'gitGraphOperations.word.detached': 'detached HEAD',
	'gitGraphOperations.word.drop': 'drop',
	'gitGraphOperations.word.forward': 'fast-forward',
	'gitGraphOperations.word.interactive': 'interaktiver Rebase',
	'gitGraphOperations.word.merge': 'merge',
	'gitGraphOperations.word.pick': 'cherry-pick',
	'gitGraphOperations.word.pop': 'pop',
	'gitGraphOperations.word.prune': 'prune',
	'gitGraphOperations.word.rebase': 'rebase',
	'gitGraphOperations.word.reflog': 'reflog',
	'gitGraphOperations.word.reset': 'Zurücksetzen reset',
	'gitGraphOperations.word.revert': 'revert',
	'gitGraphOperations.word.squash': 'squash',
	'gitGraphOperations.word.stash': 'stash',
	'gitGraphOperations.word.upstream': 'upstream',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;
