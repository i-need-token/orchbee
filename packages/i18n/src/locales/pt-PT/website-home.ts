import type { WebsiteHomeMessageId } from '../en-US';

export const ptPTWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Todos os agentes orquestrados. Um só espaço.',
	'website.home.metaDescription':
		'Claude Code, Codex, Antigravity CLI e mais 30 a correr em simultâneo e a orquestrarem-se uns aos outros. Gratuito e de código aberto.',
	'website.home.title': '<lead>Todos os agentes orquestrados.</lead> <rest>Um só espaço.</rest>',
	'website.home.lead':
		'<claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> e <more>mais 30</more> a correr em simultâneo e a orquestrarem-se uns aos outros.',
	'website.home.starOnGitHub': 'Estrela no GitHub',
	'website.home.star': 'Estrela',
	'website.home.install.lead':
		'O Orchbee está em beta. Já funciona em Windows (x86_64); as versões para macOS e Linux estão em desenvolvimento.',
	'website.home.install.releaseNotes': '{version} · Notas de versão',
	'website.home.install.leadMacos':
		'O Orchbee está em beta. Já funciona em Windows (x86_64) e macOS 13 ou posterior; as versões para Linux estão em desenvolvimento.',
	'website.home.install.leadLinux':
		'O Orchbee está em beta. Já funciona em Windows (x86_64) e Linux (x86_64 e ARM64); as versões para macOS estão em desenvolvimento.',
	'website.home.install.leadAll':
		'O Orchbee está em beta. Funciona em Windows (x86_64), macOS 13 ou posterior e Linux (x86_64 e ARM64).',
	'website.home.install.source': 'Obter o código-fonte e instalar as dependências',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Requer Git, Node.js 22+, Corepack, Rust 1.97.0 e Zig 0.16.0.',
	'website.home.install.sourceStart': 'Iniciar a aplicação de ambiente de trabalho',
	'website.home.install.sourceNote':
		'Ainda não há aplicações pré-compiladas; isto compila a partir do código-fonte.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
