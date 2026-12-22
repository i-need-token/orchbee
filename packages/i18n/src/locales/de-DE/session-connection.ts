import type { SessionConnectionMessageId } from '../en-US';

export const deDESessionConnectionMessages = {
	'session.connection.disconnected': 'Getrennt',
	'session.connection.editsHeldBack':
		'Getrennt: Die nicht gespeicherten Änderungen sind zu groß, um sie über eine erneute Verbindung zu behalten',
	'session.connection.reconnect': 'Erneut verbinden',
	'session.connection.reconnectDescription':
		'Verbindet dieses Fenster erneut und startet die Orchbee-Sitzung neu, falls sie beendet wurde.',
	'session.connection.unavailable.description':
		'Dieses Fenster konnte keine Verbindung zur Orchbee-Sitzung herstellen.',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion} ist zu alt für {hasSessionVersion, select, true {die laufende Sitzung ({sessionVersion})} other {die laufende Sitzung}}. Aktualisieren Sie Orchbee mit <command>orchbee update</command>, und versuchen Sie es dann erneut.',
	'session.connection.unavailable.developmentBuildMismatch':
		'Dieser Entwicklungsbuild kann der laufenden Sitzung nicht beitreten. Stoppen Sie sie mit <command>orchbee server stop</command>, und versuchen Sie es dann erneut.',
	'session.connection.unavailable.otherEnvironment':
		'Diese Kopie von Orchbee Desktop gehört zu einer anderen Umgebung und kann der laufenden Sitzung nicht beitreten.',
	'session.connection.unavailable.olderSession.command':
		'Orchbee konnte kein Terminalfenster öffnen. Führen Sie diesen Befehl in einem Terminal aus, und geben Sie den Namen der Sitzung ein, wenn Sie danach gefragt werden. Sobald Orchbee {sessionVersion} die Sitzung gestoppt hat, startet dieses Fenster sie erneut.',
	'session.connection.unavailable.olderSession.copied': 'Kopiert',
	'session.connection.unavailable.olderSession.copy': 'Befehl kopieren',
	'session.connection.unavailable.olderSession.offered':
		'Diese Sitzung wird von Orchbee {sessionVersion} ausgeführt. Orchbee Desktop {desktopVersion} kann ihr nicht beitreten und ihre Terminals nicht weiterlaufen lassen. „Terminals neu starten“ öffnet ein {system, select, windows {Konsolenfenster} macos {Terminal-Fenster} other {Terminalfenster}}, in dem Orchbee {sessionVersion} die Sitzung stoppt, sobald Sie ihren Namen eingeben. Danach startet dieses Fenster sie erneut: Jedes Terminal startet in seinem Ordner neu, und die darin laufenden Programme werden beendet.',
	'session.connection.unavailable.olderSession.opened':
		'Geben Sie im geöffneten {system, select, windows {Konsolenfenster} macos {Terminal-Fenster} other {Terminalfenster}} den Namen der Sitzung ein. Sobald Orchbee {sessionVersion} die Sitzung gestoppt hat, startet dieses Fenster sie erneut.',
	'session.connection.unavailable.olderSession.restart': 'Terminals neu starten…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbee kann {path} nicht verwenden: Die Berechtigungen enthalten einen Eintrag, den Orchbee nicht prüfen kann. Entfernen Sie diesen Eintrag unter „Eigenschaften > Sicherheit > Erweitert“, oder setzen Sie ORCHBEE_HOME auf einen Ordner, den nur Sie öffnen können.} other {Orchbee kann {path} nicht verwenden: Der Pfad hat eine Zugriffssteuerungsliste, die anderen Benutzern Zugriff gewähren kann. Führen Sie <command>chmod -RN {path}</command> aus, und starten Sie Orchbee dann erneut.}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbee kann seine Daten nicht in {path} speichern: Dieses Dateisystem unterstützt keine Dateisperren. Setzen Sie ORCHBEE_HOME auf einen Ordner auf der lokalen Festplatte dieses Computers.',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbee kann {path} nicht verwenden: Der Besitzer ist ein anderes Konto als Ihres, SYSTEM oder Administrators. Machen Sie Ihr Konto unter „Eigenschaften > Sicherheit > Erweitert“ zum Besitzer, oder setzen Sie ORCHBEE_HOME auf einen Ordner, der Ihnen gehört.} other {Orchbee kann {path} nicht verwenden: Der Pfad gehört einem anderen Benutzer. Wenn Sie Orchbee mit sudo gestartet haben, führen Sie es als Sie selbst aus, oder setzen Sie ORCHBEE_HOME auf einen Ordner, der Ihnen gehört.}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbee kann {path} nicht verwenden: Der Pfad hat keine Berechtigungen, daher kann jedes Konto ihn ändern. Setzen Sie ORCHBEE_HOME auf einen Ordner auf der lokalen Festplatte dieses Computers.} other {Orchbee kann {path} nicht verwenden: Andere Benutzer können ihn ändern. Führen Sie <command>chmod go-w {path}</command> aus, und starten Sie Orchbee dann erneut.}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbee kann {path} nicht verwenden: Die Berechtigungen gewähren einem anderen Konto als Ihrem, SYSTEM oder Administrators Zugriff. Entfernen Sie diesen Zugriff unter „Eigenschaften > Sicherheit > Erweitert“, oder setzen Sie ORCHBEE_HOME auf einen Ordner, den nur Sie öffnen können.} other {Orchbee kann {path} nicht verwenden: Andere Benutzer können ihn lesen. Führen Sie <command>chmod -R go-rwx {path}</command> aus, und starten Sie Orchbee dann erneut.}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbee kann seine Daten nicht in {path} speichern: Dieses Dateisystem behält keine Dateiberechtigungen bei. Setzen Sie ORCHBEE_HOME auf einen Ordner auf der lokalen Festplatte dieses Computers.',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbee kann {path} nicht verwenden: Der Pfad ist eine Verknüpfung oder ein Verbindungspunkt. Orchbee speichert seine Daten nur in echten Ordnern. Setzen Sie ORCHBEE_HOME auf einen solchen Ordner.} other {Orchbee kann {path} nicht verwenden: Der Pfad ist ein symbolischer Link. Nur der Datenordner selbst und config.toml dürfen Links sein.}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbee kann {path} nicht für seine Sockets verwenden: Der Ordner gehört einem anderen Benutzer oder ist für andere Benutzer zugänglich. Entfernen Sie ihn, und starten Sie Orchbee dann erneut.',
	'session.connection.unavailable.recoveryBlocked':
		'Orchbee kann diese Sitzung nicht starten, solange der {role, select, server {Server} worker {Worker} other {Terminal Host}} eines früheren Starts noch läuft ({program}, Prozess {processId}). {system, select, linux {Beenden Sie diesen Prozess mit <command>kill {processId}</command>} macos {Beenden Sie diesen Prozess in der Aktivitätsanzeige} other {Beenden Sie diesen Prozess im Task-Manager}}, oder starten Sie den Computer neu. Beim nächsten Start wird die Sitzung dann automatisch wiederhergestellt.',
	'session.connection.unavailable.recoveryRequired':
		'Die Sitzung muss wiederhergestellt werden, bevor sie starten kann. Führen Sie zur Untersuchung <command>orchbee doctor</command> in einem Terminal aus.',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbee konnte diese Sitzung nicht starten: Das System hat die Programmdatei nicht gefunden. Installieren Sie Orchbee neu, oder prüfen Sie, ob eine Sicherheitssoftware die Datei entfernt hat.} denied {Orchbee konnte diese Sitzung nicht starten: Das System hat den Zugriff auf die Programmdatei verweigert. Möglicherweise blockiert eine Sicherheitssoftware oder eine Systemrichtlinie sie.} code {Orchbee konnte diese Sitzung nicht starten: Das System hat die Ausführung des Programms abgelehnt (Fehler {code}).} other {Orchbee konnte diese Sitzung nicht starten: Das System hat die Ausführung des Programms abgelehnt.}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {Die laufende Sitzung ({sessionVersion}) ist zu alt für Orchbee Desktop {desktopVersion}, und Orchbee konnte sie nicht aktualisieren. Versuchen Sie es gleich noch einmal. Wenn es weiterhin fehlschlägt, führen Sie} other {Die laufende Sitzung wurde von einer Orchbee-Version vor Einführung der Versionsprüfung gestartet. Führen Sie}} <command>server stop</command> mit der Orchbee-Version aus, die sie gestartet hat, und versuchen Sie es dann erneut. Die Terminals der Sitzung starten dann in ihren Ordnern neu.',
	'session.connection.unavailable.storeUnavailable':
		'Orchbee konnte nicht auf diesem Computer installiert werden und kann daher nicht aus diesem AppImage starten. Prüfen Sie den freien Speicherplatz und <command>ORCHBEE_INSTALL_DIR</command>, und versuchen Sie es dann erneut.',
	'session.connection.unavailable.title': 'Die Orchbee-Sitzung ist nicht verfügbar',
	'session.connection.unavailable.tryAgain': 'Erneut versuchen',
	'session.connection.workbenchFailed.description':
		'Ihre Terminals laufen in der Orchbee-Sitzung weiter. Laden Sie das Fenster neu, um sie wieder anzuzeigen.',
	'session.connection.workbenchFailed.reload': 'Neu laden',
	'session.connection.workbenchFailed.title': 'In diesem Fenster ist ein Fehler aufgetreten',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
