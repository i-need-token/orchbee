import type { WebsiteHomeMessageId } from '../en-US';

export const esESWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orquesta todos tus agentes. Un solo espacio.',
	'website.home.metaDescription':
		'Ejecuta Claude Code, Codex, Antigravity CLI y 30 más a la vez, y deja que se orquesten entre sí. Gratuito y de código abierto.',
	'website.home.title': '<lead>Orquesta todos tus agentes.</lead> <rest>Un solo espacio.</rest>',
	'website.home.lead':
		'Ejecuta <claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> y <more>30 más</more> a la vez, y deja que se orquesten entre sí.',
	'website.home.starOnGitHub': 'Dale una Star en GitHub',
	'website.home.star': 'Star',
	'website.home.install.lead':
		'Orchbee está en beta. Hoy funciona en Windows (x86_64); las versiones para macOS y Linux están en desarrollo.',
	'website.home.install.releaseNotes': '{version} · Notas de la versión',
	'website.home.install.leadMacos':
		'Orchbee está en beta. Hoy funciona en Windows (x86_64) y en macOS 13 o posterior; las versiones para Linux están en desarrollo.',
	'website.home.install.leadLinux':
		'Orchbee está en beta. Hoy funciona en Windows (x86_64) y en Linux (x86_64 y ARM64); las versiones para macOS están en desarrollo.',
	'website.home.install.leadAll':
		'Orchbee está en beta. Funciona en Windows (x86_64), macOS 13 o posterior y Linux (x86_64 y ARM64).',
	'website.home.install.source': 'Obtén el código fuente e instala sus dependencias',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Necesita Git, Node.js 22+, Corepack, Rust 1.97.0 y Zig 0.16.0.',
	'website.home.install.sourceStart': 'Inicia la aplicación de escritorio',
	'website.home.install.sourceNote':
		'Aún no hay aplicaciones precompiladas; esto compila desde el código fuente.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
