import type { WebsiteHomeMessageId } from '../en-US';

export const jaJPWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — すべてのエージェントを、ひとつの場所で指揮する。',
	'website.home.metaDescription':
		'Claude Code、Codex、Antigravity CLIなど30種類以上のエージェントを同時に実行し、エージェント同士で互いを指揮させられます。無料のオープンソースです。',
	'website.home.title':
		'<lead>すべてのエージェントを指揮する。</lead><rest>ひとつの場所で。</rest>',
	'website.home.lead':
		'<claude>Claude Code</claude>、<codex>Codex</codex>、<agy>Antigravity CLI</agy>など<more>30種類以上</more>のエージェントを同時に実行し、エージェント同士で互いを指揮させられます。',
	'website.home.starOnGitHub': 'GitHubでStarする',
	'website.home.star': 'Star',
	'website.home.install.lead':
		'Orchbeeはベータ版です。現在はWindows（x86_64）で動作します。macOS版とLinux版は開発中です。',
	'website.home.install.releaseNotes': '{version} · リリース ノート',
	'website.home.install.leadMacos':
		'Orchbeeはベータ版です。現在はWindows（x86_64）とmacOS 13以降で動作します。Linux版は開発中です。',
	'website.home.install.leadLinux':
		'Orchbeeはベータ版です。現在はWindows（x86_64）とLinux（x86_64およびARM64）で動作します。macOS版は開発中です。',
	'website.home.install.leadAll':
		'Orchbeeはベータ版です。Windows（x86_64）、macOS 13以降、Linux（x86_64およびARM64）で動作します。',
	'website.home.install.source': 'ソースを入手して依存関係をインストール',
	'website.home.install.sourceRequirements':
		'Windows（x86_64）。Git、Node.js 22以降、Corepack、Rust 1.97.0、Zig 0.16.0が必要です。',
	'website.home.install.sourceStart': 'デスクトップ アプリを起動',
	'website.home.install.sourceNote':
		'ビルド済みのアプリはまだ提供されていません。ここではソースからビルドします。',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
