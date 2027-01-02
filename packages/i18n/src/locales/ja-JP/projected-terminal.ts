import type { ProjectedTerminalMessageId } from '../en-US';

export const jaJPProjectedTerminalMessages = {
	'terminal.projected.action.category': 'ターミナル',
	'terminal.projected.action.clear': 'ターミナルをクリア',
	'terminal.projected.action.copy': 'コピー',
	'terminal.projected.action.copyLink': 'リンクまたはパスをコピー',
	'terminal.projected.action.findNext': '次の一致項目を検索',
	'terminal.projected.action.findOpen': 'ターミナル内を検索',
	'terminal.projected.action.findPrevious': '前の一致項目を検索',
	'terminal.projected.action.hintsOpen': 'クイック選択',
	'terminal.projected.action.insertPaths': 'パスを挿入',
	'terminal.projected.action.insertText': 'テキストを挿入',
	'terminal.projected.action.openLink': 'リンクまたはファイルを開く',
	'terminal.projected.action.paste': '貼り付け',
	'terminal.projected.action.promptNext': '次のシェル プロンプトまでスクロール',
	'terminal.projected.action.promptPrevious': '前のシェル プロンプトまでスクロール',
	'terminal.projected.action.reset': 'ターミナルをリセット',
	'terminal.projected.action.scrollLineDown': '1行下にスクロール',
	'terminal.projected.action.scrollLineUp': '1行上にスクロール',
	'terminal.projected.action.scrollPageDown': '1ページ下にスクロール',
	'terminal.projected.action.scrollPageUp': '1ページ上にスクロール',
	'terminal.projected.action.scrollToBottom': '一番下までスクロール',
	'terminal.projected.action.scrollToTop': '一番上までスクロール',
	'terminal.projected.action.selectAll': 'すべて選択',
	'terminal.projected.action.takeControl': 'ここに入力',
	'terminal.projected.action.quotaResumeDecline': 'クォータのリセット後に再開しない',
	'terminal.projected.action.quotaResumeRequest': 'クォータのリセット後に再開',
	'terminal.projected.unavailable.disconnected': 'ターミナルは切断されています',
	'terminal.projected.unavailable.noSelection': '先にテキストを選択してください',
	'terminal.projected.accessibility.deleted': '削除: {text}',
	'terminal.projected.accessibility.row': 'ターミナルの{row}行目: {text}',
	'terminal.projected.accessibility.screenCursor':
		'ターミナル画面、カーソルは{row}行目、{column}列目',
	'terminal.projected.accessibility.selection': '選択したテキスト: {text}',
	'terminal.projected.connectionFailure': 'ターミナルに接続できませんでした。',
	'terminal.projected.connectionRecovering': '再接続しています…',
	'terminal.projected.disconnected': '切断されました',
	'terminal.projected.exited': 'ターミナルが終了しました',
	'terminal.projected.connectionRetry': '再試行',
	'terminal.projected.machine.disconnected': 'マシンが切断されました',
	'terminal.projected.machine.disconnectedDescription':
		'そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。マシンを接続するには、「設定 › マシン」でそのマシンのページを開いて「接続」を選択するか、「orchbee machine connect」を実行してください。',
	'terminal.projected.machine.givenUpDescription':
		'Orchbeeはこのターミナルのマシンへの再接続を停止したため、そのマシンのターミナルに接続できません。そのマシンで新しいターミナルを開くと、再接続をもう一度試みます。',
	'terminal.projected.machine.heldBySession': '別のセッションを待機しています',
	'terminal.projected.machine.heldBySessionDescription':
		'セッション「{session}」はまだOrchbee {version}を実行しており、マシンとの接続を保持しています。そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。そのセッションが更新されると、マシンは自動的にここに接続されます。そのセッションに切り替えると更新されます。',
	'terminal.projected.machine.heldBySessionUnnamedDescription':
		'別のセッションがまだOrchbee {version}を実行しており、マシンとの接続を保持しています。そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。そのセッションが更新されると、マシンは自動的にここに接続されます。古いセッションに切り替えると、そのセッションが更新されます。',
	'terminal.projected.machine.hubElevated': '管理者として実行中のOrchbeeによりブロックされています',
	'terminal.projected.machine.hubElevatedDescription':
		'このコンピューターで管理者として実行されているOrchbee（SSH経由や管理者ターミナルで開いたものなど）がマシンとの接続を保持しているため、このターミナルのマシンは再接続できません。そのOrchbeeを閉じると、マシンは自動的に再接続されます。そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。',
	'terminal.projected.machine.localNeedsUpdate': 'このコンピューターの更新が必要です',
	'terminal.projected.machine.localNeedsUpdateDescription':
		'このターミナルのマシンのOrchbeeは、このコンピューターのものより新しいバージョンです。そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。このコンピューターを更新するには、「設定 › バージョン情報 › 更新」を開いてください。',
	'terminal.projected.machine.needsUpdate': 'マシンの更新が必要です',
	'terminal.projected.machine.needsUpdateDescription':
		'このターミナルのマシンのOrchbeeは、このコンピューターのものより古いバージョンです。そのマシンのプログラムは引き続き動作していますが、入力した内容は送信されません。更新するには、「設定 › マシン」でそのマシンのページを開いて「更新」を選択するか、「orchbee machine connect --install」を実行してください。',
	'terminal.projected.machine.reconnectingDescription':
		'Orchbeeはこのターミナルのマシンとの通信が途絶えたため、再接続しています。そのマシンのプログラムは引き続き動作していますが、再接続するまでに入力した内容は送信されません。',
	'terminal.projected.machine.removed': 'マシンが削除されました',
	'terminal.projected.machine.stopped': '{machine}により停止されました',
	'terminal.projected.machine.stoppedDescription':
		'{machine}がこれらのターミナルを回収したため、その中のプログラムは終了しました。{machine}で新しいターミナルを開くと、もう一度そのマシンを借用します。',
	'terminal.projected.machine.stoppedUnnamed': 'マシンにより停止されました',
	'terminal.projected.machine.stoppedUnnamedDescription':
		'これらのターミナルのマシンがターミナルを回収したため、その中のプログラムは終了しました。そのマシンで新しいターミナルを開くと、もう一度そのマシンを借用します。',
	'terminal.projected.machine.switchToSession': '{session}に切り替え',
	'terminal.projected.machine.update': '更新',
	'terminal.projected.machine.updateThisComputer': 'このコンピューターを更新',
	'terminal.projected.machine.updating': 'マシンを更新しています…',
	'terminal.projected.machine.updatingDescription':
		'Orchbeeはこのターミナルのマシンを、このコンピューターと同じバージョンに更新しています。そのマシンのプログラムは引き続き動作していますが、更新が終わるまでに入力した内容は送信されません。',
	'terminal.projected.runtime.givenUp': '再接続できません',
	'terminal.projected.runtime.givenUpDescription':
		'プログラムは引き続き動作していますが、Orchbeeから接続できません。接続は引き続き試みます。「すべてのセッションを停止して終了」でプログラムを停止できます。次回の起動時にレイアウトが再度開きます。',
	'terminal.projected.runtime.reconnectingDescription':
		'Orchbeeはターミナルとの通信が途絶えたため、再接続しています。プログラムは引き続き動作していますが、再接続するまでに入力した内容は送信されません。',
	'terminal.projected.control.busy':
		'ここに入力できませんでした。Orchbeeの各ウィンドウで同時に表示しているターミナルが多すぎます。表示数を減らしてから、もう一度お試しください。',
	'terminal.projected.control.outcomeUnknown':
		'完了したかどうかわかりません。確認してから、もう一度お試しください。',
	'terminal.projected.control.refused': '入力先をこのウィンドウに切り替えられませんでした。',
	'terminal.projected.control.take': 'ここに入力',
	'terminal.projected.control.taking': '切り替えています…',
	'terminal.projected.control.viewOnly': '表示のみ',
	'terminal.projected.control.viewOnlyCropped': '表示のみ · 一部のみ表示',
	'terminal.projected.control.viewOnlyCroppedReason':
		'このターミナルに入力を送信します。それまではカーソル周辺の部分のみ表示されます。残りを読むには上にスクロールしてください。',
	'terminal.projected.control.viewOnlyReason': 'このターミナルに入力を送信します。',
	'terminal.projected.quotaResume.accept': '再開する',
	'terminal.projected.quotaResume.decline': '再開しない',
	'terminal.projected.quotaResume.dismiss': '閉じる',
	'terminal.projected.quotaResume.due':
		'まもなく再開 · {sends, select, prompt {送信内容: {prompt}} other {下書きを送信}}',
	'terminal.projected.quotaResume.failed': '再開できませんでした',
	'terminal.projected.quotaResume.held':
		'入力が終わると再開 · {sends, select, prompt {送信内容: {prompt}} other {下書きを送信}}',
	'terminal.projected.quotaResume.inUse': '再開しませんでした: ターミナルは使用中でした',
	'terminal.projected.quotaResume.notChanged': '変更を適用できませんでした。',
	'terminal.projected.quotaResume.now': '今すぐ再開',
	'terminal.projected.quotaResume.offered': '{time}に再開しますか?',
	'terminal.projected.quotaResume.waiting':
		'{time}に再開 · {sends, select, prompt {送信内容: {prompt}} other {下書きを送信}}',
	'terminal.projected.failure.control':
		'完了したかどうかわかりません。確認してから、もう一度お試しください。',
	'terminal.projected.failure.input': '入力を送信できませんでした。',
	'terminal.projected.failure.request': 'ターミナルの操作を完了できませんでした。',
	'terminal.projected.failure.resize': 'ターミナルのサイズを変更できませんでした。',
	'terminal.projected.failure.selection': '選択範囲を更新できませんでした。',
	'terminal.projected.runtimeFailure': 'ターミナルでエラーが発生しました',
	'terminal.projected.copy.failed': '選択範囲をコピーできませんでした。',
	'terminal.projected.clipboard.writeFailed': 'テキストをクリップボードにコピーできませんでした。',
	'terminal.projected.commandCompleted.body':
		'コマンドは{duration, number}秒で完了しました（終了コード: {exitCode, number}）。',
	'terminal.projected.commandCompleted.title': 'ターミナルのコマンドが完了しました',
	'terminal.projected.find.close': '検索を閉じる',
	'terminal.projected.find.idle': '保持されているターミナル出力を検索します。',
	'terminal.projected.find.invalidRegex': '有効な正規表現を入力してください。',
	'terminal.projected.find.label': 'ターミナル内を検索',
	'terminal.projected.find.matchCase': '大文字と小文字を区別する',
	'terminal.projected.find.next': '次の一致項目',
	'terminal.projected.find.noResults': '一致する項目はありません',
	'terminal.projected.find.placeholder': '検索',
	'terminal.projected.find.previous': '前の一致項目',
	'terminal.projected.find.result': '{total, number}件中{current, number}件目',
	'terminal.projected.find.resultLimit': '最初の{total, number}件の一致項目を表示しています。',
	'terminal.projected.find.searching': '保持されているターミナル出力を検索しています…',
	'terminal.projected.find.timeout': '制限時間に達したため、検索を停止しました。',
	'terminal.projected.find.unavailable': 'ターミナル出力を検索できませんでした。',
	'terminal.projected.find.useRegex': '正規表現を使用する',
	'terminal.projected.find.wholeWord': '単語単位で検索する',
	'terminal.projected.history.evicted':
		'以前のターミナル出力は、保持されている履歴から削除されました。',
	'terminal.projected.history.range': 'ターミナルの{total}行中{start}～{end}行目を表示しています。',
	'terminal.projected.history.unavailable':
		'この接続では、保持されているターミナル履歴を使用できません。',
	'terminal.projected.hints.active':
		'{count, plural, other {#個のターミナル ヒントが有効です。}}ラベルを入力するか、Escapeキーを押してキャンセルしてください。',
	'terminal.projected.hints.failed': '選択した対象を使用できませんでした。',
	'terminal.projected.hints.loading': 'ターミナル ヒントを検索しています…',
	'terminal.projected.hints.noMatches':
		'ターミナルに表示されている対象のうち、対応しているものはありません。',
	'terminal.projected.hints.stale': '対象を選択できませんでした: 出力が変更されました。',
	'terminal.projected.hints.unavailable': '表示されている出力から対象を検索できませんでした。',
	'terminal.projected.input': 'ターミナル入力',
	'terminal.projected.mobile.alt': 'Alt',
	'terminal.projected.mobile.arrowDown': '下矢印',
	'terminal.projected.mobile.arrowLeft': '左矢印',
	'terminal.projected.mobile.arrowRight': '右矢印',
	'terminal.projected.mobile.arrowUp': '上矢印',
	'terminal.projected.mobile.control': 'Control',
	'terminal.projected.mobile.controls': 'ターミナルのモバイル用コントロール',
	'terminal.projected.mobile.escape': 'Escape',
	'terminal.projected.mobile.keyboard.hide': 'キーボードを非表示',
	'terminal.projected.mobile.keyboard.show': 'キーボードを表示',
	'terminal.projected.mobile.tab': 'Tab',
	'terminal.projected.progress.label': 'ターミナル タスクの進行状況',
	'terminal.projected.link.actions': 'リンクの操作',
	'terminal.projected.link.blocked':
		'リンクを開けませんでした: この種類のリンクはブロックされています。',
	'terminal.projected.link.copied': 'コピーしました',
	'terminal.projected.link.copy': 'リンクをコピー',
	'terminal.projected.link.copyEmail': 'メール アドレスをコピー',
	'terminal.projected.link.copyFailed': 'リンクをコピーできませんでした。',
	'terminal.projected.link.copyPath': 'パスをコピー',
	'terminal.projected.link.failed': 'リンクまたはファイルを開けませんでした。',
	'terminal.projected.link.fileMissing': 'ファイルを開けませんでした: ファイルが存在しません。',
	'terminal.projected.link.fileOutside':
		'ファイルを開けませんでした: ワークスペースの現在のディレクトリの外にあります。',
	'terminal.projected.link.folder': 'フォルダーはプレビューできません。',
	'terminal.projected.link.onlyOn': '{machine}上でのみアクセス可能',
	'terminal.projected.link.openEmail': 'メールを作成',
	'terminal.projected.link.openFile': 'ファイルを開く',
	'terminal.projected.link.openInOrchbee': 'Orchbeeで開く',
	'terminal.projected.link.openInSystemBrowser': 'システム ブラウザーで開く',
	'terminal.projected.link.openUrl': 'リンクを開く',
	'terminal.projected.link.shortcut': '{modifier} + クリック',
	'terminal.projected.link.stale': '対象を開けませんでした: 対象が変更されました。',
	'terminal.projected.paste.failed': 'クリップボードのテキストを貼り付けられませんでした。',
	'terminal.projected.paste.sendFailed':
		'貼り付けできませんでした: ファイルがこのターミナルのマシンに届きませんでした。',
	'terminal.projected.paste.sending': 'このターミナルのマシンに送信しています…',
	'terminal.projected.paste.sendNoSpace':
		'貼り付けできませんでした: このターミナルのマシンのディスク容量が不足しています。',
	'terminal.projected.paste.sendTooLarge':
		'貼り付けできませんでした: 別のマシンに貼り付けられるのは64MBまでです。',
	'terminal.projected.paste.sendUnreadable':
		'貼り付けできませんでした: 読み取れないファイルがありました。フォルダーは別のマシンに貼り付けできません。',
	'terminal.projected.pasteReview.cancel': 'キャンセル',
	'terminal.projected.pasteReview.confirm': '貼り付け',
	'terminal.projected.pasteReview.controls':
		'{count, plural, other {#個の制御文字}}がスペースに置き換えられます。',
	'terminal.projected.pasteReview.description':
		'ターミナルに送信する前に、このテキストを確認してください。',
	'terminal.projected.pasteReview.multiline':
		'貼り付ける内容に複数の行が含まれているため、複数のコマンドが実行される可能性があります。',
	'terminal.projected.pasteReview.original': '貼り付ける元のテキスト',
	'terminal.projected.pasteReview.title': 'ターミナルへの貼り付けを確認',
	'terminal.projected.pasteReview.truncated': 'プレビューは途中までです。',
	'terminal.projected.screen': 'ターミナル画面',
	'terminal.projected.selection.evicted':
		'ターミナルの選択範囲は、保持されている履歴から削除されました。',
	'terminal.projected.launch.close': '閉じる',
	'terminal.projected.launch.directoryInaccessible':
		'{place, select, local {このフォルダーにアクセスできません。} named {{machine}上のこのフォルダーにアクセスできません。} other {このターミナルのマシン上のこのフォルダーにアクセスできません。}}',
	'terminal.projected.launch.directoryMissing':
		'{place, select, local {このフォルダーは存在しません。} named {このフォルダーは{machine}上に存在しません。} other {このフォルダーはこのターミナルのマシン上に存在しません。}}',
	'terminal.projected.launch.executableFailed':
		'プログラムを起動できませんでした。ファイルが存在し、アクセスできることを確認してください。',
	'terminal.projected.launch.failed': 'ターミナルを作成できませんでした',
	'terminal.projected.launch.notADirectory':
		'{place, select, local {このパスはフォルダーではありません。} named {このパスは{machine}上のフォルダーではありません。} other {このパスはこのターミナルのマシン上のフォルダーではありません。}}',
	'terminal.projected.newTab': '新しいタブ',
	'terminal.projected.newChildTerminal': '新しい子ターミナル',
	'terminal.projected.launch.shellFailed':
		'シェルを起動できませんでした。起動プロファイルと作業ディレクトリを確認してください。',
	'terminal.projected.launch.unavailable': 'ターミナルを使用できません',
	'terminal.projected.heldRestore.title': 'フォルダーを使用できません',
	'terminal.projected.heldRestore.retry': '再試行',
	'terminal.projected.heldRestore.startInHome': 'ホーム フォルダーで開始',
	'terminal.projected.endedBeforeRestart.title':
		'{kind, select, exited {再起動前にターミナルが終了しました · コード {code}} signaled {再起動前にターミナルが終了しました · シグナル {signal}} failed {実行時エラーのため、再起動前にターミナルが停止しました} other {再起動前にターミナルが終了しました · 終了コードは不明です}}',
	'terminal.projected.endedBeforeRestart.reopen': '再度開く',
	'terminal.projected.display.failed': 'このターミナルを表示できませんでした',
	'terminal.projected.display.failedDescription':
		'ターミナルは引き続き動作しています。もう一度表示するには、再試行してください。',
	'terminal.projected.display.retry': '再試行',
} as const satisfies Readonly<Partial<Record<ProjectedTerminalMessageId, string>>>;
