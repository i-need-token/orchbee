import type { WebsiteShellMessageId } from '../en-US';

export const esESWebsiteShellMessages = {
	'website.shell.notFound.metaTitle': 'Página no encontrada — Orchbee',
	'website.shell.notFound.title': 'Página no encontrada.',
	'website.shell.notFound.body':
		'No hay nada en esta dirección. Puede que la página se haya movido o que la dirección esté mal escrita.',
	'website.shell.notFound.home': 'Volver a la página de inicio',
	'website.shell.skip': 'Saltar al contenido',
	'website.shell.menu': 'Menú',
	'website.shell.footerNavigation': 'Proyecto',
	'website.shell.nav.download': 'Descargar',
	'website.shell.nav.install': 'Instalar',
	'website.shell.language': 'Idioma: {language}',
	'website.shell.languages': 'Idiomas',
	'website.shell.downloadForWindows': 'Descargar para Windows',
	'website.shell.platform.windows': 'Windows',
	'website.shell.platform.macos': 'macOS',
	'website.shell.platform.linux': 'Linux',
	'website.shell.download.title': 'Descargar Orchbee',
	'website.shell.download.handheld':
		'Orchbee funciona en un ordenador. Abre esta página en tu ordenador para descargarlo.',
	'website.shell.download.close': 'Cerrar',
	'website.shell.download.npm': 'npm, en cualquier plataforma (Node.js 22 o posterior)',
	'website.shell.download.scriptCli': 'macOS',
	'website.shell.download.scriptCliLinux': 'Linux',
	'website.shell.download.scriptCliShared': 'macOS y Linux',
	'website.shell.download.scriptCliWindows': 'Windows, en PowerShell',
	'website.shell.download.releaseNotes': '{version} · Notas de la versión',
	'website.shell.download.platform': 'Plataforma',
	'website.shell.download.recommended': 'Recomendado',
	'website.shell.download.includes': 'Incluye la interfaz de terminal y la CLI.',
	'website.shell.download.unavailable':
		'Orchbee para {platform} aún no está disponible. Estamos trabajando en ello.',
	'website.shell.download.commandLine': 'Línea de comandos',
	'website.shell.download.commandLineLead':
		'Cada comando instala la interfaz de terminal y la CLI.',
	'website.shell.download.start':
		'Después, ejecuta <code>orchbee</code> para abrir la interfaz de terminal.',
	'website.shell.getSource': 'Obtener el código fuente',
	'website.shell.install.windows.title': 'Aplicación de escritorio para Windows',
	'website.shell.install.windows.detail':
		'Se instala solo para el usuario actual, sin necesidad de permisos de administrador. Añade el comando <code>orchbee</code> a tu <code>Path</code>.',
	'website.shell.install.windows.note':
		'El instalador aún no tiene firma de código, así que es posible que Windows SmartScreen te pida confirmación.',
	'website.shell.install.macos.title': 'Aplicación de escritorio para macOS',
	'website.shell.install.macos.detail':
		'Abre la imagen de disco y arrastra Orchbee a Aplicaciones. Elige la que corresponda al chip de tu Mac.',
	'website.shell.install.downloadAppleSilicon': 'Descargar para Apple silicon',
	'website.shell.install.downloadIntel': 'Descargar para Mac con Intel',
	'website.shell.install.linux.title': 'Aplicación de escritorio para Linux',
	'website.shell.install.linux.detail':
		'Haz ejecutable el AppImage y ábrelo, o instala el .deb en Debian o Ubuntu. Elige el que corresponda a tu procesador.',
	'website.shell.install.downloadAppImageX64': 'Descargar AppImage x86_64',
	'website.shell.install.downloadDebX64': 'Descargar .deb x86_64',
	'website.shell.install.downloadAppImageArm': 'Descargar AppImage ARM64',
	'website.shell.install.downloadDebArm': 'Descargar .deb ARM64',
	'website.shell.copyCommand': 'Copiar comando',
	'website.shell.footer.name':
		'El nombre combina <b>orch</b>estrator (orquestador) con <b>bee</b> (abeja): trabajadoras independientes que se coordinan como una sola.',
	'website.shell.footer.releases': 'Versiones',
	'website.shell.footer.license': 'Licencia',
} as const satisfies Readonly<Partial<Record<WebsiteShellMessageId, string>>>;
