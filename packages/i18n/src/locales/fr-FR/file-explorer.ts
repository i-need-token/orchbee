import type { FileExplorerMessageId } from '../en-US';

export const frFRFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': 'Ajouter à la conversation',
	'fileExplorer.actions.collapse': 'Réduire les dossiers dans l’Explorateur',
	'fileExplorer.actions.compareSelected': 'Comparer la sélection',
	'fileExplorer.actions.compareWithSelected': 'Comparer avec l’élément sélectionné',
	'fileExplorer.actions.copy': 'Copier',
	'fileExplorer.actions.copyPath': 'Copier le chemin',
	'fileExplorer.actions.copyRelativePath': 'Copier le chemin relatif',
	'fileExplorer.actions.cut': 'Couper',
	'fileExplorer.actions.delete': 'Supprimer',
	'fileExplorer.actions.deletePermanently': 'Supprimer définitivement',
	'fileExplorer.actions.download': 'Télécharger…',
	'fileExplorer.actions.findInFolder': 'Rechercher dans le dossier…',
	'fileExplorer.actions.insertPaths': 'Insérer le chemin dans le terminal',
	'fileExplorer.actions.newFile': 'Nouveau fichier…',
	'fileExplorer.actions.newFolder': 'Nouveau dossier…',
	'fileExplorer.actions.openContainingFolder': 'Ouvrir le dossier contenant',
	'fileExplorer.actions.openInTerminal': 'Ouvrir dans le terminal intégré',
	'fileExplorer.actions.openTimeline': 'Ouvrir la chronologie',
	'fileExplorer.actions.openToSide': 'Ouvrir sur le côté',
	'fileExplorer.actions.openWith': 'Ouvrir avec…',
	'fileExplorer.actions.paste': 'Coller',
	'fileExplorer.actions.redo': 'Rétablir',
	'fileExplorer.actions.refresh': 'Actualiser l’Explorateur',
	'fileExplorer.actions.rename': 'Renommer…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {Révéler dans l’Explorateur de fichiers} macos {Afficher dans le Finder} other {Ouvrir le dossier contenant}}',
	'fileExplorer.actions.selectForCompare': 'Sélectionner pour comparer',
	'fileExplorer.actions.undo': 'Annuler',
	'fileExplorer.copy.failed': 'Impossible de copier « {name} » ({reason})',
	'fileExplorer.create.failed': 'Impossible de créer « {name} » ({reason})',
	'fileExplorer.create.retry': 'Réessayer',
	'fileExplorer.decorations.containsEmphasizedItems': 'Contient des éléments mis en évidence',
	'fileExplorer.decorations.symbolicLink': 'Lien symbolique',
	'fileExplorer.decorations.unknownType': 'Type de fichier inconnu',
	'fileExplorer.delete.confirm': 'Supprimer',
	'fileExplorer.delete.continue': 'Continuer',
	'fileExplorer.delete.failed': 'Impossible de supprimer « {name} » ({reason})',
	'fileExplorer.delete.moveToTrash':
		'{os, select, windows {Déplacer vers la Corbeille} other {Déplacer vers la Corbeille}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {Voulez-vous vraiment supprimer définitivement les {count} fichiers/répertoires suivants et leur contenu ?} folders {Voulez-vous vraiment supprimer définitivement les {count} répertoires suivants et leur contenu ?} files {Voulez-vous vraiment supprimer définitivement les {count} fichiers suivants ?} folder {Voulez-vous vraiment supprimer définitivement « {name} » et son contenu ?} other {Voulez-vous vraiment supprimer définitivement « {name} » ?}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {Voulez-vous vraiment supprimer les {count} fichiers/répertoires suivants et leur contenu ?} folders {Voulez-vous vraiment supprimer les {count} répertoires suivants et leur contenu ?} files {Voulez-vous vraiment supprimer les {count} fichiers suivants ?} folder {Voulez-vous vraiment supprimer « {name} » et son contenu ?} other {Voulez-vous vraiment supprimer « {name} » ?}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {Vous supprimez des fichiers configurés en lecture seule. Voulez-vous continuer ?} folder {Vous supprimez un dossier {name} configuré en lecture seule. Voulez-vous continuer ?} other {Vous supprimez un fichier {name} configuré en lecture seule. Voulez-vous continuer ?}}',
	'fileExplorer.delete.readOnlyDetail':
		'La protection en lecture seule sera ignorée si vous continuez.',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {Vous pouvez restaurer ce fichier à partir de la Corbeille.} other {Vous pouvez restaurer ces fichiers à partir de la Corbeille.}}} other {{count, plural, =1 {Vous pouvez restaurer ce fichier à partir de la Corbeille.} other {Vous pouvez restaurer ces fichiers à partir de la Corbeille.}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {Vous pouvez restaurer ce fichier à l’aide de la commande Annuler.} other {Vous pouvez restaurer ces fichiers à l’aide de la commande Annuler.}}',
	'fileExplorer.delete.retry': 'Réessayer',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {Échec de la suppression via la Corbeille. Voulez-vous plutôt supprimer définitivement ?} other {Échec de la suppression via la Corbeille. Voulez-vous plutôt supprimer définitivement ?}}',
	'fileExplorer.delete.trashFailedConfirm': 'Supprimer définitivement',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {Vous supprimez des fichiers dont les modifications ne sont pas enregistrées. Voulez-vous continuer ?} folder {{count, plural, =1 {Vous supprimez un dossier {name} dont 1 fichier contient des modifications non enregistrées. Voulez-vous continuer ?} other {Vous supprimez un dossier {name} dont # fichiers contiennent des modifications non enregistrées. Voulez-vous continuer ?}}} other {Vous supprimez {name}, qui contient des modifications non enregistrées. Voulez-vous continuer ?}}',
	'fileExplorer.delete.unsavedDetail':
		'Vos modifications seront perdues si vous ne les enregistrez pas.',
	'fileExplorer.empty.noDirectory': 'Aucun répertoire configuré.',
	'fileExplorer.download.confirm': 'Télécharger',
	'fileExplorer.download.failed': 'Impossible de télécharger « {name} » ({reason})',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {« {name} » dans « {folder} » n’a pas été téléchargé.} other {# éléments de « {folder} » n’ont pas été téléchargés, dont « {name} ».}}',
	'fileExplorer.download.title': 'Choisir l’emplacement du téléchargement',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {Le répertoire contient 1 correspondance} other {Le répertoire contient # correspondances}}',
	'fileExplorer.find.subset':
		'L’ensemble de résultats ne contient qu’une partie des correspondances. Affinez votre recherche pour réduire le nombre de résultats.',
	'fileExplorer.folder.unreadable': 'Impossible de lire le dossier {name} ({reason})',
	'fileExplorer.import.foldersConfirm':
		'{count, plural, =1 {Copier le dossier} other {Copier les dossiers}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {Voulez-vous vraiment copier « {name} » ?} other {Voulez-vous vraiment copier les dossiers ?}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {Impossible d’accéder au fichier déposé pour l’importer.} other {Impossible d’accéder à une partie ou à la totalité des fichiers déposés pour les importer.}}',
	'fileExplorer.leave.confirm': 'Quitter',
	'fileExplorer.leave.inProgress': '« {label} » est en cours.',
	'fileExplorer.leave.question': 'Voulez-vous vraiment quitter ?',
	'fileExplorer.merge.confirm': 'Fusionner',
	'fileExplorer.merge.detail':
		'La fusion combine le contenu des dossiers et remplace les fichiers portant le même nom. Cette action est irréversible !',
	'fileExplorer.merge.question':
		'{count, plural, =1 {Un dossier nommé « {name} » existe déjà dans le dossier de destination. Voulez-vous le fusionner ou le remplacer ?} other {Les # fichiers et/ou dossiers suivants existent déjà dans le dossier de destination. Voulez-vous les fusionner ou les remplacer ?}}',
	'fileExplorer.move.confirm': 'Déplacer',
	'fileExplorer.move.failed': 'Impossible de déplacer « {name} » ({reason})',
	'fileExplorer.move.question':
		'{count, plural, =1 {Voulez-vous vraiment déplacer « {name} » dans « {folder} » ?} other {Voulez-vous vraiment déplacer les # fichiers suivants dans « {folder} » ?}}',
	'fileExplorer.mutationFailure.busy': 'il est utilisé par un autre programme',
	'fileExplorer.mutationFailure.diskFull': 'le disque est plein',
	'fileExplorer.mutationFailure.exists': 'un fichier ou dossier portant ce nom existe déjà',
	'fileExplorer.mutationFailure.expired': 'ce dont l’opération a besoin n’est plus conservé',
	'fileExplorer.mutationFailure.intoItself':
		'il serait copié sur lui-même ou à l’intérieur de lui-même',
	'fileExplorer.mutationFailure.invalidName': 'le nom n’est pas valide',
	'fileExplorer.mutationFailure.outsideScope':
		'il se trouve en dehors des dossiers qu’Orchbee peut modifier ici',
	'fileExplorer.mutationFailure.readOnly': 'il est en lecture seule',
	'fileExplorer.mutationFailure.replacesItsFolder': 'il remplacerait le dossier qui le contient',
	'fileExplorer.mutationFailure.timeout': 'la machine a mis trop de temps à répondre',
	'fileExplorer.mutationFailure.tooManyFiles': 'il y a trop de fichiers',
	'fileExplorer.mutationFailure.trash': 'la Corbeille ne l’a pas accepté',
	'fileExplorer.name.empty': 'Vous devez fournir un nom de fichier ou de dossier.',
	'fileExplorer.name.exists':
		'Un fichier ou dossier <b>{name}</b> existe déjà à cet emplacement. Choisissez un autre nom.',
	'fileExplorer.name.invalid':
		'Le nom <b>{name}</b> n’est pas valide comme nom de fichier ou de dossier. Choisissez un autre nom.',
	'fileExplorer.name.slash':
		'Un nom de fichier ou de dossier ne peut pas commencer par une barre oblique.',
	'fileExplorer.name.whitespace':
		'Espace blanc détecté au début ou à la fin du nom de fichier ou de dossier.',
	'fileExplorer.nameInput.label':
		'Tapez le nom de fichier. Appuyez sur Enter pour confirmer ou sur Escape pour annuler.',
	'fileExplorer.paste.ancestor': 'Le fichier à coller est un ancêtre du dossier de destination',
	'fileExplorer.paste.confirm': 'Coller',
	'fileExplorer.paste.failed': 'Impossible de coller « {name} » ({reason})',
	'fileExplorer.paste.question':
		'{count, plural, =1 {Voulez-vous vraiment coller « {name} » ?} other {Voulez-vous vraiment coller les # éléments suivants ?}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {Copie de {count} dossiers} files {Copie de {count} fichiers} other {Copie de {count} fichiers et dossiers}}',
	'fileExplorer.progress.downloading': 'Téléchargement de {name}',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {Copie de {name}} other {Copie de # ressources}}',
	'fileExplorer.progress.label': 'Chargement des dossiers',
	'fileExplorer.progress.moving':
		'{shape, select, folders {Déplacement de {count} dossiers} files {Déplacement de {count} fichiers} other {Déplacement de {count} fichiers et dossiers}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {Copie de {name}} other {Copie de # fichiers}}',
	'fileExplorer.question.cancel': 'Annuler',
	'fileExplorer.question.doNotAskAgain': 'Ne plus me demander',
	'fileExplorer.question.irreversible': 'Cette action est irréversible !',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…1 fichier supplémentaire non affiché} other {…# fichiers supplémentaires non affichés}}',
	'fileExplorer.readFailure.disconnected': 'la machine est déconnectée',
	'fileExplorer.readFailure.failed': 'une erreur inattendue s’est produite',
	'fileExplorer.readFailure.notDirectory': 'ce n’est pas un dossier',
	'fileExplorer.readFailure.notFound': 'il n’existe pas',
	'fileExplorer.readFailure.permissionDenied': 'autorisation refusée',
	'fileExplorer.readFailure.timeout': 'le dossier a mis trop de temps à répondre',
	'fileExplorer.readFailure.unavailable': 'les fichiers de cette machine ne sont pas disponibles',
	'fileExplorer.readFailure.unsupportedLocation': 'ce type d’emplacement n’est pas pris en charge',
	'fileExplorer.redo.failed': 'Impossible de rétablir « {label} » ({reason})',
	'fileExplorer.rename.failed': 'Impossible de renommer « {name} » ({reason})',
	'fileExplorer.replace.confirm': 'Remplacer',
	'fileExplorer.replace.question':
		'{count, plural, =1 {Un fichier ou dossier nommé « {name} » existe déjà dans le dossier de destination. Voulez-vous le remplacer ?} other {Les # fichiers et/ou dossiers suivants existent déjà dans le dossier de destination. Voulez-vous les remplacer ?}}',
	'fileExplorer.root.unresolved':
		'Impossible de résoudre le dossier de l’espace de travail ({reason})',
	'fileExplorer.running.download': 'Téléchargement de {name}',
	'fileExplorer.section.folders': 'Dossiers',
	'fileExplorer.section.label': 'Section de l’Explorateur : {name}',
	'fileExplorer.tree.label': 'Explorateur de fichiers',
	'fileExplorer.undo.copy':
		'{shape, select, one {Copier {name}} folders {Copier {count} dossiers} files {Copier {count} fichiers} other {Copier {count} fichiers et dossiers}}',
	'fileExplorer.undo.create': 'Créer {name}',
	'fileExplorer.undo.delete': '{count, plural, =1 {Supprimer {name}} other {Supprimer # fichiers}}',
	'fileExplorer.undo.failed': 'Impossible d’annuler « {label} » ({reason})',
	'fileExplorer.undo.import': '{count, plural, =1 {Importer {name}} other {Importer # ressources}}',
	'fileExplorer.undo.move': '{count, plural, =1 {Déplacer {name}} other {Déplacer # fichiers}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {Déplacer {name}} folders {Déplacer {count} dossiers} files {Déplacer {count} fichiers} other {Déplacer {count} fichiers et dossiers}}',
	'fileExplorer.undo.no': 'Non',
	'fileExplorer.undo.paste': '{count, plural, =1 {Coller {name}} other {Coller # fichiers}}',
	'fileExplorer.undo.question': 'Voulez-vous annuler « {label} » ?',
	'fileExplorer.undo.rename': 'Renommer {from} en {to}',
	'fileExplorer.undo.yes': 'Oui',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;
