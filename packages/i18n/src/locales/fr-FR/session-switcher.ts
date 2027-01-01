import type { SessionSwitcherMessageId } from '../en-US';

export const frFRSessionSwitcherMessages = {
	'session.switcher.action': 'Changer de session…',
	'session.switcher.cancel': 'Annuler',
	'session.switcher.close': 'Fermer',
	'session.switcher.create.failed': 'Impossible de créer la session.',
	'session.switcher.defaultLabel': 'Par défaut',
	'session.switcher.delete': 'Supprimer la session…',
	'session.switcher.delete.failed': 'Impossible de supprimer {session}.',
	'session.switcher.delete.kept': 'Les dossiers de projet sont conservés.',
	'session.switcher.delete.machines':
		'Ses terminaux sur d’autres machines continuent de s’exécuter jusqu’à ce qu’ils y soient récupérés ou que la machine redémarre :',
	'session.switcher.delete.running': 'Impossible de supprimer {session}. Arrêtez-la d’abord.',
	'session.switcher.delete.submit': 'Supprimer',
	'session.switcher.delete.title': 'Supprimer la session ?',
	'session.switcher.delete.what':
		'Ses paramètres d’agents, ses machines enregistrées et ses espaces de travail seront supprimés.',
	'session.switcher.deleteRunning': 'Arrêtez-la d’abord pour la supprimer',
	'session.switcher.label.tooLong': 'Utilisez 64 caractères au maximum.',
	'session.switcher.machine':
		'{terminals, plural, one {{machine} : # terminal} other {{machine} : # terminaux}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, one {{machine} : # terminal, machine injoignable} other {{machine} : # terminaux, machine injoignable}}',
	'session.switcher.moreActions': 'Autres actions',
	'session.switcher.new': 'Nouvelle session…',
	'session.switcher.new.addLabel': 'Ajouter un nom d’affichage',
	'session.switcher.new.copyHelp':
		'Copie ses paramètres d’agents et ses machines enregistrées, mais pas ses projets, espaces de travail ni terminaux.',
	'session.switcher.new.copyOf': 'Copie de « {session} »',
	'session.switcher.new.defaults': 'Paramètres par défaut',
	'session.switcher.new.from': 'Point de départ',
	'session.switcher.new.label': 'Nom d’affichage (facultatif)',
	'session.switcher.new.labelHelp': 'Affiché dans le sélecteur, dans n’importe quelle langue.',
	'session.switcher.new.name': 'Nom',
	'session.switcher.new.name.characters':
		'Utilisez uniquement des lettres, des chiffres, ., _ et -. Un nom d’affichage peut contenir n’importe quel texte.',
	'session.switcher.new.name.dot': 'Il ne peut ni commencer ni se terminer par un point.',
	'session.switcher.new.name.required': 'Saisissez un nom.',
	'session.switcher.new.name.reserved': '{name} est réservé sous Windows ; choisissez-en un autre.',
	'session.switcher.new.name.taken': 'Une session nommée {name} existe déjà.',
	'session.switcher.new.name.tooLong': 'Utilisez 64 caractères au maximum.',
	'session.switcher.new.nameHelp':
		'1 à 64 lettres, chiffres, ., _ et - ; non modifiable après la création.',
	'session.switcher.new.submit': 'Créer',
	'session.switcher.new.title': 'Nouvelle session',
	'session.switcher.noMatch': 'Aucune session correspondante',
	'session.switcher.rename': 'Renommer…',
	'session.switcher.creating': 'Création de la session…',
	'session.switcher.renaming': 'Renommage de la session…',
	'session.switcher.deleting': 'Suppression de la session…',
	'session.switcher.stopping': 'Arrêt de la session…',
	'session.switcher.rename.failed': 'Impossible de renommer la session.',
	'session.switcher.rename.help':
		'Laissez vide pour afficher {shown} ; les commandes utilisent toujours {name}.',
	'session.switcher.rename.submit': 'Renommer',
	'session.switcher.rename.title': 'Renommer la session',
	'session.switcher.search': 'Rechercher des sessions',
	'session.switcher.state.starting': 'Démarrage…',
	'session.switcher.state.stopped': 'Arrêtée',
	'session.switcher.state.stopping': 'Arrêt…',
	'session.switcher.stop': 'Arrêter la session…',
	'session.switcher.stop.failed': 'Impossible d’arrêter {session}.',
	'session.switcher.stop.here':
		'{terminals, plural, one {Cet ordinateur : # terminal} other {Cet ordinateur : # terminaux}}',
	'session.switcher.stop.kept':
		'La disposition et les répertoires de travail sont conservés, mais pas le contenu des écrans ni le travail en cours des agents.',
	'session.switcher.stop.none': 'Aucun de ses terminaux ne s’arrêtera.',
	'session.switcher.stop.submit': 'Arrêter',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {Elle n’a aucun terminal en cours d’exécution.} one {# terminal va s’arrêter.} other {# terminaux vont s’arrêter.}}',
	'session.switcher.stop.title': 'Arrêter la session ?',
	'session.switcher.stop.unreachable':
		'Les terminaux d’une machine injoignable continuent de s’exécuter jusqu’à ce que cette session redémarre, qu’ils soient récupérés sur cette machine ou que celle-ci redémarre.',
	'session.switcher.stopped.body':
		'Démarrez-la pour rouvrir ses espaces de travail et ses terminaux tels qu’ils étaient.',
	'session.switcher.stopped.start': 'Démarrer',
	'session.switcher.stopped.title': 'Cette session est arrêtée',
	'session.switcher.trigger.name': 'Changer de session, actuellement {session}',
	'session.switcher.unknown':
		'Impossible de savoir si l’opération a abouti. Vérifiez, puis réessayez.',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
