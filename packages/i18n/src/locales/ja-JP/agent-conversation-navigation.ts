import type { AgentConversationNavigationMessageId } from '../en-US';

export const jaJPAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action}（{reason}）',
	'agentConversationNavigation.announce.error': 'エラー: {text}',
	'agentConversationNavigation.announce.turnEnded': 'ターンが終了しました',
	'agentConversationNavigation.backToPlace': '元の位置に戻る',
	'agentConversationNavigation.conversation.continue': 'この会話を続ける',
	'agentConversationNavigation.conversation.continueFailed': 'この会話は再開されませんでした',
	'agentConversationNavigation.conversation.copyFailed': 'この会話をコピーできませんでした',
	'agentConversationNavigation.conversation.earlier': '以前の会話を開く',
	'agentConversationNavigation.conversation.gone': '削除された可能性があります',
	'agentConversationNavigation.conversation.new': '新しい会話',
	'agentConversationNavigation.conversation.newFailed': '新しい会話は開始されませんでした',
	'agentConversationNavigation.conversation.openAgain': '{agent}をもう一度開く',
	'agentConversationNavigation.conversation.openAgainFailed': '{agent}は開きませんでした',
	'agentConversationNavigation.conversation.previous': '前の会話に戻る',
	'agentConversationNavigation.conversation.previousFailed': '前の会話に戻れませんでした',
	'agentConversationNavigation.conversation.resumeFailed': 'その会話は開きませんでした',
	'agentConversationNavigation.earlier.all': 'すべて表示',
	'agentConversationNavigation.earlier.current': '現在',
	'agentConversationNavigation.earlier.failed': '以前の会話を一覧表示できませんでした',
	'agentConversationNavigation.earlier.group.month': '過去30日間',
	'agentConversationNavigation.earlier.group.older': 'それ以前',
	'agentConversationNavigation.earlier.group.today': '今日',
	'agentConversationNavigation.earlier.group.week': '過去7日間',
	'agentConversationNavigation.earlier.group.yesterday': '昨日',
	'agentConversationNavigation.earlier.inTab': '新しいタブで開く',
	'agentConversationNavigation.earlier.inTab.command':
		'コマンドの実行中のため、新しいタブで開きます',
	'agentConversationNavigation.earlier.inTab.queue':
		'キューにメッセージがあるため、新しいタブで開きます',
	'agentConversationNavigation.earlier.inTab.starting':
		'{agent}の起動中のため、新しいタブで開きます',
	'agentConversationNavigation.earlier.inTab.subagents':
		'サブエージェントが作業中のため、新しいタブで開きます',
	'agentConversationNavigation.earlier.inTab.turn':
		'このターンがまだ続いているため、新しいタブで開きます',
	'agentConversationNavigation.earlier.label': '以前の会話',
	'agentConversationNavigation.earlier.lastActive': '最終アクティブ: {ago}（{time}）',
	'agentConversationNavigation.earlier.loading': '以前の会話を読み込み中…',
	'agentConversationNavigation.earlier.manage': '会話を管理…',
	'agentConversationNavigation.earlier.manageFailed': '会話の一覧を開けませんでした',
	'agentConversationNavigation.earlier.menu': '以前の会話を開く…',
	'agentConversationNavigation.earlier.noMatch': '一致する会話はありません',
	'agentConversationNavigation.earlier.none': 'このフォルダーに以前の会話はありません',
	'agentConversationNavigation.earlier.older': '古い会話は表示されていません',
	'agentConversationNavigation.earlier.open': '開いています',
	'agentConversationNavigation.earlier.openOutside': 'Orchbee外で開いています',
	'agentConversationNavigation.earlier.search': '会話を検索',
	'agentConversationNavigation.earlier.untitled': '無題の会話',
	'agentConversationNavigation.earlier.you': 'あなた: {text}',
	'agentConversationNavigation.elsewhere.copy': 'コピーで続ける',
	'agentConversationNavigation.elsewhere.outside':
		'この会話はOrchbeeの外でも開いています。ここで送った内容は、そちらの{agent}には伝わりません。',
	'agentConversationNavigation.elsewhere.show': 'そのタブに移動',
	'agentConversationNavigation.elsewhere.tab':
		'この会話は別のタブでも開いています。ここで送った内容は、そちらの{agent}には伝わりません。',
	'agentConversationNavigation.file.copyPath': 'パスをコピー',
	'agentConversationNavigation.file.open': '開く',
	'agentConversationNavigation.file.reveal': 'ファイル バーで表示',
	'agentConversationNavigation.find': '検索',
	'agentConversationNavigation.find.close': '閉じる',
	'agentConversationNavigation.find.label': '会話内を検索',
	'agentConversationNavigation.find.next': '次の一致',
	'agentConversationNavigation.find.none': '結果はありません',
	'agentConversationNavigation.find.outputs': '出力と思考も検索',
	'agentConversationNavigation.find.position': '{index}/{total}件',
	'agentConversationNavigation.find.previous': '前の一致',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {検索中…} other {これまでに#件…}}',
	'agentConversationNavigation.message.next': '自分の次のメッセージ',
	'agentConversationNavigation.message.previous': '自分の前のメッセージ',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'プル リクエスト',
	'agentConversationNavigation.start.title': '{folder}で{agent}に何をさせますか?',
	'agentConversationNavigation.start.titleNoFolder': '{agent}に何をさせますか?',
	'agentConversationNavigation.start.worktreeOf': '{folder}の新しいワークツリー',
	'agentConversationNavigation.statusLine': 'ステータス ライン',
	'agentConversationNavigation.statusLine.copy': 'コピー',
	'agentConversationNavigation.statusLine.hide': 'ステータス ラインを非表示',
	'agentConversationNavigation.step.running': '実行中',
	'agentConversationNavigation.switch.afterCommand':
		'実行中のコマンドが終わるまで会話は切り替えられません',
	'agentConversationNavigation.switch.afterQueue':
		'キュー内のメッセージが送信されるまで会話は切り替えられません',
	'agentConversationNavigation.switch.afterSubagents':
		'サブエージェントが完了するまで会話は切り替えられません',
	'agentConversationNavigation.switch.afterTurn': 'このターンが終わるまで会話は切り替えられません',
	'agentConversationNavigation.switch.alreadyNew': 'すでに新しい会話です',
	'agentConversationNavigation.switch.underWay': '会話を切り替え中…',
	'agentConversationNavigation.unopened.busy':
		'Orchbeeがビジー状態です。少し待ってから、もう一度開いてください',
	'agentConversationNavigation.unopened.failed':
		'このフォルダーで{agent}を起動できませんでした。フォルダーがまだあることを確認してから、会話をもう一度開いてください',
	'agentConversationNavigation.unopened.notSent':
		'Orchbeeの接続が切れました。接続が回復してから、会話をもう一度開いてください',
	'agentConversationNavigation.unopened.terminalTooOld':
		'古いOrchbeeがまだバックグラウンドで実行中のため、{agent}を起動できませんでした。Orchbeeを再起動してから、会話をもう一度開いてください',
	'agentConversationNavigation.unopened.unavailable':
		'Orchbeeは現在{agent}を起動できません。少し待ってから、会話をもう一度開いてください',
	'agentConversationNavigation.unopened.unknown':
		'{agent}の起動中にOrchbeeの接続が切れました。{agent}が起動しない場合は、会話をもう一度開いてください',
	'agentConversationNavigation.unopened.unsupportedShell':
		'既定の起動プロファイルからは{agent}を起動できません。{place}で、PowerShell、zsh、bash、fish 3.1+のいずれかのプロファイルの「{button}」を選んでから、会話をもう一度開いてください',
} as const satisfies Readonly<Partial<Record<AgentConversationNavigationMessageId, string>>>;
