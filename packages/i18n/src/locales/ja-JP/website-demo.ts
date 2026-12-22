import type { WebsiteDemoMessageId } from '../en-US';

export const jaJPWebsiteDemoMessages = {
	'website.demo.failure.title': 'デモが停止しました',
	'website.demo.failure.description':
		'このページで問題が発生しました。再読み込みすると、デモを最初から再生できます。',
	'website.demo.failure.reload': '再読み込み',
	'website.demo.cli.header.handle': 'ハンドル',
	'website.demo.cli.header.agent': 'エージェント',
	'website.demo.cli.header.name': '名前',
	'website.demo.cli.header.state': '状態',
	'website.demo.cli.header.directory': 'ディレクトリ',
	'website.demo.cli.state.idle': '待機中',
	'website.demo.cli.state.working': '作業中',
	'website.demo.cli.state.blocked': '応答待ち',
	'website.demo.cli.state.done': '完了',
	'website.demo.cli.moreAgents':
		'ほかにもセッションがあります。--cursor {cursor}で続行してください',
	'website.demo.cli.started.here': 'パネル{panel}で{product}を起動しました。',
	'website.demo.cli.started.child':
		'パネル{panel}の新しい子ターミナル（ターミナル{terminal}）で{product}を起動しました。',
	'website.demo.cli.next': '次: orchbee agent wait {target} --until idle',
	'website.demo.cli.waitMatched':
		'{handle}が状態シーケンス{sequence}で{conditions}に一致しました（{elapsed}ms経過）',
	'website.demo.cli.noAgentThere':
		'ターゲットに一致するエージェントはありません。orchbee agent listを実行して、現在のターゲットを確認してください。',
	'website.demo.cli.agentsAmbiguous':
		'複数のエージェントが一致します。以下の現在の候補から選んでください：',
	'website.demo.cli.noTarget':
		"{target}に一致する{resource}はありません。'orchbee {resource} list'を実行して、有効なターゲットを確認してください。",
	'website.demo.cli.readNoTarget':
		"'orchbee agent read'には{requirement}が必要です。'orchbee agent read --help'を実行してください。",
	'website.demo.cli.invalidLimit':
		"'--limit'の値{value}は無効です（1～100の10進整数を指定してください）。'orchbee agent list --help'を実行してください。",
	'website.demo.cli.invalidCursor':
		"'--cursor'の値{value}は無効です（同じコマンドとバックエンドから返されたカーソルを変更せずに指定してください）。'orchbee agent list --help'を実行してください。",
	'website.demo.cli.cursorRestart':
		'エージェントの一覧が変更されたか、カーソルが古くなっています。--cursorを付けずにorchbee agent listを実行して、最初からやり直してください。',
	'website.demo.cli.unknownCommand':
		'このデモでは「{command}」を実行できません。実行できるコマンドは、orchbee --helpで確認してください。',
	'website.demo.cli.worktreeOpened':
		'ワークスペースを関連付けました\n操作: {operation}\nワークスペース: {workspace}\nパス: {path}\nブランチ: {branch}\nターミナル: started',
	'website.demo.cli.tabCreated': 'タブ「{label}」を作成しました。',
	'website.demo.cli.tabRenamed': 'タブの名前を「{label}」に変更しました。',
	'website.demo.cli.panelSplit': 'パネルを分割しました。',
	'website.demo.cli.receipt.tab': 'タブ',
	'website.demo.cli.receipt.panel': 'パネル',
	'website.demo.cli.receipt.newPanel': '新しいパネル',
	'website.demo.cli.receipt.label': 'ラベル',
	'website.demo.cli.receipt.direction': '方向',
	'website.demo.cli.receipt.terminal': 'ターミナル',
	'website.demo.cli.receipt.started': '起動済み（{columns}x{rows}）',
	'website.demo.cli.receipt.next': '次: orchbee terminal list --panel {panel}',
	'website.demo.cli.terminalSent': 'ターミナル{terminal}に送信しました。',
	'website.demo.cli.promptSubmitted': '{handle}にプロンプトを送信しました。',
	'website.demo.cli.commandCompleted': 'ターミナル{terminal}でコマンドが正常に完了しました。',
	'website.demo.story.coordinator.prompt':
		'ランタイムをZigからRustに移植してください。モジュールを3つのパートに分けて、OpenCode、Antigravity CLI、Codexがそれぞれ専用のタブでリードし、モジュールごとにサブエージェントを1つ割り当て、既存のテストが通ったらPRを1つ作成してください',
	'website.demo.story.coordinator.task': 'ランタイムをRustに移植',
	'website.demo.story.coordinator.plan':
		'モジュールは{modules}個、Zigのコードは{lines, number}行です。ほぼ同じ大きさの3つのパートに分け、各パートのリードをそれぞれ専用のタブで起動します。',
	'website.demo.story.coordinator.tabs':
		'「{build}」タブも追加します。変更のたびにリリース ビルドを行い、新しいビルドごとにテスト スイート全体を実行し、その横にZigのベースラインを並べます。',
	'website.demo.story.coordinator.waiting':
		'3つのリードがそれぞれのタブで移植しています。各パートが完了すると、ここに報告が届きます。',
	'website.demo.story.coordinator.ack':
		'パート{part}が完了しました。残り{left, plural, other {#パート}}が移植中です。',
	'website.demo.story.coordinator.suite':
		'3つのパートがすべて完了しました。最後のビルドでテスト スイート全体の結果を待ってから、ベンチマークを1回実行します。',
	'website.demo.story.coordinator.commit':
		'Rustビルドで既存の{tests, number}件のテストがすべて合格し、速度もZigと同等です。移植をコミットしてブランチをプッシュし、PRを1つ作成します。',
	'website.demo.story.coordinator.commitDescription':
		'移植をコミットし、ブランチをプッシュしてPRを作成',
	'website.demo.story.tab.part': 'パート{part}',
	'website.demo.story.tab.build': 'ビルドとテスト',
	'website.demo.story.coordinator.done':
		'PR #{pr}を作成しました。ランタイムはRustになり、既存の{tests, number}件のテストがすべて合格しています。',
	'website.demo.story.lead.prompt':
		'{file}にある{count}個のモジュールをRustに移植してください。モジュールごとにサブエージェントを1つ使います。それぞれ{start}で起動し、出力の「次:」の行に従って完了を待ってください。すべてのモジュールが既存のテストに合格したら、{report}で報告してください。',
	'website.demo.story.lead.task': '移植、パート{part}',
	'website.demo.story.lead.plan':
		'モジュールは{count}個です。それぞれに1つずつ、子ターミナルでサブエージェントを起動します。',
	'website.demo.story.lead.waiting': 'サブエージェントが移植しています。それぞれの完了を待ちます。',
	'website.demo.story.lead.background':
		'待機はバックグラウンドで続きます。終わったら作業を再開します。',
	'website.demo.story.lead.report':
		'パート{part}が完了しました。{count}個のモジュールをRustに移植し、既存の{tests, number}件のテストがすべて合格しています。',
	'website.demo.story.lead.reportShape': 'パート{part}が完了しました。…',
	'website.demo.story.lead.done': 'Claude Codeに報告しました: パート{part}が完了しました。',
	'website.demo.story.sub.prompt':
		'src/{module}をRustに移植してください。既存のテストに合格したら完了です',
	'website.demo.story.sub.task': '{module}を移植',
	'website.demo.story.sub.shared': 'crates/bridge/src/alloc.rsにzeroed_alignedを追加します。',
	'website.demo.story.sub.done':
		'src/{module}を移植しました。既存の{tests, number}件のテストがすべて合格しています。',
	'website.demo.note.onePrompt':
		'Claude Codeにプロンプトをひとつ。約68,000行のJavaScriptランタイムをZigからRustに移植します。',
	'website.demo.note.leads':
		'Claudeはワークツリーを作成し、OpenCode、Antigravity CLI、Codexの3つのリード エージェントを起動します。タブは3つで、それぞれが1つのパートを担当します。',
	'website.demo.note.children':
		'各リードは16個の子ターミナルを開きます。サブエージェントは48個、モジュールごとに1つです。',
	'website.demo.note.subAgents':
		'サイドバーは48個すべてをそれぞれのリードの下に表示し、作業中から完了まで追跡します。',
	'website.demo.note.work':
		'各サブエージェントはZigを読んでRustを書き、cargo buildとモジュールのテストが通るまで修正します。',
	'website.demo.note.build':
		'「ビルドとテスト」タブは、変更のたびにランタイムを再ビルドし、ビルドごとにテスト スイート全体を実行します。',
	'website.demo.note.needsYou':
		'サブエージェントがあなたを待っています。すべてのモジュールが共有するアロケーターを変更しようとしています。',
	'website.demo.note.approve': '開いて、その場で変更を承認します。',
	'website.demo.note.verified':
		'数時間後、すべてのパートが完了しました。Rustビルドで10,864件のテストがすべて合格し、速度もZigと同等です。',
	'website.demo.note.sourceControl': 'ソース管理には、移植されたすべてのモジュールが表示されます。',
	'website.demo.note.diff':
		'どのファイルも、開けば差分を確認できます。たとえば、Rustに移植されたBufferも。',
	'website.demo.note.approveCommit':
		'承認は1回だけ。Claudeがコミットし、ブランチをプッシュしてPRを作成します。',
	'website.demo.note.pr': '移植全体で、PRはひとつだけ。',
	'website.demo.note.tui':
		'ターミナル インターフェイスでも同じセッション。どのターミナルでもorchbeeを実行するだけです。',
	'website.demo.note.cli':
		'すべてのエージェントはorchbeeコマンドにも応答します。スクリプトからも、ほかのエージェントからも操作できます。',
	'website.demo.chapter.onePrompt': 'プロンプトひとつで48個のサブエージェント',
	'website.demo.chapter.needsYou': 'あなたの出番',
	'website.demo.chapter.review': 'レビューとPR',
	'website.demo.chapter.interfaces': 'TUIとCLI',
	'website.demo.rail.label': 'デモ ツアー',
	'website.demo.rail.play': '再生',
	'website.demo.rail.pause': '一時停止',
	'website.demo.rail.chapters': 'チャプター',
	'website.demo.rail.dark': 'ダーク ウィンドウ',
	'website.demo.title.waiting': '● {product}があなたを待っています · Orchbee',
} as const satisfies Readonly<Partial<Record<WebsiteDemoMessageId, string>>>;
