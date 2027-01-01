import type { SessionSwitcherMessageId } from '../en-US';

export const jaJPSessionSwitcherMessages = {
	'session.switcher.action': 'セッションの切り替え…',
	'session.switcher.cancel': 'キャンセル',
	'session.switcher.close': '閉じる',
	'session.switcher.create.failed': 'セッションを作成できませんでした。',
	'session.switcher.defaultLabel': '既定',
	'session.switcher.delete': 'セッションの削除…',
	'session.switcher.delete.failed': '{session}を削除できませんでした。',
	'session.switcher.delete.kept': 'プロジェクト フォルダーは保持されます。',
	'session.switcher.delete.machines':
		'ほかのマシン上のターミナルは、そのマシンで回収されるか、そのマシンが再起動するまで実行され続けます：',
	'session.switcher.delete.running': '{session}を削除できませんでした。先に停止してください。',
	'session.switcher.delete.submit': '削除',
	'session.switcher.delete.title': 'セッションを削除しますか？',
	'session.switcher.delete.what':
		'このセッションのエージェント設定、保存したマシン、ワークスペースが削除されます。',
	'session.switcher.deleteRunning': '削除するには先に停止してください',
	'session.switcher.label.tooLong': '64文字以内で入力してください。',
	'session.switcher.machine': '{terminals, plural, other {{machine}: #個のターミナル}}',
	'session.switcher.machineUnreachable':
		'{terminals, plural, other {{machine}: #個のターミナル、接続できません}}',
	'session.switcher.moreActions': 'その他の操作',
	'session.switcher.new': '新しいセッション…',
	'session.switcher.new.addLabel': '表示名を追加',
	'session.switcher.new.copyHelp':
		'エージェント設定と保存したマシンをコピーします。プロジェクト、ワークスペース、ターミナルはコピーしません。',
	'session.switcher.new.copyOf': '「{session}」のコピー',
	'session.switcher.new.defaults': '既定の設定',
	'session.switcher.new.from': '作成元',
	'session.switcher.new.label': '表示名（省略可能）',
	'session.switcher.new.labelHelp': 'スイッチャーに表示されます。どの言語でもかまいません。',
	'session.switcher.new.name': '名前',
	'session.switcher.new.name.characters':
		'使用できるのは英字、数字、.、_、-のみです。表示名にはどんな文字も使えます。',
	'session.switcher.new.name.dot': '先頭と末尾にはドット（.）を使用できません。',
	'session.switcher.new.name.required': '名前を入力してください。',
	'session.switcher.new.name.reserved':
		'{name}はWindowsで予約されている名前です。別の名前を選んでください。',
	'session.switcher.new.name.taken': '{name}という名前のセッションは既に存在します。',
	'session.switcher.new.name.tooLong': '64文字以内で入力してください。',
	'session.switcher.new.nameHelp': '英字、数字、.、_、-で1～64文字。作成後は変更できません。',
	'session.switcher.new.submit': '作成',
	'session.switcher.new.title': '新しいセッション',
	'session.switcher.noMatch': '一致するセッションはありません',
	'session.switcher.rename': '名前の変更…',
	'session.switcher.creating': 'セッションを作成しています…',
	'session.switcher.renaming': 'セッションの名前を変更しています…',
	'session.switcher.deleting': 'セッションを削除しています…',
	'session.switcher.stopping': 'セッションを停止しています…',
	'session.switcher.rename.failed': 'セッションの名前を変更できませんでした。',
	'session.switcher.rename.help':
		'空欄にすると{shown}と表示されます。コマンドでは引き続き{name}を使用します。',
	'session.switcher.rename.submit': '名前の変更',
	'session.switcher.rename.title': 'セッションの名前変更',
	'session.switcher.search': 'セッションの検索',
	'session.switcher.state.starting': '起動中…',
	'session.switcher.state.stopped': '停止済み',
	'session.switcher.state.stopping': '停止中…',
	'session.switcher.stop': 'セッションの停止…',
	'session.switcher.stop.failed': '{session}を停止できませんでした。',
	'session.switcher.stop.here': '{terminals, plural, other {このコンピューター: #個のターミナル}}',
	'session.switcher.stop.kept':
		'レイアウトと作業ディレクトリは保持されますが、画面の内容とエージェントの作業途中の内容は保持されません。',
	'session.switcher.stop.none': '停止するターミナルはありません。',
	'session.switcher.stop.submit': '停止',
	'session.switcher.stop.terminals':
		'{terminals, plural, =0 {実行中のターミナルはありません。} other {#個のターミナルが停止します。}}',
	'session.switcher.stop.title': 'セッションを停止しますか？',
	'session.switcher.stop.unreachable':
		'接続できないマシン上のターミナルは、このセッションが再び起動するか、そのマシンで回収されるか、そのマシンが再起動するまで実行され続けます。',
	'session.switcher.stopped.body': '起動すると、ワークスペースとターミナルが以前の状態で開きます。',
	'session.switcher.stopped.start': '起動',
	'session.switcher.stopped.title': 'このセッションは停止しています',
	'session.switcher.trigger.name': 'セッションの切り替え（現在: {session}）',
	'session.switcher.unknown':
		'完了したかどうかわかりません。確認してから、もう一度お試しください。',
} as const satisfies Readonly<Partial<Record<SessionSwitcherMessageId, string>>>;
