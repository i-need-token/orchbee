import type { FileExplorerMessageId } from '../en-US';

export const jaJPFileExplorerMessages = {
	'fileExplorer.actions.addToConversation': '会話に追加',
	'fileExplorer.actions.collapse': 'エクスプローラーのフォルダーを折りたたむ',
	'fileExplorer.actions.compareSelected': '選択項目の比較',
	'fileExplorer.actions.compareWithSelected': '選択項目と比較',
	'fileExplorer.actions.copy': 'コピー',
	'fileExplorer.actions.copyPath': 'パスのコピー',
	'fileExplorer.actions.copyRelativePath': '相対パスをコピー',
	'fileExplorer.actions.cut': '切り取り',
	'fileExplorer.actions.delete': '削除',
	'fileExplorer.actions.deletePermanently': '完全に削除',
	'fileExplorer.actions.download': 'ダウンロード…',
	'fileExplorer.actions.findInFolder': 'フォルダー内を検索…',
	'fileExplorer.actions.insertPaths': 'パスをターミナルに挿入',
	'fileExplorer.actions.newFile': '新しいファイル…',
	'fileExplorer.actions.newFolder': '新しいフォルダー…',
	'fileExplorer.actions.openContainingFolder': '含まれているフォルダーを開く',
	'fileExplorer.actions.openInTerminal': '統合ターミナルで開く',
	'fileExplorer.actions.openTimeline': 'タイムラインを開く',
	'fileExplorer.actions.openToSide': '横に開く',
	'fileExplorer.actions.openWith': 'アプリケーションを選択して開く…',
	'fileExplorer.actions.paste': '貼り付け',
	'fileExplorer.actions.redo': 'やり直し',
	'fileExplorer.actions.refresh': 'エクスプローラーを最新の情報に更新',
	'fileExplorer.actions.rename': '名前の変更…',
	'fileExplorer.actions.revealInOS':
		'{system, select, windows {ファイル エクスプローラーで表示} macos {Finderで表示} other {含まれているフォルダーを開く}}',
	'fileExplorer.actions.selectForCompare': '比較対象の選択',
	'fileExplorer.actions.undo': '元に戻す',
	'fileExplorer.copy.failed': '「{name}」をコピーできません（{reason}）',
	'fileExplorer.create.failed': '「{name}」を作成できません（{reason}）',
	'fileExplorer.create.retry': '再試行',
	'fileExplorer.decorations.containsEmphasizedItems': '強調表示された項目が含まれています',
	'fileExplorer.decorations.symbolicLink': 'シンボリック リンク',
	'fileExplorer.decorations.unknownType': '不明なファイルの種類',
	'fileExplorer.delete.confirm': '削除',
	'fileExplorer.delete.continue': '続行',
	'fileExplorer.delete.failed': '「{name}」を削除できません（{reason}）',
	'fileExplorer.delete.moveToTrash': '{os, select, windows {ごみ箱に移動} other {ゴミ箱に移動}}',
	'fileExplorer.delete.permanentlyQuestion':
		'{shape, select, mixed {次の{count}個のファイル/ディレクトリとその内容を完全に削除してもよろしいですか？} folders {次の{count}個のディレクトリとその内容を完全に削除してもよろしいですか？} files {次の{count}個のファイルを完全に削除してもよろしいですか？} folder {「{name}」とその内容を完全に削除してもよろしいですか？} other {「{name}」を完全に削除してもよろしいですか？}}',
	'fileExplorer.delete.question':
		'{shape, select, mixed {次の{count}個のファイル/ディレクトリとその内容を削除してもよろしいですか？} folders {次の{count}個のディレクトリとその内容を削除してもよろしいですか？} files {次の{count}個のファイルを削除してもよろしいですか？} folder {「{name}」とその内容を削除してもよろしいですか？} other {「{name}」を削除してもよろしいですか？}}',
	'fileExplorer.delete.readOnly':
		'{shape, select, several {読み取り専用に構成されているファイルを削除しようとしています。続行しますか？} folder {読み取り専用に構成されているフォルダー{name}を削除しようとしています。続行しますか？} other {読み取り専用に構成されているファイル{name}を削除しようとしています。続行しますか？}}',
	'fileExplorer.delete.readOnlyDetail': '続行すると、読み取り専用の保護が無視されます。',
	'fileExplorer.delete.restoreFromTrash':
		'{os, select, windows {{count, plural, =1 {このファイルはごみ箱から復元できます。} other {これらのファイルはごみ箱から復元できます。}}} other {{count, plural, =1 {このファイルはゴミ箱から復元できます。} other {これらのファイルはゴミ箱から復元できます。}}}}',
	'fileExplorer.delete.restoreWithUndo':
		'{count, plural, =1 {このファイルは [元に戻す] コマンドで復元できます。} other {これらのファイルは [元に戻す] コマンドで復元できます。}}',
	'fileExplorer.delete.retry': '再試行',
	'fileExplorer.delete.trashFailed':
		'{os, select, windows {ごみ箱を使用して削除できませんでした。代わりに完全に削除しますか？} other {ゴミ箱を使用して削除できませんでした。代わりに完全に削除しますか？}}',
	'fileExplorer.delete.trashFailedConfirm': '完全に削除',
	'fileExplorer.delete.unsaved':
		'{shape, select, several {未保存の変更があるファイルを削除しようとしています。続行しますか？} folder {{count, plural, =1 {1個のファイルに未保存の変更があるフォルダー{name}を削除しようとしています。続行しますか？} other {#個のファイルに未保存の変更があるフォルダー{name}を削除しようとしています。続行しますか？}}} other {未保存の変更がある{name}を削除しようとしています。続行しますか？}}',
	'fileExplorer.delete.unsavedDetail': '保存しないと、変更内容は失われます。',
	'fileExplorer.empty.noDirectory': 'ディレクトリが構成されていません。',
	'fileExplorer.download.confirm': 'ダウンロード',
	'fileExplorer.download.failed': '「{name}」をダウンロードできません（{reason}）',
	'fileExplorer.download.leftOut':
		'{count, plural, =1 {「{folder}」内の「{name}」はダウンロードされませんでした。} other {「{folder}」内の#個の項目（「{name}」など）はダウンロードされませんでした。}}',
	'fileExplorer.download.title': 'ダウンロード先の選択',
	'fileExplorer.find.folderMatches':
		'{count, plural, =1 {ディレクトリに1件の一致項目が含まれています} other {ディレクトリに#件の一致項目が含まれています}}',
	'fileExplorer.find.subset':
		'結果セットには、すべての一致項目の一部のみが含まれています。結果を絞り込むには、検索条件をより具体的にしてください。',
	'fileExplorer.folder.unreadable': 'フォルダー{name}を読み取れません（{reason}）',
	'fileExplorer.import.foldersConfirm':
		'{count, plural, =1 {フォルダーのコピー} other {フォルダーのコピー}}',
	'fileExplorer.import.foldersQuestion':
		'{count, plural, =1 {「{name}」をコピーしてもよろしいですか？} other {フォルダーをコピーしてもよろしいですか？}}',
	'fileExplorer.import.unreadable':
		'{count, plural, =1 {ドロップされたファイルにアクセスできなかったため、インポートできませんでした。} other {ドロップされたファイルの一部またはすべてにアクセスできなかったため、インポートできませんでした。}}',
	'fileExplorer.leave.confirm': '中断して続行',
	'fileExplorer.leave.inProgress': '「{label}」が進行中です。',
	'fileExplorer.leave.question': '操作を中断して続行しますか？',
	'fileExplorer.merge.confirm': 'マージ',
	'fileExplorer.merge.detail':
		'マージすると、フォルダーの内容が結合され、同じ名前のファイルは置き換えられます。この操作は元に戻せません。',
	'fileExplorer.merge.question':
		'{count, plural, =1 {「{name}」という名前のフォルダーは移動先のフォルダーに既に存在します。マージしますか、それとも置き換えますか？} other {次の#個のファイルまたはフォルダーは移動先のフォルダーに既に存在します。マージしますか、それとも置き換えますか？}}',
	'fileExplorer.move.confirm': '移動',
	'fileExplorer.move.failed': '「{name}」を移動できません（{reason}）',
	'fileExplorer.move.question':
		'{count, plural, =1 {「{name}」を「{folder}」に移動してもよろしいですか？} other {次の#個のファイルを「{folder}」に移動してもよろしいですか？}}',
	'fileExplorer.mutationFailure.busy': '別のプログラムで使用されています',
	'fileExplorer.mutationFailure.diskFull': 'ディスクがいっぱいです',
	'fileExplorer.mutationFailure.exists': '同じ名前のファイルまたはフォルダーが既に存在します',
	'fileExplorer.mutationFailure.expired': '必要なデータが保持されなくなりました',
	'fileExplorer.mutationFailure.intoItself': 'それ自体の上または中にコピーされることになります',
	'fileExplorer.mutationFailure.invalidName': '名前が無効です',
	'fileExplorer.mutationFailure.outsideScope': 'ここでOrchbeeが変更できるフォルダーの外にあります',
	'fileExplorer.mutationFailure.readOnly': '読み取り専用です',
	'fileExplorer.mutationFailure.replacesItsFolder':
		'自身を含むフォルダーを置き換えることになります',
	'fileExplorer.mutationFailure.timeout': 'マシンの応答に時間がかかりすぎました',
	'fileExplorer.mutationFailure.tooManyFiles': 'ファイルが多すぎます',
	'fileExplorer.mutationFailure.trash': 'ゴミ箱に移動できませんでした',
	'fileExplorer.name.empty': 'ファイルまたはフォルダーの名前を指定する必要があります。',
	'fileExplorer.name.exists':
		'ファイルまたはフォルダー<b>{name}</b>はこの場所に既に存在します。別の名前を選んでください。',
	'fileExplorer.name.invalid':
		'名前<b>{name}</b>はファイル名またはフォルダー名として無効です。別の名前を選んでください。',
	'fileExplorer.name.slash': 'ファイル名またはフォルダー名の先頭にスラッシュは使用できません。',
	'fileExplorer.name.whitespace':
		'ファイル名またはフォルダー名の先頭または末尾に空白が検出されました。',
	'fileExplorer.nameInput.label':
		'ファイル名を入力してください。Enterキーを押して確定するか、Escapeキーを押してキャンセルします。',
	'fileExplorer.paste.ancestor': '貼り付けるファイルは、貼り付け先フォルダーの先祖です',
	'fileExplorer.paste.confirm': '貼り付け',
	'fileExplorer.paste.failed': '「{name}」を貼り付けできません（{reason}）',
	'fileExplorer.paste.question':
		'{count, plural, =1 {「{name}」を貼り付けてもよろしいですか？} other {次の#個の項目を貼り付けてもよろしいですか？}}',
	'fileExplorer.progress.copying':
		'{shape, select, folders {{count}個のフォルダーをコピーしています} files {{count}個のファイルをコピーしています} other {{count}個のファイルとフォルダーをコピーしています}}',
	'fileExplorer.progress.downloading': '{name}をダウンロードしています',
	'fileExplorer.progress.importing':
		'{count, plural, =1 {{name}をコピーしています} other {#個のリソースをコピーしています}}',
	'fileExplorer.progress.label': 'フォルダーを読み込んでいます',
	'fileExplorer.progress.moving':
		'{shape, select, folders {{count}個のフォルダーを移動しています} files {{count}個のファイルを移動しています} other {{count}個のファイルとフォルダーを移動しています}}',
	'fileExplorer.progress.pasting':
		'{count, plural, =1 {{name}をコピーしています} other {#個のファイルをコピーしています}}',
	'fileExplorer.question.cancel': 'キャンセル',
	'fileExplorer.question.doNotAskAgain': '今後このメッセージを表示しない',
	'fileExplorer.question.irreversible': 'この操作は元に戻せません。',
	'fileExplorer.question.moreFiles':
		'{count, plural, =1 {…ほか1個のファイルは表示されていません} other {…ほか#個のファイルは表示されていません}}',
	'fileExplorer.readFailure.disconnected': 'マシンとの接続が切断されました',
	'fileExplorer.readFailure.failed': '予期しないエラーが発生しました',
	'fileExplorer.readFailure.notDirectory': 'フォルダーではありません',
	'fileExplorer.readFailure.notFound': '存在しません',
	'fileExplorer.readFailure.permissionDenied': 'アクセスが拒否されました',
	'fileExplorer.readFailure.timeout': 'フォルダーの応答に時間がかかりすぎました',
	'fileExplorer.readFailure.unavailable': 'このマシン上のファイルは使用できません',
	'fileExplorer.readFailure.unsupportedLocation': 'この種類の場所はサポートされていません',
	'fileExplorer.redo.failed': '「{label}」をやり直せません（{reason}）',
	'fileExplorer.rename.failed': '「{name}」の名前を変更できません（{reason}）',
	'fileExplorer.replace.confirm': '置換',
	'fileExplorer.replace.question':
		'{count, plural, =1 {「{name}」という名前のファイルまたはフォルダーは移動先のフォルダーに既に存在します。置き換えますか？} other {次の#個のファイルまたはフォルダーは移動先のフォルダーに既に存在します。置き換えますか？}}',
	'fileExplorer.root.unresolved': 'ワークスペース フォルダーを解決できません（{reason}）',
	'fileExplorer.running.download': '{name}のダウンロード',
	'fileExplorer.section.folders': 'フォルダー',
	'fileExplorer.section.label': 'エクスプローラー セクション: {name}',
	'fileExplorer.tree.label': 'ファイル エクスプローラー',
	'fileExplorer.undo.copy':
		'{shape, select, one {{name}をコピー} folders {{count}個のフォルダーをコピー} files {{count}個のファイルをコピー} other {{count}個のファイルとフォルダーをコピー}}',
	'fileExplorer.undo.create': '{name}を作成',
	'fileExplorer.undo.delete': '{count, plural, =1 {{name}を削除} other {#個のファイルを削除}}',
	'fileExplorer.undo.failed': '「{label}」を元に戻せません（{reason}）',
	'fileExplorer.undo.import':
		'{count, plural, =1 {{name}をインポート} other {#個のリソースをインポート}}',
	'fileExplorer.undo.move': '{count, plural, =1 {{name}を移動} other {#個のファイルを移動}}',
	'fileExplorer.undo.moveItems':
		'{shape, select, one {{name}を移動} folders {{count}個のフォルダーを移動} files {{count}個のファイルを移動} other {{count}個のファイルとフォルダーを移動}}',
	'fileExplorer.undo.no': 'いいえ',
	'fileExplorer.undo.paste':
		'{count, plural, =1 {{name}を貼り付け} other {#個のファイルを貼り付け}}',
	'fileExplorer.undo.question': '「{label}」を元に戻しますか？',
	'fileExplorer.undo.rename': '{from}の名前を{to}に変更',
	'fileExplorer.undo.yes': 'はい',
} as const satisfies Readonly<Partial<Record<FileExplorerMessageId, string>>>;
