import type { SessionConnectionMessageId } from '../en-US';

export const frFRSessionConnectionMessages = {
	'session.connection.disconnected': 'Déconnecté',
	'session.connection.editsHeldBack':
		'Déconnecté : les modifications non enregistrées sont trop volumineuses pour être conservées lors d’une reconnexion',
	'session.connection.reconnect': 'Reconnecter',
	'session.connection.reconnectDescription':
		'Reconnecte cette fenêtre et redémarre la session Orchbee si elle s’est arrêtée.',
	'session.connection.unavailable.description':
		'Cette fenêtre n’a pas pu se connecter à la session Orchbee.',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion} est trop ancien pour {hasSessionVersion, select, true {la session en cours d’exécution ({sessionVersion})} other {la session en cours d’exécution}}. Mettez à jour Orchbee avec <command>orchbee update</command>, puis réessayez.',
	'session.connection.unavailable.developmentBuildMismatch':
		'Ce build de développement ne peut pas rejoindre la session en cours d’exécution. Arrêtez-la avec <command>orchbee server stop</command>, puis réessayez.',
	'session.connection.unavailable.otherEnvironment':
		'Cette copie d’Orchbee Desktop appartient à un autre environnement et ne peut pas rejoindre la session en cours d’exécution.',
	'session.connection.unavailable.olderSession.command':
		'Orchbee n’a pas pu ouvrir de fenêtre de terminal. Exécutez cette commande dans un terminal et saisissez le nom de la session lorsqu’il vous est demandé ; une fois que Orchbee {sessionVersion} aura arrêté la session, cette fenêtre la redémarrera.',
	'session.connection.unavailable.olderSession.copied': 'Copiée',
	'session.connection.unavailable.olderSession.copy': 'Copier la commande',
	'session.connection.unavailable.olderSession.offered':
		'Orchbee {sessionVersion} exécute cette session, et Orchbee Desktop {desktopVersion} ne peut ni la rejoindre ni maintenir ses terminaux en cours d’exécution. Redémarrer les terminaux ouvre une {system, select, windows {fenêtre de console} macos {fenêtre Terminal} other {fenêtre de terminal}} dans laquelle Orchbee {sessionVersion} arrête la session une fois que vous avez saisi son nom, puis cette fenêtre la redémarre : chaque terminal redémarre dans son dossier, et les programmes qui y tournent se terminent.',
	'session.connection.unavailable.olderSession.opened':
		'Saisissez le nom de la session dans la {system, select, windows {fenêtre de console} macos {fenêtre Terminal} other {fenêtre de terminal}} qui s’est ouverte. Une fois que Orchbee {sessionVersion} aura arrêté la session, cette fenêtre la redémarrera.',
	'session.connection.unavailable.olderSession.restart': 'Redémarrer les terminaux…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbee ne peut pas utiliser {path} : ses autorisations contiennent une entrée qu’Orchbee ne peut pas vérifier. Supprimez cette entrée dans Propriétés > Sécurité > Avancé, ou définissez ORCHBEE_HOME sur un dossier que vous seul pouvez ouvrir.} other {Orchbee ne peut pas utiliser {path} : il possède une liste de contrôle d’accès qui peut laisser entrer d’autres utilisateurs. Exécutez <command>chmod -RN {path}</command>, puis redémarrez Orchbee.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbee ne peut pas conserver ses données dans {path} : ce système de fichiers ne prend pas en charge les verrous de fichiers. Définissez ORCHBEE_HOME sur un dossier du disque propre à cet ordinateur.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbee ne peut pas utiliser {path} : son propriétaire est un compte autre que vous, SYSTEM ou Administrators. Faites de votre compte son propriétaire dans Propriétés > Sécurité > Avancé, ou définissez ORCHBEE_HOME sur un dossier qui vous appartient.} other {Orchbee ne peut pas utiliser {path} : il appartient à un autre utilisateur. Si vous avez démarré Orchbee avec sudo, exécutez-le sous votre propre compte, ou définissez ORCHBEE_HOME sur un dossier qui vous appartient.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbee ne peut pas utiliser {path} : il n’a aucune autorisation, donc tous les comptes peuvent le modifier. Définissez ORCHBEE_HOME sur un dossier du disque propre à cet ordinateur.} other {Orchbee ne peut pas utiliser {path} : d’autres utilisateurs peuvent le modifier. Exécutez <command>chmod go-w {path}</command>, puis redémarrez Orchbee.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbee ne peut pas utiliser {path} : ses autorisations donnent accès à un compte autre que vous, SYSTEM ou Administrators. Supprimez cet accès dans Propriétés > Sécurité > Avancé, ou définissez ORCHBEE_HOME sur un dossier que vous seul pouvez ouvrir.} other {Orchbee ne peut pas utiliser {path} : d’autres utilisateurs peuvent le lire. Exécutez <command>chmod -R go-rwx {path}</command>, puis redémarrez Orchbee.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbee ne peut pas conserver ses données dans {path} : ce système de fichiers ne conserve pas les autorisations des fichiers. Définissez ORCHBEE_HOME sur un dossier du disque propre à cet ordinateur.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbee ne peut pas utiliser {path} : il s’agit d’un lien ou d’une jonction. Orchbee ne conserve ses données que dans de vrais dossiers ; définissez ORCHBEE_HOME sur l’un d’eux.} other {Orchbee ne peut pas utiliser {path} : il s’agit d’un lien symbolique. Seuls le dossier de données lui-même et config.toml peuvent être des liens.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbee ne peut pas utiliser {path} pour ses sockets : il appartient à un autre utilisateur ou est accessible à d’autres utilisateurs. Supprimez-le, puis redémarrez Orchbee.',
	'session.connection.unavailable.recoveryBlocked':
		'Orchbee ne peut pas démarrer cette session tant que le {role, select, server {Server} worker {Worker} other {Terminal Host}} d’un démarrage précédent est encore en cours d’exécution ({program}, processus {processId}). {system, select, linux {Terminez ce processus avec <command>kill {processId}</command>} macos {Terminez ce processus dans le Moniteur d’activité} other {Terminez ce processus dans le Gestionnaire des tâches}} ou redémarrez l’ordinateur ; le prochain démarrage récupérera alors la session de lui-même.',
	'session.connection.unavailable.recoveryRequired':
		'La session doit être récupérée avant de pouvoir démarrer. Pour l’examiner, exécutez <command>orchbee doctor</command> dans un terminal.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbee n’a pas pu démarrer cette session : le système n’a pas trouvé son fichier programme. Réinstallez Orchbee, ou vérifiez si un logiciel de sécurité a supprimé le fichier.} denied {Orchbee n’a pas pu démarrer cette session : le système a refusé l’accès à son fichier programme. Un logiciel de sécurité ou une stratégie système le bloque peut-être.} code {Orchbee n’a pas pu démarrer cette session : le système a refusé d’exécuter son programme (erreur {code}).} other {Orchbee n’a pas pu démarrer cette session : le système a refusé d’exécuter son programme.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {La session en cours d’exécution ({sessionVersion}) est trop ancienne pour Orchbee Desktop {desktopVersion}, et Orchbee n’a pas pu la mettre à jour. Réessayez dans un instant. Si l’échec persiste, exécutez} other {La session en cours d’exécution a été démarrée par une version d’Orchbee antérieure aux vérifications de version. Exécutez}} <command>server stop</command> avec l’Orchbee qui l’a démarrée, puis réessayez ; ses terminaux redémarreront dans leurs dossiers.',
	'session.connection.unavailable.storeUnavailable':
		'Orchbee n’a pas pu être installé sur cet ordinateur ; il ne peut donc pas démarrer depuis cette AppImage. Vérifiez l’espace disque disponible et <command>ORCHBEE_INSTALL_DIR</command>, puis réessayez.',
	'session.connection.unavailable.title': 'La session Orchbee n’est pas disponible',
	'session.connection.unavailable.tryAgain': 'Réessayer',
	'session.connection.workbenchFailed.description':
		'Vos terminaux continuent de s’exécuter dans la session Orchbee. Rechargez la fenêtre pour les afficher à nouveau.',
	'session.connection.workbenchFailed.reload': 'Recharger',
	'session.connection.workbenchFailed.title': 'Un problème est survenu dans cette fenêtre',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
