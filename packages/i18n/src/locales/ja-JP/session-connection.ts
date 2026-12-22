import type { SessionConnectionMessageId } from '../en-US';

export const jaJPSessionConnectionMessages = {
	'session.connection.disconnected': '切断されました',
	'session.connection.editsHeldBack':
		'切断されました: 未保存の編集内容が大きすぎるため、再接続時に保持できません',
	'session.connection.reconnect': '再接続',
	'session.connection.reconnectDescription':
		'このウィンドウを再接続します。Orchbeeのセッションが停止している場合は、再起動します。',
	'session.connection.unavailable.description':
		'このウィンドウはOrchbeeのセッションに接続できませんでした。',
	'session.connection.unavailable.desktopTooOld':
		'Orchbee Desktop {desktopVersion}は、{hasSessionVersion, select, true {実行中のセッション（{sessionVersion}）} other {実行中のセッション}}に対してバージョンが古すぎます。<command>orchbee update</command>でOrchbeeを更新してから、もう一度お試しください。',
	'session.connection.unavailable.developmentBuildMismatch':
		'この開発ビルドは実行中のセッションに参加できません。<command>orchbee server stop</command>でセッションを停止してから、もう一度お試しください。',
	'session.connection.unavailable.otherEnvironment':
		'このOrchbee Desktopは別の環境に属しているため、実行中のセッションに参加できません。',
	'session.connection.unavailable.olderSession.command':
		'Orchbeeはターミナル ウィンドウを開けませんでした。ターミナルでこのコマンドを実行し、求められたらセッションの名前を入力してください。Orchbee {sessionVersion}がセッションを停止すると、このウィンドウがセッションを再び起動します。',
	'session.connection.unavailable.olderSession.copied': 'コピーしました',
	'session.connection.unavailable.olderSession.copy': 'コマンドをコピー',
	'session.connection.unavailable.olderSession.offered':
		'このセッションはOrchbee {sessionVersion}で実行されており、Orchbee Desktop {desktopVersion}はこのセッションに参加することも、そのターミナルを実行し続けることもできません。[ターミナルの再起動] を選ぶと{system, select, windows {コンソール ウィンドウ} macos {「ターミナル」ウィンドウ} other {ターミナル ウィンドウ}}が開きます。そこでセッションの名前を入力するとOrchbee {sessionVersion}がセッションを停止し、続いてこのウィンドウがセッションを再び起動します。各ターミナルは元のフォルダーで再起動し、その中で実行中のプログラムは終了します。',
	'session.connection.unavailable.olderSession.opened':
		'開いた{system, select, windows {コンソール ウィンドウ} macos {「ターミナル」ウィンドウ} other {ターミナル ウィンドウ}}でセッションの名前を入力してください。Orchbee {sessionVersion}がセッションを停止すると、このウィンドウがセッションを再び起動します。',
	'session.connection.unavailable.olderSession.restart': 'ターミナルの再起動…',
	'session.connection.unavailable.pathRefused.accessControlList':
		'{system, select, windows {Orchbeeは{path}を使用できません: アクセス許可に、Orchbeeが確認できないエントリがあります。[プロパティ] > [セキュリティ] > [詳細設定] でそのエントリを削除するか、ORCHBEE_HOMEを自分だけが開けるフォルダーに設定してください。} other {Orchbeeは{path}を使用できません: ほかのユーザーのアクセスを許可しうるアクセス制御リストが設定されています。<command>chmod -RN {path}</command>を実行してから、Orchbeeを再起動してください。}}',
	'session.connection.unavailable.pathRefused.locksUnsupported':
		'Orchbeeは{path}にデータを保存できません: このファイル システムはファイル ロックをサポートしていません。ORCHBEE_HOMEをこのコンピューター自体のディスク上のフォルダーに設定してください。',
	'session.connection.unavailable.pathRefused.otherOwner':
		'{system, select, windows {Orchbeeは{path}を使用できません: 所有者が、あなた、SYSTEM、Administrators以外のアカウントです。[プロパティ] > [セキュリティ] > [詳細設定] で自分のアカウントを所有者にするか、ORCHBEE_HOMEを自分が所有するフォルダーに設定してください。} other {Orchbeeは{path}を使用できません: ほかのユーザーが所有しています。sudoでOrchbeeを起動した場合は自分のユーザーとして実行するか、ORCHBEE_HOMEを自分が所有するフォルダーに設定してください。}}',
	'session.connection.unavailable.pathRefused.othersCanChange':
		'{system, select, windows {Orchbeeは{path}を使用できません: アクセス許可が設定されていないため、すべてのアカウントが変更できます。ORCHBEE_HOMEをこのコンピューター自体のディスク上のフォルダーに設定してください。} other {Orchbeeは{path}を使用できません: ほかのユーザーが変更できます。<command>chmod go-w {path}</command>を実行してから、Orchbeeを再起動してください。}}',
	'session.connection.unavailable.pathRefused.othersCanRead':
		'{system, select, windows {Orchbeeは{path}を使用できません: アクセス許可で、あなた、SYSTEM、Administrators以外のアカウントにアクセスが許可されています。[プロパティ] > [セキュリティ] > [詳細設定] でそのアクセスを削除するか、ORCHBEE_HOMEを自分だけが開けるフォルダーに設定してください。} other {Orchbeeは{path}を使用できません: ほかのユーザーが読み取れます。<command>chmod -R go-rwx {path}</command>を実行してから、Orchbeeを再起動してください。}}',
	'session.connection.unavailable.pathRefused.permissionsNotKept':
		'Orchbeeは{path}にデータを保存できません: このファイル システムはファイルのアクセス許可を保持しません。ORCHBEE_HOMEをこのコンピューター自体のディスク上のフォルダーに設定してください。',
	'session.connection.unavailable.pathRefused.symbolicLink':
		'{system, select, windows {Orchbeeは{path}を使用できません: リンクまたはジャンクションです。Orchbeeは実際のフォルダーにのみデータを保存します。ORCHBEE_HOMEを実際のフォルダーに設定してください。} other {Orchbeeは{path}を使用できません: シンボリック リンクです。リンクにできるのは、データ フォルダー自体とconfig.tomlだけです。}}',
	'session.connection.unavailable.pathRefused.unsafeSocketFolder':
		'Orchbeeは{path}をソケットに使用できません: ほかのユーザーが所有しているか、ほかのユーザーに開放されています。削除してから、Orchbeeを再起動してください。',
	'session.connection.unavailable.recoveryBlocked':
		'以前の起動時の{role, select, server {Server} worker {Worker} other {Terminal Host}}がまだ実行中のため（{program}、プロセス {processId}）、Orchbeeはこのセッションを起動できません。{system, select, linux {<command>kill {processId}</command>でそのプロセスを終了する} macos {アクティビティモニタでそのプロセスを終了する} other {タスク マネージャーでそのプロセスを終了する}}か、コンピューターを再起動してください。次回の起動時に、セッションは自動的に復旧されます。',
	'session.connection.unavailable.recoveryRequired':
		'このセッションは、起動する前に復旧が必要です。調べるには、ターミナルで<command>orchbee doctor</command>を実行してください。',
	'session.connection.unavailable.serverNotStarted':
		'{cause, select, missing {Orchbeeはこのセッションを起動できませんでした: システムがプログラム ファイルを見つけられませんでした。Orchbeeを再インストールするか、セキュリティ ソフトウェアがファイルを削除していないか確認してください。} denied {Orchbeeはこのセッションを起動できませんでした: システムがプログラム ファイルへのアクセスを拒否しました。セキュリティ ソフトウェアまたはシステム ポリシーによってブロックされている可能性があります。} code {Orchbeeはこのセッションを起動できませんでした: システムがプログラムの実行を拒否しました（エラー {code}）。} other {Orchbeeはこのセッションを起動できませんでした: システムがプログラムの実行を拒否しました。}}',
	'session.connection.unavailable.sessionTooOld':
		'{hasSessionVersion, select, true {実行中のセッション（{sessionVersion}）はOrchbee Desktop {desktopVersion}に対してバージョンが古すぎ、Orchbeeはセッションを更新できませんでした。少し待ってから、もう一度お試しください。それでも失敗する場合は、} other {実行中のセッションは、バージョン チェックが導入される前のOrchbeeで起動されています。}}セッションを起動したOrchbeeで<command>server stop</command>を実行してから、もう一度お試しください。ターミナルは元のフォルダーで再び起動します。',
	'session.connection.unavailable.storeUnavailable':
		'Orchbeeをこのコンピューターにインストールできなかったため、このAppImageから起動できません。ディスクの空き容量と<command>ORCHBEE_INSTALL_DIR</command>を確認してから、もう一度お試しください。',
	'session.connection.unavailable.title': 'Orchbeeのセッションを使用できません',
	'session.connection.unavailable.tryAgain': '再試行',
	'session.connection.workbenchFailed.description':
		'ターミナルはOrchbeeのセッションで引き続き実行されています。ウィンドウを再読み込みすると、もう一度表示されます。',
	'session.connection.workbenchFailed.reload': '再読み込み',
	'session.connection.workbenchFailed.title': 'このウィンドウで問題が発生しました',
} as const satisfies Readonly<Partial<Record<SessionConnectionMessageId, string>>>;
