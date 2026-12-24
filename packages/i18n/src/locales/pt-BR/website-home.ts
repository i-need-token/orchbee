import type { WebsiteHomeMessageId } from '../en-US';

export const ptBRWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orquestre todos os seus agentes. Em um só lugar.',
	'website.home.metaDescription':
		'Rode Claude Code, Codex, Antigravity CLI e mais de 30 outros ao mesmo tempo, e deixe que eles orquestrem uns aos outros. Gratuito e de código aberto.',
	'website.home.title':
		'<lead>Orquestre todos os seus agentes.</lead> <rest>Em um só lugar.</rest>',
	'website.home.lead':
		'Rode <claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> e <more>mais de 30 outros</more> ao mesmo tempo, e deixe que eles orquestrem uns aos outros.',
	'website.home.starOnGitHub': 'Dar uma estrela no GitHub',
	'website.home.star': 'Estrela',
	'website.home.install.lead':
		'O Orchbee está em beta. Hoje ele roda no Windows (x86_64); as versões para macOS e Linux estão em desenvolvimento.',
	'website.home.install.releaseNotes': '{version} · Notas da versão',
	'website.home.install.leadMacos':
		'O Orchbee está em beta. Hoje ele roda no Windows (x86_64) e no macOS 13 ou posterior; as versões para Linux estão em desenvolvimento.',
	'website.home.install.leadLinux':
		'O Orchbee está em beta. Hoje ele roda no Windows (x86_64) e no Linux (x86_64 e ARM64); as versões para macOS estão em desenvolvimento.',
	'website.home.install.leadAll':
		'O Orchbee está em beta. Ele roda no Windows (x86_64), no macOS 13 ou posterior e no Linux (x86_64 e ARM64).',
	'website.home.install.source': 'Obtenha o código-fonte e instale as dependências',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Requer Git, Node.js 22+, Corepack, Rust 1.97.0 e Zig 0.16.0.',
	'website.home.install.sourceStart': 'Inicie o app para desktop',
	'website.home.install.sourceNote':
		'Ainda não há apps pré-compilados; isto compila a partir do código-fonte.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
