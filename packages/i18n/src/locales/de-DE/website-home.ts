import type { WebsiteHomeMessageId } from '../en-US';

export const deDEWebsiteHomeMessages = {
	'website.home.metaTitle': 'Orchbee — Alle Ihre Agenten orchestrieren. An einem Ort.',
	'website.home.metaDescription':
		'Führen Sie Claude Code, Codex, Antigravity CLI und 30 weitere gleichzeitig aus, und lassen Sie sie sich gegenseitig orchestrieren. Kostenlos und Open Source.',
	'website.home.title': '<lead>Alle Ihre Agenten orchestrieren.</lead> <rest>An einem Ort.</rest>',
	'website.home.lead':
		'Führen Sie <claude>Claude Code</claude>, <codex>Codex</codex>, <agy>Antigravity CLI</agy> und <more>30 weitere</more> gleichzeitig aus, und lassen Sie sie sich gegenseitig orchestrieren.',
	'website.home.starOnGitHub': 'Auf GitHub einen Stern geben',
	'website.home.star': 'Stern',
	'website.home.install.lead':
		'Orchbee ist in der Beta. Es läuft derzeit unter Windows (x86_64); Builds für macOS und Linux sind in Arbeit.',
	'website.home.install.releaseNotes': '{version} · Versionshinweise',
	'website.home.install.leadMacos':
		'Orchbee ist in der Beta. Es läuft derzeit unter Windows (x86_64) und macOS 13 oder neuer; Builds für Linux sind in Arbeit.',
	'website.home.install.leadLinux':
		'Orchbee ist in der Beta. Es läuft derzeit unter Windows (x86_64) und Linux (x86_64 und ARM64); Builds für macOS sind in Arbeit.',
	'website.home.install.leadAll':
		'Orchbee ist in der Beta. Es läuft unter Windows (x86_64), macOS 13 oder neuer und Linux (x86_64 und ARM64).',
	'website.home.install.source': 'Quellcode holen und Abhängigkeiten installieren',
	'website.home.install.sourceRequirements':
		'Windows (x86_64). Benötigt Git, Node.js 22+, Corepack, Rust 1.97.0 und Zig 0.16.0.',
	'website.home.install.sourceStart': 'Desktop-App starten',
	'website.home.install.sourceNote':
		'Vorgefertigte Apps gibt es noch nicht; hier wird aus dem Quellcode gebaut.',
} as const satisfies Readonly<Partial<Record<WebsiteHomeMessageId, string>>>;
