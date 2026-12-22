import type { FileTimelineMessageId } from '../en-US';

export const frFRFileTimelineMessages = {
	'fileTimeline.actions.compareSelected': 'Comparer la sélection',
	'fileTimeline.actions.compareWithFile': 'Comparer avec le fichier',
	'fileTimeline.actions.compareWithPrevious': 'Comparer avec le précédent',
	'fileTimeline.actions.compareWithSelected': 'Comparer avec l’élément sélectionné',
	'fileTimeline.actions.deleteEntry': 'Supprimer',
	'fileTimeline.actions.filter': 'Filtrer la chronologie',
	'fileTimeline.actions.findEntry': 'Historique local : rechercher l’entrée à restaurer…',
	'fileTimeline.actions.findEntryCommand': 'Rechercher l’entrée à restaurer',
	'fileTimeline.actions.more': 'Plus d’actions…',
	'fileTimeline.actions.pin': 'Épingler la chronologie actuelle',
	'fileTimeline.actions.pinWorkspace': 'Épingler la chronologie de l’espace de travail',
	'fileTimeline.actions.refresh': 'Actualiser',
	'fileTimeline.actions.rename': 'Renommer',
	'fileTimeline.actions.restore': 'Restaurer le contenu',
	'fileTimeline.actions.reveal':
		'{system, select, windows {Révéler dans l’Explorateur de fichiers} macos {Afficher dans le Finder} other {Ouvrir le dossier contenant}}',
	'fileTimeline.actions.selectForCompare': 'Sélectionner pour comparer',
	'fileTimeline.actions.showContents': 'Afficher le contenu',
	'fileTimeline.actions.unpin': 'Désépingler la chronologie actuelle',
	'fileTimeline.compare.entries':
		'{leftName} ({leftLabel} • {leftDate}) ↔ {rightName} ({rightLabel} • {rightDate})',
	'fileTimeline.compare.file': '{name} ({label} • {date}) ↔ {name}',
	'fileTimeline.compare.selected': '{leftName} ({left}) ↔ {rightName} ({right})',
	'fileTimeline.entry.contents': '{name} ({label} • {date})',
	'fileTimeline.entry.moved': 'Fichier déplacé',
	'fileTimeline.entry.renamed': 'Fichier renommé',
	'fileTimeline.entry.restored': 'Fichier restauré',
	'fileTimeline.entry.saved': 'Fichier enregistré',
	'fileTimeline.findEntry.entry': 'Sélectionnez l’entrée d’historique local à ouvrir',
	'fileTimeline.findEntry.file':
		'Sélectionnez le fichier dont vous voulez afficher l’historique local',
	'fileTimeline.item.renameInput':
		'Tapez le nom de l’élément de chronologie. Appuyez sur Enter pour confirmer ou sur Escape pour annuler.',
	'fileTimeline.message.allFiltered': 'Toutes les sources de chronologie ont été filtrées.',
	'fileTimeline.message.loading': 'Chargement de la chronologie de {name}…',
	'fileTimeline.message.loadingWorkspace': 'Chargement de la chronologie de l’espace de travail…',
	'fileTimeline.message.noFiltered': 'Aucune information de chronologie filtrée n’a été fournie.',
	'fileTimeline.message.noInformation': 'Aucune information de chronologie n’a été fournie.',
	'fileTimeline.message.noLocalHistory':
		'L’historique local suivra les modifications récentes à mesure que vous les enregistrez, sauf si le fichier a été exclu ou s’il est trop volumineux.',
	'fileTimeline.message.noTarget':
		'L’éditeur actif ne peut pas fournir d’informations de chronologie.',
	'fileTimeline.message.withoutSourceControl':
		'{message} Le contrôle de code source n’a pas été configuré.',
	'fileTimeline.more.load': 'Charger plus',
	'fileTimeline.more.loading': 'Chargement…',
	'fileTimeline.question.cancel': 'Annuler',
	'fileTimeline.question.delete': 'Supprimer',
	'fileTimeline.question.deleteDetail': 'Cette action est irréversible !',
	'fileTimeline.question.deleteEntries':
		'Voulez-vous supprimer {count} entrées de l’historique local ?',
	'fileTimeline.question.deleteEntry':
		'Voulez-vous supprimer l’entrée d’historique local de « {name} » du {date} ?',
	'fileTimeline.question.restore': 'Voulez-vous restaurer le contenu de « {name} » ?',
	'fileTimeline.question.restoreConfirm': 'Restaurer',
	'fileTimeline.question.restoreDetail':
		'La restauration ignorera toutes les modifications non enregistrées.',
	'fileTimeline.restore.failed': 'Impossible de restaurer « {name} » ({reason})',
	'fileTimeline.section.label': 'Section {name}',
	'fileTimeline.section.pinned': '{name} (épinglé)',
	'fileTimeline.section.title': 'Chronologie',
	'fileTimeline.section.workspace': 'Espace de travail',
	'fileTimeline.sources.localHistory': 'Historique local',
	'fileTimeline.time.ago':
		'{unit, select, now {maintenant} second {{count, plural, one {il y a # s} other {il y a # s}}} minute {{count, plural, one {il y a # min} other {il y a # min}}} hour {{count, plural, one {il y a # h} other {il y a # h}}} day {{count, plural, one {il y a # j} other {il y a # j}}} week {{count, plural, one {il y a # sem.} other {il y a # sem.}}} month {{count, plural, one {il y a # mois} other {il y a # mois}}} other {{count, plural, one {il y a # an} other {il y a # ans}}}}',
	'fileTimeline.time.full':
		'{unit, select, now {maintenant} second {{count, plural, one {# seconde} other {# secondes}}} minute {{count, plural, one {# minute} other {# minutes}}} hour {{count, plural, one {# heure} other {# heures}}} day {{count, plural, one {# jour} other {# jours}}} week {{count, plural, one {# semaine} other {# semaines}}} month {{count, plural, one {# mois} other {# mois}}} other {{count, plural, one {# an} other {# ans}}}}',
	'fileTimeline.time.fullAgo':
		'{unit, select, now {maintenant} second {{count, plural, one {il y a # seconde} other {il y a # secondes}}} minute {{count, plural, one {il y a # minute} other {il y a # minutes}}} hour {{count, plural, one {il y a # heure} other {il y a # heures}}} day {{count, plural, one {il y a # jour} other {il y a # jours}}} week {{count, plural, one {il y a # semaine} other {il y a # semaines}}} month {{count, plural, one {il y a # mois} other {il y a # mois}}} other {{count, plural, one {il y a # an} other {il y a # ans}}}}',
	'fileTimeline.time.future': 'dans {time}',
	'fileTimeline.time.short':
		'{unit, select, now {maintenant} second {{count, plural, one {# s} other {# s}}} minute {{count, plural, one {# min} other {# min}}} hour {{count, plural, one {# h} other {# h}}} day {{count, plural, one {# j} other {# j}}} week {{count, plural, one {# sem.} other {# sem.}}} month {{count, plural, one {# mois} other {# mois}}} other {{count, plural, one {# an} other {# ans}}}}',
} as const satisfies Readonly<Partial<Record<FileTimelineMessageId, string>>>;
