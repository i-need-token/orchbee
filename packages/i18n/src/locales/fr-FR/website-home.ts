import type { WebsiteHomeMessageId } from '../en-US';

export const frFRWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Orchestrez tous vos agents. Un seul espace.',
	'website.home.metaDescription':
		'Lancez Claude Code, Codex, Antigravity CLI et 30 autres agents en même temps, et laissez-les s’orchestrer entre eux. Gratuit et open source.',
	'website.home.title': '<lead>Orchestrez tous vos agents.</lead> <rest>Un seul espace.</rest>',
	'website.home.lead':
		'Lancez <claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> et <more>30 autres agents</more> en même temps, et laissez-les s’orchestrer entre eux.',
	'website.home.starOnGitHub': 'Mettre une étoile sur GitHub',
	'website.home.star': 'Étoile',
	'website.home.install.lead':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) ; les versions macOS et Linux sont en préparation.',
	'website.home.install.releaseNotes': '{version} · Notes de version',
	'website.home.install.leadMacos':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) et macOS 13 ou version ultérieure ; les versions Linux sont en préparation.',
	'website.home.install.leadLinux':
		'Orchbee est en bêta. Il fonctionne aujourd’hui sous Windows (x86_64) et Linux (x86_64 et ARM64) ; les versions macOS sont en préparation.',
	'website.home.install.leadAll':
		'Orchbee est en bêta. Il fonctionne sous Windows (x86_64), macOS 13 ou version ultérieure et Linux (x86_64 et ARM64).',
	'website.home.install.source': 'Récupérez le code source et installez ses dépendances',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Nécessite Git, Node.js 22+, Corepack, Rust 1.97.0 et Zig 0.16.0.',
	'website.home.install.sourceStart': 'Lancez l’application de bureau',
	'website.home.install.sourceNote':
		'Les applications précompilées ne sont pas encore disponibles ; cette méthode compile à partir du code source.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
