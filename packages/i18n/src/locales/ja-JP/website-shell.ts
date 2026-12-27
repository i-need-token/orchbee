import type { WebsiteShellMessageId } from '../en-US';

export const jaJPWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'ページが見つかりません — Orchbee',
	'website.shell.notFound.title': 'ページが見つかりません。',
	'website.shell.notFound.body':
		'このアドレスには何もありません。ページが移動したか、アドレスが間違っている可能性があります。',
	'website.shell.notFound.home': 'ホームページに戻る',
	'website.shell.skip': '本文へスキップ',
	'website.shell.menu': 'メニュー',
	'website.shell.footerNavigation': 'プロジェクト',
	'website.shell.nav.download': 'ダウンロード',
	'website.shell.nav.install': 'インストール',
	'website.shell.language': '言語：{language}',
	'website.shell.languages': '言語',
	'website.shell.downloadForWindows': 'Windows版をダウンロード',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Orchbeeをダウンロード',
	'website.shell.download.handheld':
		'Orchbeeはコンピューターで動作します。ダウンロードするには、コンピューターでこのページを開いてください。',
	'website.shell.download.close': '閉じる',
	'website.shell.download.npm': 'npm（すべてのプラットフォーム、Node.js 22以降）',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOSとLinux',
	'website.shell.download.scriptCliWindows': 'Windows（PowerShellで実行）',
	'website.shell.download.releaseNotes': '{version} · リリース ノート',
	'website.shell.download.platform': 'プラットフォーム',
	'website.shell.download.recommended': '推奨',
	'website.shell.download.includes': 'ターミナル インターフェイスとCLIも含まれています。',
	'website.shell.download.unavailable':
		'{platform}版のOrchbeeはまだリリースされていません。現在開発中です。',
	'website.shell.download.commandLine': 'コマンド ライン',
	'website.shell.download.commandLineLead':
		'どのコマンドでも、ターミナル インターフェイスとCLIがインストールされます。',
	'website.shell.download.start':
		'その後、<code>orchbee</code>を実行するとターミナル インターフェイスが開きます。',
	'website.shell.getSource': 'ソースを入手',
	'website.shell.install.windows.title': 'Windowsデスクトップ アプリ',
	'website.shell.install.windows.detail':
		'現在のユーザーにのみインストールされるため、管理者権限は不要です。<code>orchbee</code>コマンドが<code>Path</code>に追加されます。',
	'website.shell.install.windows.note':
		'インストーラーはまだコード署名されていないため、Windows SmartScreenで確認を求められることがあります。',
	'website.shell.install.macos.title': 'macOSデスクトップ アプリ',
	'website.shell.install.macos.detail':
		'ディスク イメージを開き、Orchbeeを「アプリケーション」フォルダーにドラッグしてください。お使いのMacのチップに合ったものを選んでください。',
	'website.shell.install.downloadAppleSilicon': 'Appleシリコン版をダウンロード',
	'website.shell.install.downloadIntel': 'Intel Mac版をダウンロード',
	'website.shell.install.linux.title': 'Linuxデスクトップ アプリ',
	'website.shell.install.linux.detail':
		'AppImageに実行権限を付けて開くか、DebianまたはUbuntuに.debをインストールしてください。お使いのプロセッサに合ったものを選んでください。',
	'website.shell.install.downloadAppImageX64': 'x86_64 AppImageをダウンロード',
	'website.shell.install.downloadDebX64': 'x86_64 .debをダウンロード',
	'website.shell.install.downloadAppImageArm': 'ARM64 AppImageをダウンロード',
	'website.shell.install.downloadDebArm': 'ARM64 .debをダウンロード',
	'website.shell.copyCommand': 'コマンドをコピー',
	'website.shell.footer.name':
		'名前は<b>orch</b>estrator（オーケストレーター）と<b>bee</b>（ミツバチ）を組み合わせたもの。独立した働き手が、ひとつのチームとして連携する姿を表しています。',
	'website.shell.footer.releases': 'リリース',
	'website.shell.footer.license': 'ライセンス',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
