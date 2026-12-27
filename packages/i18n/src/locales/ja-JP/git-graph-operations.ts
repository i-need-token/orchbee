import type { GitGraphOperationsMessageId } from '../en-US';

export const jaJPGitGraphOperationsMessages = {
	'gitGraphOperations.abort.submit':
		'{operation, select, merge {マージの中止} rebase {リベースの中止} pick {チェリーピックの中止} other {リバートの中止}}',
	'gitGraphOperations.abort.summary':
		'すべて開始前の状態に戻ります。解決済みの競合の内容は失われます。',
	'gitGraphOperations.abort.title':
		'{operation, select, merge {マージの中止} rebase {リベースの中止} pick {チェリーピックの中止} other {リバートの中止}}',
	'gitGraphOperations.activity':
		'{act, select, delete {ブランチを削除しています…} fetch {フェッチしています…} merge {マージしています…} pick {チェリーピックしています…} pull {プルしています…} push {プッシュしています…} rebase {リベースしています…} revert {リバートしています…} rewrite {コミットを書き換えています…} stash {スタッシュしています…} switch {切り替えています…} other {処理しています…}}',
	'gitGraphOperations.aside.conflicts':
		'{done, select, none {} other {{done}}}コミットされていない変更を戻すときに競合が発生しました。どれを残すか決めてください。変更はスタッシュにも残っているので、何も失われません。',
	'gitGraphOperations.autostash.hint': '完了後すぐに元に戻します。',
	'gitGraphOperations.autostash.label': 'その間、コミットされていない変更を退避する',
	'gitGraphOperations.autostash.note':
		'その間、コミットされていない変更は退避され、完了後すぐに元に戻されます。',
	'gitGraphOperations.banner.abort': '中止…',
	'gitGraphOperations.banner.conflicts':
		'{count, plural, other {#個のファイルで、どれを残すか決める必要があります。}}',
	'gitGraphOperations.banner.continue': '続行',
	'gitGraphOperations.banner.left':
		'{count, plural, =1 {{files}の競合がまだ解決されていません。} =2 {{files}の競合がまだ解決されていません。} other {{files}を含む#個のファイルの競合がまだ解決されていません。}}',
	'gitGraphOperations.banner.open': '競合を表示',
	'gitGraphOperations.banner.plain':
		'{operation, select, merge {マージが進行中} rebase {リベースが進行中} pick {チェリーピックが進行中} other {リバートが進行中}}',
	'gitGraphOperations.banner.ready': '決める必要があるものはもうありません。続行すると完了します。',
	'gitGraphOperations.banner.rewriting': '{branch}のコミットを書き換えています',
	'gitGraphOperations.banner.skip': 'このコミットをスキップ',
	'gitGraphOperations.banner.title':
		'{operation, select, merge {{name}を{branch}にマージ中} rebase {{branch}を{name}にリベース中} pick {{name}を{branch}にチェリーピック中} other {{name}をリバート中}}',
	'gitGraphOperations.blocked.along': '変更を持ち越す',
	'gitGraphOperations.blocked.alongDetail':
		'いったん退避して、切り替え後に戻します。両者で内容が異なる箇所は、どちらを残すか決める必要がある場合があります。',
	'gitGraphOperations.blocked.leave': 'スタッシュに残す',
	'gitGraphOperations.blocked.leaveDetail': '適用するまで、グラフに残ります。',
	'gitGraphOperations.blocked.summary':
		'{count, plural, =0 {{name}に切り替えると、一部の変更が上書きされます。} =1 {{name}に切り替えると、次のファイルの変更が上書きされます:} other {{name}に切り替えると、次の#個のファイルの変更が上書きされます:}}',
	'gitGraphOperations.blocked.title': 'コミットされていない変更があるため切り替えられません',
	'gitGraphOperations.branch.carries': 'コミットされていない変更も引き継がれます。',
	'gitGraphOperations.branch.submit': 'ブランチの作成',
	'gitGraphOperations.branch.switch': '作成後に切り替える',
	'gitGraphOperations.branch.title': '{name}からブランチを作成',
	'gitGraphOperations.category': 'Gitグラフ',
	'gitGraphOperations.clean.all': 'すべてのブランチ（{count}個）',
	'gitGraphOperations.clean.content': '変更内容は{name}にあります',
	'gitGraphOperations.clean.done':
		'{count, plural, =1 {{name}を削除しました。} other {#個のブランチを削除しました。}}',
	'gitGraphOperations.clean.fetch': '先にフェッチ',
	'gitGraphOperations.clean.gone':
		'リモート ブランチは削除済みで、{count, plural, other {#個のコミットがここにしかありません}}',
	'gitGraphOperations.clean.held': 'すべて他のブランチに含まれています',
	'gitGraphOperations.clean.kept': '{main}にはありませんが、すべて{name}にあります',
	'gitGraphOperations.clean.list': '削除するブランチ',
	'gitGraphOperations.clean.lost':
		'{count, plural, =1 {{name}が失われます} other {#個のコミット（最新は{name}）が失われます}}',
	'gitGraphOperations.clean.merged': 'すべて{name}に含まれています',
	'gitGraphOperations.clean.only': '{count, plural, other {#個のコミットがここにしかありません}}',
	'gitGraphOperations.clean.reading': '{name}と比較しています…',
	'gitGraphOperations.clean.submit':
		'{count, plural, =0 {ブランチの削除} other {#個のブランチを削除}}',
	'gitGraphOperations.clean.submitLost':
		'{count, plural, other {#個のブランチ}}と{lost, plural, other {#個のコミット}}を削除',
	'gitGraphOperations.clean.summary': 'マージ済みのブランチは、あらかじめ選択されています。',
	'gitGraphOperations.clean.title': 'ブランチの整理',
	'gitGraphOperations.combine.done': '{count}個のコミットを1つにまとめました。',
	'gitGraphOperations.combine.message': '新しいコミットのメッセージ',
	'gitGraphOperations.combine.submit': 'まとめる',
	'gitGraphOperations.combine.title': '{count}個のコミットを1つにまとめる',
	'gitGraphOperations.commit.name': '「{subject}」',
	'gitGraphOperations.commit.several': '{count, plural, other {#個のコミット}}',
	'gitGraphOperations.commit.stagedHint':
		'変更はソース管理に残るので、自分でコミットしてください。',
	'gitGraphOperations.commit.straightAway': 'すぐにコミットする',
	'gitGraphOperations.delete.content':
		'スカッシュ マージの後のように、変更はすでに{main}に含まれているため、何も失われません。',
	'gitGraphOperations.delete.done': '{name}を削除しました。',
	'gitGraphOperations.delete.held': 'すべてのコミットは他のブランチにもあります。',
	'gitGraphOperations.delete.lost':
		'{count, plural, =1 {このコミットは他のどのブランチにもないため、失われます:} other {次の#個のコミットは他のどのブランチにもないため、失われます:}}',
	'gitGraphOperations.delete.merged': 'すべてのコミットは{other}にあります。',
	'gitGraphOperations.delete.remote': '{upstream}も削除する',
	'gitGraphOperations.delete.remoteHint': 'これを使っている他のユーザーも使えなくなります。',
	'gitGraphOperations.delete.submit': 'ブランチの削除',
	'gitGraphOperations.delete.title': '{name}の削除',
	'gitGraphOperations.dialog.cancel': 'キャンセル',
	'gitGraphOperations.dialog.changed':
		'現在は{branch}に切り替わっているため、この操作はもう適用できません。閉じてやり直してください。',
	'gitGraphOperations.dialog.changedDetached':
		'現在はブランチ上にいないため、この操作はもう適用できません。閉じてやり直してください。',
	'gitGraphOperations.dialog.close': '閉じる',
	'gitGraphOperations.dialog.command': 'Gitコマンド',
	'gitGraphOperations.dialog.commits': 'コミット',
	'gitGraphOperations.dialog.copied': 'コピーしました',
	'gitGraphOperations.dialog.copyCommand': 'コマンドをコピー',
	'gitGraphOperations.dialog.gone':
		'対象がなくなりました。閉じてから、グラフを確認し直してください。',
	'gitGraphOperations.dialog.how': '方法',
	'gitGraphOperations.dialog.label': '{label}（省略可）',
	'gitGraphOperations.dialog.message': 'メッセージ',
	'gitGraphOperations.dialog.more': '{count, plural, other {他#件}}',
	'gitGraphOperations.dialog.name': '名前',
	'gitGraphOperations.dialog.reading': '読み取っています…',
	'gitGraphOperations.discard.both':
		'{count, plural, other {#個のファイルが前回のコミット時の状態に戻り}}{news, plural, other {、#個の新規ファイルが削除されます:}}',
	'gitGraphOperations.discard.changed':
		'{count, plural, other {#個のファイルが前回のコミット時の状態に戻ります:}}',
	'gitGraphOperations.discard.done': '変更を破棄しました。',
	'gitGraphOperations.discard.new': '{count, plural, other {#個の新規ファイルが削除されます:}}',
	'gitGraphOperations.discard.onlyNew':
		'新規ファイルしかありません。削除も選ばない限り、そのまま残ります。',
	'gitGraphOperations.discard.submit': '変更を破棄',
	'gitGraphOperations.discard.title': 'コミットされていない変更をすべて破棄',
	'gitGraphOperations.discard.unread':
		'変更されたファイルは、すべて前回のコミット時の状態に戻ります。',
	'gitGraphOperations.discard.untracked': '{count, plural, other {#個の新規ファイルも削除する}}',
	'gitGraphOperations.drop.back': '{name}を{onto}に戻す…',
	'gitGraphOperations.drop.compare': '{name}と{onto}を比較',
	'gitGraphOperations.drop.forward': '{name}を{onto}まで進める',
	'gitGraphOperations.drop.merge': '{name}を{onto}にマージ…',
	'gitGraphOperations.drop.move': '{name}を{onto}に移動…',
	'gitGraphOperations.drop.pick':
		'{count, plural, =1 {{name}を{onto}にチェリーピック…} other {#個のコミットを{onto}にチェリーピック…}}',
	'gitGraphOperations.drop.pull': '{name}を{onto}にプル{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.push': '{name}を{onto}にプッシュ{asks, select, true {…} other {}}',
	'gitGraphOperations.drop.rebase': '{name}を{onto}にリベース…',
	'gitGraphOperations.drop.update': '{name}から{onto}を更新',
	'gitGraphOperations.edit.action': '{name}の扱い',
	'gitGraphOperations.edit.done':
		'{branch}の{count, plural, other {#個のコミット}}を編集しました。',
	'gitGraphOperations.edit.drop': '除外',
	'gitGraphOperations.edit.fixup': 'まとめる（このメッセージは破棄）',
	'gitGraphOperations.edit.keep': '残す',
	'gitGraphOperations.edit.move': '{name}を移動（ドラッグも可能）',
	'gitGraphOperations.edit.noneBelow': '下には、まとめる相手がありません。',
	'gitGraphOperations.edit.noneLeft': '少なくとも1つのコミットを残す必要があります。',
	'gitGraphOperations.edit.reword': 'メッセージを変更',
	'gitGraphOperations.edit.squash': '下のコミットとまとめる',
	'gitGraphOperations.edit.submit': '適用',
	'gitGraphOperations.edit.summary':
		'一番上が最新です。コミットをドラッグすると順序を変更できます。',
	'gitGraphOperations.edit.title':
		'{count, plural, =1 {{branch}の最後のコミットを編集} other {{branch}の直近#個のコミットを編集}}',
	'gitGraphOperations.failure.behind': '{upstream}には、まだ取得していないコミットがあります。',
	'gitGraphOperations.failure.copy': 'コピーできませんでした。',
	'gitGraphOperations.failure.dirty':
		'{count, plural, =0 {コミットされていない変更があるため、実行できません。} =1 {{files}にコミットされていない変更があるため、実行できません。} =2 {{files}にコミットされていない変更があるため、実行できません。} other {{files}を含む#個のファイルにコミットされていない変更があるため、実行できません。}}',
	'gitGraphOperations.failure.long':
		'一度に処理するには多すぎます。テキストを短くするか、コミットの数を減らして、もう一度お試しください。',
	'gitGraphOperations.failure.nothingToCopy':
		'{branch}にはこれらの変更がすでにあるため、何も追加されませんでした。',
	'gitGraphOperations.failure.nothingToUndo':
		'{branch}にはこれらの変更がもうないため、リバートするものはありませんでした。',
	'gitGraphOperations.failure.noUpstream':
		'{gone, select, true {{branch}が追跡していたリモート ブランチはなくなりました。} other {{branch}はまだリモート ブランチを追跡していません。}}',
	'gitGraphOperations.failure.operation':
		'マージまたはリベースがまだ進行中です。先に完了するか中止してください。',
	'gitGraphOperations.failure.own':
		'{branch}には独自のコミットがあるため、そのまま先に進めることはできません。切り替えてからプルしてください。',
	'gitGraphOperations.failure.remoteMoved':
		'前回のフェッチ以降にリモートが変更されたため、何もプッシュされませんでした。',
	'gitGraphOperations.failure.stale':
		'その間にリポジトリで別の変更があったため、何も変更しませんでした。グラフを確認してから、もう一度お試しください。',
	'gitGraphOperations.kept.all': '{count, plural, other {{name}にはまだ残っています。}}',
	'gitGraphOperations.kept.lost':
		'{count, plural, other {他のどのブランチにもありません。「元に戻す」で取り戻せます。後からでも「{branch}の以前の位置」から取り戻せます。}}',
	'gitGraphOperations.kept.others': '{count, plural, other {他のブランチにはまだ残っています。}}',
	'gitGraphOperations.kept.some':
		'{lost, plural, =1 {{name}は他のどのブランチにもありません。「元に戻す」で取り戻せます。後からでも「{branch}の以前の位置」から取り戻せます。} other {そのうち#個は他のどのブランチにもありません。「元に戻す」で取り戻せます。後からでも「{branch}の以前の位置」から取り戻せます。}}',
	'gitGraphOperations.look.branch': 'ここから作業を続ける',
	'gitGraphOperations.look.branchDetail': 'このコミットにブランチを作成して切り替えます。',
	'gitGraphOperations.look.branchSubmit': '作成してチェックアウト',
	'gitGraphOperations.look.only': '中身を見るだけ',
	'gitGraphOperations.look.onlyDetail':
		'ファイルはこのコミット時点の内容になります。ここで作成したコミットはどのブランチにも属さないため、失われやすくなります。',
	'gitGraphOperations.look.submit': 'チェックアウト',
	'gitGraphOperations.look.title': '{name}をチェックアウト',
	'gitGraphOperations.menu.change': '編集',
	'gitGraphOperations.menu.clean': 'ブランチの整理…',
	'gitGraphOperations.menu.combine': '親とまとめる…',
	'gitGraphOperations.menu.combineMany': '{count}個のコミットをまとめる…',
	'gitGraphOperations.menu.commit': 'コミット…',
	'gitGraphOperations.menu.compareFiles': 'ファイルと比較',
	'gitGraphOperations.menu.compareTwo': '比較',
	'gitGraphOperations.menu.compareWith': '現在と比較',
	'gitGraphOperations.menu.copyHash':
		'{count, plural, =1 {ハッシュのコピー} other {#個のハッシュのコピー}}',
	'gitGraphOperations.menu.copyLink': 'リンクのコピー',
	'gitGraphOperations.menu.copyMessage': 'メッセージのコピー',
	'gitGraphOperations.menu.copyName': '名前のコピー',
	'gitGraphOperations.menu.copyPath': 'パスのコピー',
	'gitGraphOperations.menu.createBranch': 'ブランチの作成…',
	'gitGraphOperations.menu.createTag': 'タグの作成…',
	'gitGraphOperations.menu.delete': '削除…',
	'gitGraphOperations.menu.deleteRemote': '{remote}で削除…',
	'gitGraphOperations.menu.deleteStash': '削除',
	'gitGraphOperations.menu.discard': 'すべての変更を破棄…',
	'gitGraphOperations.menu.edit': '対話型リベース…',
	'gitGraphOperations.menu.fetch': 'フェッチ',
	'gitGraphOperations.menu.look': 'チェックアウト…',
	'gitGraphOperations.menu.merge': '現在のブランチにマージ…',
	'gitGraphOperations.menu.more': 'その他',
	'gitGraphOperations.menu.moveOther': 'ブランチをここに移動…',
	'gitGraphOperations.menu.pick':
		'{count, plural, =1 {チェリーピック…} other {#個のコミットをチェリーピック…}}',
	'gitGraphOperations.menu.pickCurrent': '現在のブランチにチェリーピック',
	'gitGraphOperations.menu.publish': '発行…',
	'gitGraphOperations.menu.pull': 'プル',
	'gitGraphOperations.menu.pullInto': '現在のブランチにプル',
	'gitGraphOperations.menu.push': 'プッシュ',
	'gitGraphOperations.menu.pushTagTo': 'プッシュ先',
	'gitGraphOperations.menu.pushUpTo': 'ここまでプッシュ',
	'gitGraphOperations.menu.rebase': 'これにリベース…',
	'gitGraphOperations.menu.remove': '{count, plural, =1 {除外…} other {#個のコミットを除外…}}',
	'gitGraphOperations.menu.rename': '名前の変更…',
	'gitGraphOperations.menu.reset': 'ここにリセット…',
	'gitGraphOperations.menu.revert':
		'{count, plural, =1 {リバート…} other {#個のコミットをリバート…}}',
	'gitGraphOperations.menu.reword': 'メッセージを変更…',
	'gitGraphOperations.menu.showWorkspace': '{workspace}に移動',
	'gitGraphOperations.menu.stash': 'スタッシュ…',
	'gitGraphOperations.menu.stashApply': '適用',
	'gitGraphOperations.menu.stashPop': '適用して削除',
	'gitGraphOperations.menu.switch': 'チェックアウト',
	'gitGraphOperations.menu.tagDetails': '詳細を表示',
	'gitGraphOperations.menu.takeBack': '前回のコミットを元に戻す…',
	'gitGraphOperations.menu.update': 'アップストリームから更新',
	'gitGraphOperations.menu.updateLocal': 'ローカル ブランチを更新',
	'gitGraphOperations.menu.upstream': 'アップストリームの設定…',
	'gitGraphOperations.menu.web': '{site}で開く',
	'gitGraphOperations.menu.workspace': 'ワークスペースに移動',
	'gitGraphOperations.menu.worktree': 'ワークツリーを開く',
	'gitGraphOperations.merge.always': '常にマージ コミットを作成する',
	'gitGraphOperations.merge.alwaysHint':
		'これらのコミットが別のブランチから来たことが、履歴に残ります。',
	'gitGraphOperations.merge.done': '{name}を{branch}にマージしました。',
	'gitGraphOperations.merge.forward':
		'{branch}にはそれ以降の独自のコミットがないため、そのまま{name}まで進みます（ファストフォワード）。',
	'gitGraphOperations.merge.message': '新しいコミットのメッセージ',
	'gitGraphOperations.merge.submit': 'マージ',
	'gitGraphOperations.merge.summary':
		'{count, plural, other {#個のコミットを{branch}に取り込みます。}}',
	'gitGraphOperations.merge.title': '{name}を{branch}にマージ',
	'gitGraphOperations.merge.wayMerge': 'マージ',
	'gitGraphOperations.merge.wayMergeDetail':
		'すべてのコミットを残し、2つの流れを履歴上で結合します。',
	'gitGraphOperations.merge.waySquash': '1つのコミットにまとめる',
	'gitGraphOperations.merge.waySquashDetail':
		'すべての変更が、1つの新しいコミットとして{branch}に入ります。{name}がマージ済みであることはGitに記録されません。',
	'gitGraphOperations.merge.wayStage': 'マージし、コミットは自分で行う',
	'gitGraphOperations.merge.wayStageDetail':
		'変更はソース管理に残るので、確認してからコミットしてください。',
	'gitGraphOperations.message.empty': 'メッセージを入力してください。',
	'gitGraphOperations.message.long': 'このメッセージは長すぎます。',
	'gitGraphOperations.message.longTogether': 'これらのメッセージは、合わせると長すぎます。',
	'gitGraphOperations.move.branch': 'ブランチ',
	'gitGraphOperations.move.done': '{branch}を{name}に移動しました。',
	'gitGraphOperations.move.submit': 'ブランチの移動',
	'gitGraphOperations.move.title': 'ブランチを{name}に移動',
	'gitGraphOperations.name.becomes': '名前は{name}になります。',
	'gitGraphOperations.name.beside': '{other}があるため、Gitは両方の名前を保持できません。',
	'gitGraphOperations.name.empty': '名前を入力してください。',
	'gitGraphOperations.name.exists': '{name}はすでに存在します。',
	'gitGraphOperations.pick.done':
		'{count, plural, =1 {{name}を{branch}にチェリーピックしました。} other {#個のコミットを{branch}にチェリーピックしました。}}',
	'gitGraphOperations.pick.origin': '元のコミットをメッセージに記録する',
	'gitGraphOperations.pick.pause': 'いずれかで競合が起きると、そこで停止して判断を待ちます。',
	'gitGraphOperations.pick.side': 'これはマージ コミットです。どちら側の変更をコピーしますか?',
	'gitGraphOperations.pick.submit':
		'{count, plural, =1 {チェリーピック} other {#個のコミットをチェリーピック}}',
	'gitGraphOperations.pick.summary':
		'{count, plural, =1 {同じ変更を含む新しいコミットが{branch}に作られます。元のコミットはそのまま残ります。} other {{branch}に、同じ変更を含む新しいコミットが古い順に#個作られます。元のコミットはそのまま残ります。}}',
	'gitGraphOperations.pick.title':
		'{count, plural, =1 {{name}を{branch}にチェリーピック} other {#個のコミットを{branch}にチェリーピック}}',
	'gitGraphOperations.position.amend': '前回のコミットの修正',
	'gitGraphOperations.position.commit': 'コミット',
	'gitGraphOperations.position.create': 'ブランチの作成',
	'gitGraphOperations.position.fetch': 'リモート ブランチから更新',
	'gitGraphOperations.position.merge': '{name}をマージ',
	'gitGraphOperations.position.now': '現在',
	'gitGraphOperations.position.pick': 'コミットをチェリーピック',
	'gitGraphOperations.position.pull': 'プル',
	'gitGraphOperations.position.rebase': 'リベース',
	'gitGraphOperations.position.rename': 'ブランチ名の変更',
	'gitGraphOperations.position.reset': 'ブランチをリセット',
	'gitGraphOperations.position.revert': 'コミットをリバート',
	'gitGraphOperations.positions.back': '{branch}をその位置に戻す',
	'gitGraphOperations.positions.branchName': '新しいブランチ名',
	'gitGraphOperations.positions.empty': '{branch}の以前の位置の記録は、Gitに残っていません。',
	'gitGraphOperations.positions.field': '位置（新しい順）',
	'gitGraphOperations.positions.gone': 'このコミットはGitによって削除されました。',
	'gitGraphOperations.positions.submit': 'そこにブランチを作成',
	'gitGraphOperations.positions.summary':
		'{branch}がこれまでにあった位置の一覧です。リセットやリベースで外れたものも含まれます。取り戻したいものを選んでください。',
	'gitGraphOperations.positions.title': '{branch}の以前の位置',
	'gitGraphOperations.preview.busy': '競合を確認しています…',
	'gitGraphOperations.preview.clean': '競合はありません。',
	'gitGraphOperations.preview.conflicts':
		'{count, plural, other {#個のファイルが競合します。開始した後で、どれを残すか決めます:}}',
	'gitGraphOperations.preview.failed': '競合を確認できませんでした。',
	'gitGraphOperations.preview.probably':
		'{count, plural, other {#個のファイルが競合する可能性があります:}}',
	'gitGraphOperations.preview.probablyClean': '競合はおそらく起きません。',
	'gitGraphOperations.preview.unsupported':
		'このマシンのGitは古いため、事前に競合を確認できません。',
	'gitGraphOperations.publish.adds': '{name}はすでに存在します。コミットはその後ろに追加されます。',
	'gitGraphOperations.publish.name': '{remote}での名前',
	'gitGraphOperations.publish.other': '{name}はすでに存在し、別のコミットがあります。',
	'gitGraphOperations.publish.remote': 'リモート',
	'gitGraphOperations.publish.submit': '発行',
	'gitGraphOperations.publish.summary':
		'リモートにブランチを作成します。以後、{branch}はそのブランチを追跡します。',
	'gitGraphOperations.publish.title': '{branch}の発行',
	'gitGraphOperations.pull.brought': '{upstream}から',
	'gitGraphOperations.pull.done': '{upstream}を{branch}にプルしました。',
	'gitGraphOperations.pull.mergeDetail':
		'すべてのコミットをそのまま残し、マージ コミットで2つの流れを結合します。',
	'gitGraphOperations.pull.rebase': '自分のコミットを上に載せる',
	'gitGraphOperations.pull.rebaseDetail':
		'{count, plural, =0 {{branch}独自のコミットはマージだけなので、そのまま{upstream}まで進みます。} other {自分の#個のコミットが{upstream}のコミットの後に作り直されるため、履歴は1本のままになります。}}',
	'gitGraphOperations.pull.submit': 'プル',
	'gitGraphOperations.pull.summary':
		'{upstream}から{count, plural, other {#個のコミット}}が届き、ここにしかないコミットも{own, plural, other {#個}}あります。',
	'gitGraphOperations.pull.title': '{upstream}を{branch}にプル',
	'gitGraphOperations.push.force': '強制プッシュ',
	'gitGraphOperations.push.forced': '{upstream}は{branch}と同じになりました。',
	'gitGraphOperations.push.nothing': 'すべて{upstream}にプッシュ済みです。',
	'gitGraphOperations.push.pull': 'プル',
	'gitGraphOperations.push.pullAnyway': 'このままプル',
	'gitGraphOperations.push.pullFirst': '先にプル',
	'gitGraphOperations.push.rewrittenSummary':
		'プッシュした後のコミットを変更しました。プルすると、古いコミットが新しいコミットと並んで戻ります。強制プッシュすると置き換えられ、{upstream}を使う他のユーザーに影響します。',
	'gitGraphOperations.push.rewrittenTitle': '{upstream}には変更前のコミットが残っています',
	'gitGraphOperations.push.summary':
		'{count, plural, other {残すには、先にプルしてください。強制プッシュすると、{upstream}を使うすべての人から失われます。}}',
	'gitGraphOperations.push.switchSummary':
		'{count, plural, other {残すには、{branch}に切り替えてプルしてください。強制プッシュすると、{upstream}を使うすべての人から失われます。}}',
	'gitGraphOperations.push.title':
		'{count, plural, =1 {{upstream}には、{branch}にないコミットがあります} other {{upstream}には、{branch}にないコミットが#個あります}}',
	'gitGraphOperations.rebase.done': '{branch}を{name}にリベースしました。',
	'gitGraphOperations.rebase.forward':
		'{branch}には独自のコミットがないため、そのまま{name}まで進みます。',
	'gitGraphOperations.rebase.merges':
		'{count, plural, other {#個のマージ コミットがなくなります。取り込まれた内容は、通常のコミットとして残ります。}}',
	'gitGraphOperations.rebase.submit': 'リベース',
	'gitGraphOperations.rebase.summary':
		'{count, plural, =1 {{branch}にしかないコミットが{name}の後に作り直されるため、履歴は1本のままになります。} other {{branch}にしかない#個のコミットが{name}の後に作り直されるため、履歴は1本のままになります。}}',
	'gitGraphOperations.rebase.title': '{branch}を{name}にリベース',
	'gitGraphOperations.reference.name': '{name}',
	'gitGraphOperations.refused.apart': '連続していません',
	'gitGraphOperations.refused.away': '接続されていません',
	'gitGraphOperations.refused.busy': 'Gitが処理中です',
	'gitGraphOperations.refused.changes': 'コミットされていない変更はありません',
	'gitGraphOperations.refused.closed': 'リポジトリが開かれていません',
	'gitGraphOperations.refused.current': '先に切り替えてください',
	'gitGraphOperations.refused.detached': 'ブランチ上にいません',
	'gitGraphOperations.refused.elsewhere': '現在のブランチにありません',
	'gitGraphOperations.refused.first': '最初のコミットです',
	'gitGraphOperations.refused.has': '取り込み済み',
	'gitGraphOperations.refused.long': 'コミットが多すぎます',
	'gitGraphOperations.refused.main': 'メイン ブランチです',
	'gitGraphOperations.refused.merge': '間にマージがあります',
	'gitGraphOperations.refused.mergeItself': 'マージ コミットです',
	'gitGraphOperations.refused.noBranch': '他のブランチがありません',
	'gitGraphOperations.refused.noRemote': 'リモートがありません',
	'gitGraphOperations.refused.nothing': '整理するブランチがありません',
	'gitGraphOperations.refused.operation':
		'{operation, select, merge {先にマージを完了してください} rebase {先にリベースを完了してください} pick {先にチェリーピックを完了してください} other {先にリバートを完了してください}}',
	'gitGraphOperations.refused.own': '独自のコミットがあります',
	'gitGraphOperations.refused.pullFirst': '先にプルしてください',
	'gitGraphOperations.refused.sentence': '{reason}。',
	'gitGraphOperations.refused.switchFirst': '先に{branch}に切り替えてください',
	'gitGraphOperations.refused.unpushed': 'まだプッシュされていません',
	'gitGraphOperations.refused.unread': 'そこまで読み込んでいません',
	'gitGraphOperations.refused.upToDate': '最新です',
	'gitGraphOperations.refused.worktree': '{place}で開いています',
	'gitGraphOperations.remove.done':
		'{count, plural, =1 {{branch}から{name}を除外しました。} other {{branch}から#個のコミットを除外しました。}}',
	'gitGraphOperations.remove.submit':
		'{count, plural, =1 {コミットの除外} other {#個のコミットを除外}}',
	'gitGraphOperations.remove.summary':
		'{count, plural, other {その変更内容は、ファイルからもなくなります。}}',
	'gitGraphOperations.remove.title':
		'{count, plural, =1 {{branch}から{name}を除外} other {{branch}から#個のコミットを除外}}',
	'gitGraphOperations.rename.keeps': '{upstream}の名前は変わりません。',
	'gitGraphOperations.rename.submit': '名前の変更',
	'gitGraphOperations.rename.title': '{branch}の名前の変更',
	'gitGraphOperations.reset.back': '{branch}を{name}に戻す',
	'gitGraphOperations.reset.comes':
		'{count, plural, other {{branch}に、これまでなかったコミットが#個加わります。}}',
	'gitGraphOperations.reset.done': '{branch}を{name}にリセットしました。',
	'gitGraphOperations.reset.files': 'ファイルの扱い',
	'gitGraphOperations.reset.hard': 'すべての変更を破棄',
	'gitGraphOperations.reset.hardDetail':
		'ファイルは{name}時点の内容になります。コミットされていない変更は完全に失われます。',
	'gitGraphOperations.reset.hardLoses':
		'{count, plural, other {#個のファイルのコミットされていない変更は、二度と取り戻せなくなります:}}',
	'gitGraphOperations.reset.keep': 'ファイルも更新する',
	'gitGraphOperations.reset.keepDetail': 'ファイルは{name}時点の内容になります。',
	'gitGraphOperations.reset.keepDetailStays':
		'ファイルは{name}時点の内容になります。コミットしていない変更は残ります。',
	'gitGraphOperations.reset.leaves':
		'{count, plural, =1 {次のコミットは{branch}から外れます:} other {次の#個のコミットは{branch}から外れます:}}',
	'gitGraphOperations.reset.mixed': 'すべての変更を保持',
	'gitGraphOperations.reset.mixedDetail':
		'ファイルはそのままです。差分は、コミットされていない変更として表示されます。',
	'gitGraphOperations.reset.soft': 'すべての変更をステージ済みで保持',
	'gitGraphOperations.reset.softDetail':
		'上と同じですが、ステージ済みになるため、すぐにコミットし直せます。',
	'gitGraphOperations.reset.submit': 'リセット',
	'gitGraphOperations.reset.submitHard': 'リセットして破棄',
	'gitGraphOperations.reset.takeBack': '前回のコミット{name}を元に戻す',
	'gitGraphOperations.reset.takeBackDone': '前回のコミット{name}を元に戻しました。',
	'gitGraphOperations.reset.takeBackSubmit': '前回のコミットを元に戻す',
	'gitGraphOperations.reset.takeBackSubmitHard': '元に戻して破棄',
	'gitGraphOperations.reset.title': '{branch}を{name}にリセット',
	'gitGraphOperations.reset.to': '{branch}を{name}に移動',
	'gitGraphOperations.revert.done':
		'{count, plural, =1 {{name}をリバートしました。} other {#個のコミットをリバートしました。}}',
	'gitGraphOperations.revert.pause': 'いずれかで競合が起きると、そこで停止して判断を待ちます。',
	'gitGraphOperations.revert.side': 'これはマージ コミットです。どちら側の変更を打ち消しますか?',
	'gitGraphOperations.revert.submit': 'リバート',
	'gitGraphOperations.revert.summary':
		'{count, plural, =1 {変更を打ち消すコミットを追加します。元のコミットは履歴に残るため、他の人が取得した後でも安全です。} other {変更を打ち消すコミットを、新しい順に#個追加します。元のコミットは履歴に残るため、他の人が取得した後でも安全です。}}',
	'gitGraphOperations.revert.title':
		'{count, plural, =1 {{name}をリバート} other {#個のコミットをリバート}}',
	'gitGraphOperations.reword.done': 'メッセージを変更しました。',
	'gitGraphOperations.reword.submit': 'メッセージを変更',
	'gitGraphOperations.reword.title': '{name}のメッセージを変更',
	'gitGraphOperations.save.hint': '保存していないテキストは、スタッシュに含まれません。',
	'gitGraphOperations.save.label':
		'{count, plural, =1 {先に{name}を保存する} other {開いている#個のファイルを先に保存する}}',
	'gitGraphOperations.shared.copies':
		'{kind, select, one {このコミットはすでに{remote}にあります。} all {これらのコミットはすでに{remote}にあります。} other {{count, plural, other {うち#個のコミットはすでに{remote}にあります。}}}}変更すると、他の人が持っているかもしれない版とは別に、もう1つの版ができます。',
	'gitGraphOperations.shared.local':
		'{branches, plural, other {{names}にも}}{kind, select, one {このコミット} all {これらのコミット} other {このうちの一部のコミット}}があり、古い{kind, select, one {版} other {版}}がそのまま残るため、両方が表示されます。',
	'gitGraphOperations.shared.others': '{count, plural, other {他の#個のブランチ}}',
	'gitGraphOperations.shared.rewrite':
		'{kind, select, one {このコミットはすでに{remote}にあります。} all {これらのコミットはすでに{remote}にあります。} other {{count, plural, other {うち#個のコミットはすでに{remote}にあります。}}}}{branch}は強制プッシュが必要になり、このブランチを使う他の人に影響します。',
	'gitGraphOperations.side.detail': '{name}との比較',
	'gitGraphOperations.side.label': '{other}が{name}に持ち込んだ変更',
	'gitGraphOperations.stash.done': 'スタッシュ{name}を削除しました。',
	'gitGraphOperations.stash.submit': 'スタッシュ',
	'gitGraphOperations.stash.summary':
		'ファイルは前回のコミット時の状態に戻ります。変更はスタッシュに保管され、適用するまでグラフに表示されます。',
	'gitGraphOperations.stash.title': '変更をスタッシュ',
	'gitGraphOperations.stash.untracked': '{count, plural, other {#個の新規ファイルを含める}}',
	'gitGraphOperations.stashBranch.summary':
		'スタッシュを作成したときのコミットからブランチを始め、スタッシュした変更をファイルに反映します。スタッシュは削除されます。',
	'gitGraphOperations.switch.behind':
		'{count, plural, other {{branch}は{upstream}より#コミット遅れています。}}',
	'gitGraphOperations.switch.other':
		'別のブランチ{name}がすでにあるため、こちらには違う名前が必要です。',
	'gitGraphOperations.switch.to': '{name}をチェックアウト',
	'gitGraphOperations.switch.update': '更新',
	'gitGraphOperations.tag.messageHint':
		'メッセージを付けると、作成者と作成日時もタグに記録されます。',
	'gitGraphOperations.tag.push': '{remote}にもプッシュする',
	'gitGraphOperations.tag.pushed': '{name}を{remote}にプッシュしました。',
	'gitGraphOperations.tag.submit': 'タグの作成',
	'gitGraphOperations.tag.taken': '{remote}には、{name}という名前の別のタグがあります。',
	'gitGraphOperations.tag.title': '{name}にタグを作成',
	'gitGraphOperations.tagDelete.done': 'タグ{name}を削除しました。',
	'gitGraphOperations.tagDelete.remote': '{remote}からも削除する',
	'gitGraphOperations.tagDelete.submit': 'タグの削除',
	'gitGraphOperations.tagDelete.title': 'タグ{name}の削除',
	'gitGraphOperations.undo.asideSummary':
		'{branch}は元の位置に戻り、コミットされていない変更も元どおりになります。それ以降にファイルに加えた変更は失われます。',
	'gitGraphOperations.undo.asideTitle': 'この変更の前の状態に戻す',
	'gitGraphOperations.undo.moved':
		'{branch}はその後さらに進んだため、ここからは元に戻せなくなりました。以前の位置はまだ残っています。',
	'gitGraphOperations.undo.movedDetached':
		'その後に切り替えやコミットがあったため、ここからは元に戻せなくなりました。',
	'gitGraphOperations.undo.positions': '以前の位置…',
	'gitGraphOperations.undo.submit': '元に戻す',
	'gitGraphOperations.upstream.field': 'リモート ブランチ',
	'gitGraphOperations.upstream.none': 'なし',
	'gitGraphOperations.upstream.submit': 'アップストリームの設定',
	'gitGraphOperations.upstream.summary': 'プルとプッシュでは、このブランチを使います。',
	'gitGraphOperations.upstream.title': '{branch}のアップストリームを設定',
	'gitGraphOperations.web.title': 'Webで開く',
	'gitGraphOperations.word.detached': 'デタッチHEAD',
	'gitGraphOperations.word.rebase': 'リベース rebase',
	'gitGraphOperations.word.squash': 'スカッシュ squash',
	'gitGraphOperations.word.stash': 'stash',
} as const satisfies Readonly<Partial<Record<GitGraphOperationsMessageId, string>>>;
