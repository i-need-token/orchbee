import type { FileSearchMessageId } from '../en-US';

export const frFRFileSearchMessages = {
	'fileSearch.actions.addCursors': 'Ajouter des curseurs aux résultats de recherche',
	'fileSearch.actions.copy': 'Copier',
	'fileSearch.actions.copyAll': 'Tout copier',
	'fileSearch.actions.copyPath': 'Copier le chemin',
	'fileSearch.actions.dismiss': 'Ignorer',
	'fileSearch.actions.excludeFileType': 'Exclure le type de fichier de la recherche',
	'fileSearch.actions.excludeFolder': 'Exclure le dossier de la recherche',
	'fileSearch.actions.expandRecursively': 'Développer de manière récursive',
	'fileSearch.actions.findInFiles': 'Rechercher dans les fichiers',
	'fileSearch.actions.focusNextResult': 'Focus sur le résultat de recherche suivant',
	'fileSearch.actions.focusPreviousResult': 'Focus sur le résultat de recherche précédent',
	'fileSearch.actions.goToFile': 'Accéder au fichier…',
	'fileSearch.actions.includeFileType': 'Inclure le type de fichier dans la recherche',
	'fileSearch.actions.replaceInFiles': 'Remplacer dans les fichiers',
	'fileSearch.actions.restrictToFolder': 'Restreindre la recherche au dossier',
	'fileSearch.actions.revealInExplorer': 'Révéler dans la vue Explorateur',
	'fileSearch.editor.category': 'Éditeur de recherche',
	'fileSearch.editor.contextLines': 'Lignes de contexte',
	'fileSearch.editor.copyToEditor': 'Copier les résultats de la recherche actuelle dans un éditeur',
	'fileSearch.editor.decreaseContextLines': 'Diminuer les lignes de contexte',
	'fileSearch.editor.deleteFileResults': 'Supprimer les résultats du fichier',
	'fileSearch.editor.focusExcludes': 'Focus sur les fichiers à exclure de l’éditeur de recherche',
	'fileSearch.editor.focusIncludes': 'Focus sur les fichiers à inclure de l’éditeur de recherche',
	'fileSearch.editor.focusInput': 'Focus sur l’entrée de l’éditeur de recherche',
	'fileSearch.editor.increaseContextLines': 'Augmenter les lignes de contexte',
	'fileSearch.editor.match': '{match} trouvé à {line} dans le fichier {file}',
	'fileSearch.editor.new': 'Nouvel éditeur de recherche',
	'fileSearch.editor.noResults': 'Aucun résultat',
	'fileSearch.editor.open': 'Ouvrir l’éditeur de recherche',
	'fileSearch.editor.openInEditor': 'Ouvrir dans l’éditeur',
	'fileSearch.editor.openNew': 'Ouvrir un nouvel éditeur de recherche',
	'fileSearch.editor.openResults': 'Ouvrir les résultats dans l’éditeur',
	'fileSearch.editor.openToSide': 'Ouvrir un nouvel éditeur de recherche sur le côté',
	'fileSearch.editor.run': 'Lancer la recherche',
	'fileSearch.editor.searchAgain': 'Rechercher à nouveau',
	'fileSearch.editor.selectAllMatches': 'Sélectionner toutes les correspondances',
	'fileSearch.editor.summary':
		'{results, plural, one {# résultat} other {# résultats}} - {files, plural, one {# fichier} other {# fichiers}}',
	'fileSearch.editor.title': 'Recherche : {name}',
	'fileSearch.editor.toggleCaseSensitive': 'Activer/désactiver Respecter la casse',
	'fileSearch.editor.toggleContextLines': 'Afficher/masquer les lignes de contexte',
	'fileSearch.editor.toggleRegex': 'Activer/désactiver Utiliser une expression régulière',
	'fileSearch.editor.toggleWholeWord': 'Activer/désactiver Mot entier',
	'fileSearch.editor.untitled': 'Recherche',
	'fileSearch.quickOpen.fileResults': 'résultats de fichiers',
	'fileSearch.quickOpen.fileResultsTruncated':
		'résultats de fichiers (certains fichiers n’ont pas été recherchés)',
	'fileSearch.quickOpen.goToFile': 'Accéder au fichier',
	'fileSearch.quickOpen.goToLine': 'Accéder à la ligne/colonne',
	'fileSearch.quickOpen.goToLineWithoutEditor':
		'Ouvrez d’abord un éditeur de texte pour accéder à une ligne.',
	'fileSearch.quickOpen.goToOffset': 'Accéder au décalage',
	'fileSearch.quickOpen.helpPlaceholder':
		'Tapez ? pour obtenir de l’aide sur les actions que vous pouvez effectuer à partir d’ici.',
	'fileSearch.quickOpen.helpRow': '{prefix}, {description}',
	'fileSearch.quickOpen.invalidLink': 'Lien non valide',
	'fileSearch.quickOpen.invalidLinkDescription':
		'Entrez un lien valide pour l’ouvrir à partir d’Ouverture rapide.',
	'fileSearch.quickOpen.linkNotOpened':
		'Impossible d’ouvrir le lien. Il n’est peut-être pas pris en charge, ou son ouverture a été annulée.',
	'fileSearch.quickOpen.noResults': 'Aucun résultat correspondant',
	'fileSearch.quickOpen.noResultsTruncated':
		'Aucun résultat correspondant (certains fichiers n’ont pas été recherchés)',
	'fileSearch.quickOpen.openLink': 'Ouvrir le lien',
	'fileSearch.quickOpen.placeholder':
		'Rechercher des fichiers par nom (ajoutez : pour accéder à une ligne)',
	'fileSearch.quickOpen.recentlyOpened': 'ouverts récemment',
	'fileSearch.quickOpen.removeFromHistory': 'Supprimer des éléments récemment ouverts',
	'fileSearch.quickOpen.searchActions': 'Rechercher des actions',
	'fileSearch.quickOpen.searchFailed': 'Impossible d’effectuer la recherche dans les fichiers',
	'fileSearch.quickOpen.searchText': 'Rechercher du texte',
	'fileSearch.quickSearch.enterTerm': 'Entrez un terme à rechercher dans vos fichiers.',
	'fileSearch.quickSearch.match': 'Correspondance à l’emplacement {line}:{column} - {text}',
	'fileSearch.quickSearch.more': 'Plus',
	'fileSearch.quickSearch.moreFiles': 'Voir plus de fichiers',
	'fileSearch.quickSearch.openFile': 'Ouvrir le fichier',
	'fileSearch.quickSearch.openInSearchView': 'Ouvrir dans la vue Recherche',
	'fileSearch.quickSearch.placeholder':
		'Rechercher du texte dans les fichiers de votre espace de travail.',
	'fileSearch.undo.allFiles': 'Annuler dans {count} fichiers',
	'fileSearch.undo.changed':
		'Impossible d’annuler « {label} » dans tous les fichiers, car des modifications ont été apportées à {names}',
	'fileSearch.undo.failed': 'Impossible d’annuler « {label} ».',
	'fileSearch.undo.label': 'Modification de l’espace de travail',
	'fileSearch.undo.question': 'Voulez-vous annuler « {label} » dans tous les fichiers ?',
	'fileSearch.undo.shortcut': 'Annuler',
	'fileSearch.undo.thisFile': 'Annuler dans ce fichier',
	'fileSearch.unsavedEntry': '{name}, modifications non enregistrées',
	'fileSearch.view.asList': 'Afficher sous forme de liste',
	'fileSearch.view.asTree': 'Afficher sous forme d’arborescence',
	'fileSearch.view.cancel': 'Annuler la recherche',
	'fileSearch.view.cancelled':
		'La recherche a été annulée avant que des résultats aient pu être trouvés - <again>Rechercher à nouveau</again>',
	'fileSearch.view.clear': 'Effacer les résultats de la recherche',
	'fileSearch.view.clearedInput': 'Entrée effacée',
	'fileSearch.view.collapseAll': 'Réduire tout',
	'fileSearch.view.emptySearch': 'Recherche vide',
	'fileSearch.view.excludes': 'fichiers à exclure',
	'fileSearch.view.excludesPlaceholder': 'ex. *.ts, src/**/exclude',
	'fileSearch.view.expandAll': 'Développer tout',
	'fileSearch.view.fileMatches':
		'{count, plural, one {# correspondance trouvée} other {# correspondances trouvées}}',
	'fileSearch.view.fileRow':
		'{count} correspondances dans le fichier {name} du dossier {folder}, résultat de recherche',
	'fileSearch.view.folderNotFound': 'Chemin de recherche introuvable : {path}',
	'fileSearch.view.folderRow':
		'{count} correspondances dans le dossier racine {name}, résultat de recherche',
	'fileSearch.view.historyHint': '{placeholder} (⇅ pour l’historique)',
	'fileSearch.view.includes': 'fichiers à inclure',
	'fileSearch.view.includesPlaceholder': 'ex. *.ts, src/**/include',
	'fileSearch.view.limitHit':
		'L’ensemble de résultats ne contient qu’une partie des correspondances. Affinez votre recherche pour réduire le nombre de résultats.',
	'fileSearch.view.matchCase': 'Respecter la casse',
	'fileSearch.view.matchRow': '« {text} » à la colonne {column}, {match} trouvé',
	'fileSearch.view.matchWholeWord': 'Mot entier',
	'fileSearch.view.moreLines': '+ {count} lignes de plus',
	'fileSearch.view.noOpenEditorResults':
		'Aucun résultat trouvé dans les éditeurs ouverts. Examinez vos exclusions configurées et vérifiez vos fichiers gitignore',
	'fileSearch.view.noOpenEditorResultsExcludes':
		'Aucun résultat trouvé dans les éditeurs ouverts en excluant « {excludes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.noOpenEditorResultsIncludes':
		'Aucun résultat trouvé dans les éditeurs ouverts correspondant à « {includes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.noOpenEditorResultsIncludesExcludes':
		'Aucun résultat trouvé dans les éditeurs ouverts correspondant à « {includes} » en excluant « {excludes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.noResults':
		'Aucun résultat trouvé. Examinez vos exclusions configurées et vérifiez vos fichiers gitignore',
	'fileSearch.view.noResultsExcludes':
		'Aucun résultat trouvé en excluant « {excludes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.noResultsIncludes':
		'Aucun résultat trouvé dans « {includes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.noResultsIncludesExcludes':
		'Aucun résultat trouvé dans « {includes} » en excluant « {excludes} » - <again>Rechercher à nouveau dans tous les fichiers</again>',
	'fileSearch.view.omittedLongLines':
		'{count, plural, one {# ligne correspondante était trop longue pour être affichée et a été omise.} other {# lignes correspondantes étaient trop longues pour être affichées et ont été omises.}}',
	'fileSearch.view.onlyChangedFiles':
		'Rechercher uniquement dans les fichiers modifiés (contrôle de code source)',
	'fileSearch.view.onlyOpenEditors': 'Rechercher uniquement dans les éditeurs ouverts',
	'fileSearch.view.otherFiles': 'Autres fichiers',
	'fileSearch.view.otherFilesRow':
		'{count} correspondances en dehors des dossiers recherchés, résultat de recherche',
	'fileSearch.view.preserveCase': 'Conserver la casse',
	'fileSearch.view.progress': 'Recherche en cours',
	'fileSearch.view.questionCancel': 'Annuler',
	'fileSearch.view.refresh': 'Actualiser',
	'fileSearch.view.regexParseError': 'Erreur d’analyse de l’expression régulière',
	'fileSearch.view.regexParseErrorDetail': 'Erreur d’analyse de l’expression régulière : {detail}',
	'fileSearch.view.replace': 'Remplacer',
	'fileSearch.view.replaceAll': 'Remplacer tout',
	'fileSearch.view.replaceAllDisabled': 'Remplacer tout (lancer la recherche pour activer)',
	'fileSearch.view.replaceAllQuestion':
		'Remplacer {occurrences, plural, one {# occurrence} other {# occurrences}} dans {files, plural, one {# fichier} other {# fichiers}} ?',
	'fileSearch.view.replaceAllQuestionWith':
		'Remplacer {occurrences, plural, one {# occurrence} other {# occurrences}} dans {files, plural, one {# fichier} other {# fichiers}} par « {replacement} » ?',
	'fileSearch.view.replaceChanged':
		'Certains fichiers ont été modifiés après la recherche et n’ont pas été remplacés : {names}',
	'fileSearch.view.replaceFailed': 'Impossible de remplacer dans {names}.',
	'fileSearch.view.replacePreviewTitle': '{name} ↔ {name} (aperçu du remplacement)',
	'fileSearch.view.replaceRow':
		'« {text} » à la colonne {column}, remplacer {match} par {replacement}',
	'fileSearch.view.replaced':
		'{occurrences, plural, one {# occurrence remplacée} other {# occurrences remplacées}} dans {files, plural, one {# fichier} other {# fichiers}}.',
	'fileSearch.view.replacedWith':
		'{occurrences, plural, one {# occurrence remplacée} other {# occurrences remplacées}} dans {files, plural, one {# fichier} other {# fichiers}} par « {replacement} ».',
	'fileSearch.view.resultCount':
		'{results, plural, one {# résultat} other {# résultats}} dans {files, plural, one {# fichier} other {# fichiers}}',
	'fileSearch.view.resultCountExcludesDisabled':
		'{count} - les paramètres d’exclusion et les fichiers ignorés sont désactivés (<enable>activer</enable>)',
	'fileSearch.view.resultCountOnlyOpenEditors':
		'{count} - recherche uniquement dans les fichiers ouverts (<disable>désactiver</disable>)',
	'fileSearch.view.searchFailed': 'Impossible d’effectuer la recherche dans les fichiers.',
	'fileSearch.view.searchInWorkspace': 'Rechercher dans tout l’espace de travail',
	'fileSearch.view.searchInput': 'Rechercher',
	'fileSearch.view.searchReturned':
		'La recherche a retourné {results} résultats dans {files} fichiers',
	'fileSearch.view.searchUnavailable':
		'La recherche n’est pas disponible : l’outil de recherche fourni avec Orchbee est manquant ou endommagé sur cette machine.',
	'fileSearch.view.symlinkLoops':
		'Les liens symboliques de « {folder} » n’ont pas été suivis, car ils forment trop de boucles ; les résultats peuvent donc être incomplets. Excluez les dossiers qui contiennent ces boucles pour éviter cela.',
	'fileSearch.view.title': 'Rechercher',
	'fileSearch.view.toggleDetails': 'Afficher/masquer les détails de la recherche',
	'fileSearch.view.toggleReplace': 'Afficher/masquer Remplacer',
	'fileSearch.view.treeLabel': '{count} - Recherche : {pattern}',
	'fileSearch.view.useExcludeSettings':
		'Utiliser les paramètres d’exclusion et les fichiers ignorés',
	'fileSearch.view.useRegex': 'Utiliser une expression régulière',
} as const satisfies Readonly<Partial<Record<FileSearchMessageId, string>>>;
