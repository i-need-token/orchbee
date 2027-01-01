import {
	AGENT_YOLO_PROVIDERS,
	WorkbenchAgentStartProviderSchema,
	type AgentYoloProvider,
	type WorkbenchAgentStartProvider,
} from './agent-launch-settings';
import { worktreePathPatternRefusal } from './worktree-path-pattern';
import { WorktreeReferenceSchema } from './worktree-reference';

/**
 * The settings registry's key table, mirrored from `schemas/workbench/v1/setting-keys-v1.json`,
 * which the Rust registry generates. A unit test keeps the two equal; edit the registry and copy the
 * regenerated file here rather than editing this table by hand.
 *
 * @internal Exported for the equality test; consumers read keys through the helpers below.
 */
export const SETTING_KEY_TABLE = {
	contractVersion: 1,
	platforms: ['windows', 'macos', 'linux'],
	keys: [
		{
			path: 'general.language',
			type: 'choice',
			choices: [
				'system',
				'en-US',
				'zh-CN',
				'zh-TW',
				'ja-JP',
				'ko-KR',
				'de-DE',
				'es-ES',
				'fr-FR',
				'pt-BR',
				'pt-PT',
			],
			default: 'system',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'general',
			group: 'basics',
			page: true,
		},
		{
			path: 'appearance.mode',
			type: 'choice',
			choices: ['system', 'light', 'dark'],
			default: 'system',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'theme',
			page: true,
		},
		{
			path: 'appearance.light_theme',
			type: 'theme',
			maximumBytes: 64,
			default: 'orchbee-light',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'themes',
			group: 'light',
			page: true,
		},
		{
			path: 'appearance.dark_theme',
			type: 'theme',
			maximumBytes: 64,
			default: 'orchbee-dark',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'themes',
			group: 'dark',
			page: true,
		},
		{
			path: 'appearance.accent_color',
			type: 'auto-color',
			default: 'auto',
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'themes',
			group: 'accent',
			page: true,
		},
		{
			path: 'appearance.terminal_colors',
			type: 'choice',
			choices: ['theme', 'host', 'custom'],
			default: 'theme',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'tcolors',
			page: true,
		},
		{
			path: 'appearance.custom_foreground',
			type: 'color',
			default: '#141414',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'tcolors',
			page: true,
		},
		{
			path: 'appearance.custom_background',
			type: 'color',
			default: '#fcfcfc',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'tcolors',
			page: true,
		},
		{
			path: 'appearance.window_title',
			type: 'text',
			maximumBytes: 4096,
			default: '{hostname}: {workspace}',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'general',
			group: 'basics',
			page: false,
		},
		{
			path: 'appearance.sidebar.workspaces.rows',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: [['workspace'], ['location', 'git_status']],
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'sidebar',
			page: false,
		},
		{
			path: 'appearance.sidebar.workspaces.row_gap',
			type: 'integer',
			minimum: 0,
			maximum: 65535,
			step: 1,
			default: 0,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'appearance',
			group: 'sidebar',
			page: false,
		},
		{
			path: 'appearance.file_bar.position',
			type: 'choice',
			choices: ['right', 'left'],
			default: 'right',
			scope: 'server',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'placement',
			page: true,
		},
		{
			path: 'terminal.new_cwd',
			type: 'text',
			maximumBytes: 4096,
			default: null,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'new-terminals',
			category: 'general',
			group: 'basics',
			page: false,
		},
		{
			path: 'terminal.copy_on_select',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'terminal',
			group: 'input',
			page: true,
		},
		{
			path: 'terminal.open_links',
			type: 'choice',
			choices: ['orchbee', 'local-in-orchbee', 'system-browser'],
			default: 'orchbee',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'terminal',
			group: 'input',
			page: true,
		},
		{
			path: 'terminal.macos_option_as_alt',
			type: 'choice',
			choices: ['off', 'left', 'right', 'both'],
			default: 'off',
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'terminal',
			group: 'input',
			page: true,
		},
		{
			path: 'terminal.scrollback_bytes',
			type: 'integer',
			minimum: 0,
			maximum: 1000000000,
			step: 1,
			default: 10000000,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'output',
			page: true,
		},
		{
			path: 'terminal.confirm_close',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'terminal',
			group: 'panels',
			page: true,
		},
		{
			path: 'terminal.restore_after_restart',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'restart',
			category: 'terminal',
			group: 'restore',
			page: true,
		},
		{
			path: 'terminal.font_family',
			type: 'text',
			maximumBytes: 256,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: true,
		},
		{
			path: 'terminal.font_size',
			type: 'integer',
			minimum: 8,
			maximum: 48,
			step: 1,
			default: 13,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: true,
		},
		{
			path: 'terminal.font_weight',
			type: 'integer',
			minimum: 100,
			maximum: 900,
			step: 100,
			default: 400,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: false,
		},
		{
			path: 'terminal.font_weight_bold',
			type: 'integer',
			minimum: 100,
			maximum: 900,
			step: 100,
			default: 700,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: false,
		},
		{
			path: 'terminal.font_ligatures',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: false,
		},
		{
			path: 'terminal.padding',
			type: 'integer',
			minimum: 0,
			maximum: 32,
			step: 1,
			default: 0,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'text',
			page: false,
		},
		{
			path: 'terminal.background_opacity',
			type: 'integer',
			minimum: 10,
			maximum: 100,
			step: 1,
			default: 100,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'appearance',
			group: 'tcolors',
			page: false,
		},
		{
			path: 'terminal.default_profile.<platform>',
			type: 'text',
			maximumBytes: 128,
			default: 'system-default',
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].id',
			type: 'text',
			maximumBytes: 128,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].name',
			type: 'text',
			maximumBytes: 512,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].kind',
			type: 'choice',
			choices: ['system-shell', 'custom-executable'],
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].login',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].executable',
			type: 'text',
			maximumBytes: 32768,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'terminal.profiles.<platform>[].arguments',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: [],
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'new-terminals',
			category: 'terminal',
			group: 'profiles',
			page: true,
		},
		{
			path: 'worktrees.path',
			type: 'text',
			maximumBytes: 4096,
			default: '../{repo}-worktrees/{branch}',
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'location',
			page: true,
		},
		{
			path: 'worktrees.directory',
			type: 'path',
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'location',
			page: false,
		},
		{
			path: 'worktrees.base',
			type: 'text',
			maximumBytes: 1024,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'base',
			page: true,
		},
		{
			path: 'worktrees.repositories',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'repositories',
			page: true,
		},
		{
			path: 'worktrees.repositories[].root',
			type: 'path',
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'repositories',
			page: true,
		},
		{
			path: 'worktrees.repositories[].base',
			type: 'text',
			maximumBytes: 1024,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'repositories',
			page: true,
		},
		{
			path: 'worktrees.repositories[].path',
			type: 'text',
			maximumBytes: 4096,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'repositories',
			page: true,
		},
		{
			path: 'worktrees.repositories[].after_create',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'worktrees',
			group: 'repositories',
			page: true,
		},
		{
			path: 'notifications.agent_reminder',
			type: 'choice',
			choices: ['never', 'when-hidden'],
			default: 'never',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'when',
			page: true,
		},
		{
			path: 'notifications.completion_reminder',
			type: 'choice',
			choices: ['never', 'when-unfocused', 'always'],
			default: 'never',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'when',
			page: true,
		},
		{
			path: 'notifications.completion_minimum_seconds',
			type: 'integer',
			minimum: 1,
			maximum: 3600,
			step: 1,
			default: 5,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'when',
			page: false,
		},
		{
			path: 'notifications.sound',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'how',
			page: true,
		},
		{
			path: 'notifications.cli_delivery',
			type: 'choice',
			choices: ['off', 'orchbee', 'terminal', 'system'],
			default: 'off',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'how',
			page: false,
		},
		{
			path: 'notifications.delay_seconds',
			type: 'integer',
			minimum: 0,
			maximum: 3600,
			step: 1,
			default: 1,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'how',
			page: false,
		},
		{
			path: 'notifications.position',
			type: 'choice',
			choices: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
			default: 'bottom-right',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'how',
			page: false,
		},
		{
			path: 'notifications.sound_by_agent.*',
			type: 'choice',
			choices: ['default', 'on', 'off'],
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'notifications',
			group: 'how',
			page: false,
		},
		{
			path: 'keys.prefix',
			type: 'text',
			maximumBytes: 64,
			default: 'ctrl+b',
			scope: 'client',
			owner: 'device',
			clients: 'tui',
			effect: 'immediate',
			category: 'keyboard',
			group: 'prefix',
			page: true,
		},
		{
			path: 'keys.<action>',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'tui',
			effect: 'immediate',
			category: 'keyboard',
			group: 'prefix',
			page: true,
		},
		{
			path: 'keys.command',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].command',
			type: 'text',
			maximumBytes: 4096,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].type',
			type: 'choice',
			choices: ['shell', 'panel', 'popup', 'plugin-action'],
			default: 'shell',
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].key',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].description',
			type: 'text',
			maximumBytes: 512,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].width',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'keys.command[].height',
			type: 'structured',
			maximumEntries: 64,
			maximumBytes: 65536,
			default: null,
			scope: 'client',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'keyboard',
			group: 'commands',
			page: false,
		},
		{
			path: 'agents.launch.<agent>.arguments',
			type: 'text',
			maximumBytes: 2048,
			default: '',
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'new-terminals',
			category: 'agents',
			group: 'agent-launch',
			page: true,
		},
		{
			path: 'agents.launch.<yolo-agent>.yolo',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'new-terminals',
			category: 'agents',
			group: 'agent-launch',
			page: true,
		},
		{
			path: 'agents.auto_allow.claude',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'confirmations',
			page: true,
		},
		{
			path: 'agents.auto_allow.codex',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'confirmations',
			page: true,
		},
		{
			path: 'agents.auto_allow.gemini',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'confirmations',
			page: true,
		},
		{
			path: 'agents.auto_allow.opencode',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'confirmations',
			page: true,
		},
		{
			path: 'agents.auto_allow.offer',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'confirmations',
			page: false,
		},
		{
			path: 'agents.quota_resume.enabled',
			type: 'boolean',
			default: false,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'quota-resume',
			page: true,
		},
		{
			path: 'agents.quota_resume.prompt',
			type: 'text',
			maximumBytes: 1024,
			default: 'continue',
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'quota-resume',
			page: true,
		},
		{
			path: 'agents.plan_limits',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'plan-limits',
			page: true,
		},
		{
			path: 'agents.plan_limits_auto_refresh',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'plan-limits',
			page: true,
		},
		{
			path: 'agents.web_pages',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'session',
			clients: 'both',
			effect: 'immediate',
			category: 'agents',
			group: 'web-pages',
			page: true,
		},
		{
			path: 'explorer.confirm_delete',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.confirm_drag_and_drop',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.confirm_paste_native',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.auto_open_dropped_file',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.exclude_git_ignore',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.enable_undo',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'explorer.confirm_undo',
			type: 'choice',
			choices: ['verbose', 'default', 'light'],
			default: 'default',
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'explorer',
			page: true,
		},
		{
			path: 'git.open_repository_in_parent_folders',
			type: 'choice',
			choices: ['always', 'never', 'prompt'],
			default: 'prompt',
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.enable_smart_commit',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.suggest_smart_commit',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.confirm_sync',
			type: 'boolean',
			default: true,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.autofetch',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.ignore_limit_warning',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'git.ignore_missing_git_warning',
			type: 'boolean',
			default: false,
			scope: 'client',
			owner: 'device',
			clients: 'desktop',
			effect: 'immediate',
			category: 'file-bar',
			group: 'source-control',
			page: true,
		},
		{
			path: 'update.channel',
			type: 'choice',
			choices: ['stable', 'preview'],
			default: 'stable',
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'about',
			group: 'updates',
			page: false,
		},
		{
			path: 'update.automatic',
			type: 'boolean',
			default: true,
			scope: 'server',
			owner: 'device',
			clients: 'both',
			effect: 'immediate',
			category: 'about',
			group: 'updates',
			page: true,
		},
	],
} as const;

type SettingKeyDefinition = (typeof SETTING_KEY_TABLE)['keys'][number];
export type SettingsPlatform = (typeof SETTING_KEY_TABLE)['platforms'][number];
type ScalarDefinition = Exclude<SettingKeyDefinition, { readonly type: 'structured' }>;
/** A path that names an open set of keys, such as one per Agent or per action, lists no value. */
type OpenPath = `${string}*${string}` | `${string}[]${string}` | `${string}<action>${string}`;
type SettingsAgentId<Agent extends string> = Agent extends `${infer First}-${infer Rest}`
	? `${First}_${SettingsAgentId<Rest>}`
	: Agent;
type ConcretePath<Path extends string> = Path extends OpenPath
	? never
	: Path extends `${infer Head}<platform>${infer Tail}`
		? `${Head}${SettingsPlatform}${Tail}`
		: Path extends `${infer Head}<agent>${infer Tail}`
			? `${Head}${SettingsAgentId<WorkbenchAgentStartProvider>}${Tail}`
			: Path extends `${infer Head}<yolo-agent>${infer Tail}`
				? `${Head}${SettingsAgentId<AgentYoloProvider>}${Tail}`
				: Path;
type DefinitionValue<Definition> = Definition extends { readonly type: 'boolean' }
	? boolean
	: Definition extends { readonly type: 'integer' }
		? number
		: Definition extends { readonly type: 'choice'; readonly choices: readonly (infer Choice)[] }
			? Choice
			: string;
type DefinitionUnset<Definition> = Definition extends { readonly default: null } ? null : never;

/**
 * Every scalar key a settings snapshot lists, by concrete path, with the values it admits in the
 * file's spelling; null where the default is unset.
 */
export type SettingValues = {
	readonly [Definition in ScalarDefinition as ConcretePath<Definition['path']>]:
		| DefinitionValue<Definition>
		| DefinitionUnset<Definition>;
};
export type SettingKey = keyof SettingValues;

const MAXIMUM_PATH_BYTES = 4096;
const COLOR = /^#[\da-f]{6}$/iu;
const THEME_ID = /^[\da-z]+(?:-[\da-z]+)*$/u;
const utf8 = new TextEncoder();

const definitions = new Map<string, ScalarDefinition>();
for (const definition of SETTING_KEY_TABLE.keys) {
	if (definition.type === 'structured' || /\*|\[\]|<action>/u.test(definition.path)) continue;
	const path = definition.path;
	let paths: readonly string[] = [path];
	if (path.includes('<platform>')) {
		paths = SETTING_KEY_TABLE.platforms.map((platform) => path.replace('<platform>', platform));
	} else if (path.includes('<agent>')) {
		paths = WorkbenchAgentStartProviderSchema.options.map((agent) =>
			path.replace('<agent>', agent.replaceAll('-', '_')),
		);
	} else if (path.includes('<yolo-agent>')) {
		paths = AGENT_YOLO_PROVIDERS.map((agent) =>
			path.replace('<yolo-agent>', agent.replaceAll('-', '_')),
		);
	}
	for (const key of paths) definitions.set(key, definition);
}

type AgentArgumentsKey = Extract<SettingKey, `agents.launch.${string}.arguments`>;
type AgentYoloKey = Extract<SettingKey, `agents.launch.${string}.yolo`>;

function isAgentArgumentsKey(key: string): key is AgentArgumentsKey {
	return key.startsWith('agents.launch.') && key.endsWith('.arguments') && definitions.has(key);
}

function isAgentYoloKey(key: string): key is AgentYoloKey {
	return key.startsWith('agents.launch.') && key.endsWith('.yolo') && definitions.has(key);
}

export function agentArgumentsKey(provider: WorkbenchAgentStartProvider): AgentArgumentsKey {
	const key = `agents.launch.${provider.replaceAll('-', '_')}.arguments`;
	if (!isAgentArgumentsKey(key)) throw new Error(`The settings registry is missing ${key}.`);
	return key;
}

export function agentYoloKey(provider: AgentYoloProvider): AgentYoloKey {
	const key = `agents.launch.${provider.replaceAll('-', '_')}.yolo`;
	if (!isAgentYoloKey(key)) throw new Error(`The settings registry is missing ${key}.`);
	return key;
}

function text(value: unknown, maximumBytes: number): value is string {
	return (
		typeof value === 'string' &&
		!value.includes('\0') &&
		utf8.encode(value).byteLength <= maximumBytes
	);
}

function isSettingKey(path: string): path is SettingKey {
	return definitions.has(path);
}

/** Every scalar key, in table order, for the Web's in-memory settings in tests and the website demo. */
export const SETTING_KEYS: readonly SettingKey[] = [...definitions.keys()].filter(isSettingKey);

/**
 * Whether `value` is one that `key` admits by the table's type, bounds and choices. The Server's
 * registry still decides an edit; this keeps a Client from sending what it would refuse.
 */
function isSettingValue<Key extends SettingKey>(
	key: Key,
	value: unknown,
): value is SettingValues[Key] {
	const definition = definitions.get(key);
	if (definition === undefined) return false;
	if (value === null) return definition.default === null;
	switch (definition.type) {
		case 'boolean':
			return typeof value === 'boolean';
		case 'integer':
			return (
				typeof value === 'number' &&
				Number.isSafeInteger(value) &&
				value >= definition.minimum &&
				value <= definition.maximum &&
				(value - definition.minimum) % definition.step === 0
			);
		case 'choice':
			return definition.choices.some((choice) => choice === value);
		case 'color':
			return typeof value === 'string' && COLOR.test(value);
		case 'auto-color':
			return typeof value === 'string' && (value === 'auto' || COLOR.test(value));
		case 'theme':
			return text(value, definition.maximumBytes) && THEME_ID.test(value);
		case 'text':
			if (!text(value, definition.maximumBytes)) return false;
			if (key === 'worktrees.path') return worktreePathPatternRefusal(value) === null;
			if (key === 'worktrees.base') return WorktreeReferenceSchema.safeParse(value).success;
			return (
				key !== 'agents.quota_resume.prompt' ||
				(/\P{White_Space}/u.test(value) &&
					!/^\p{White_Space}*[/!]/u.test(value) &&
					!/[\p{Cc}\u2028\u2029]/u.test(value))
			);
		case 'path':
			return text(value, MAXIMUM_PATH_BYTES);
	}
}

/** Whether the quota resume prompt can be saved and typed as one line. */
export function isQuotaResumePrompt(value: string): boolean {
	return isSettingValue('agents.quota_resume.prompt', value);
}

/**
 * Whether the settings registry marks `key` for the settings page. A row for a key it does not mark
 * yet stays hidden until the key's feature ships.
 */
export function isSettingOnPage(key: SettingKey): boolean {
	return definitions.get(key)?.page === true;
}

/** The registry default of `key`; null where it is unset. */
export function settingDefault<Key extends SettingKey>(key: Key): SettingValues[Key] {
	const value = definitions.get(key)?.default ?? null;
	if (isSettingValue(key, value)) return value;
	throw new Error(`The setting key table gives ${key} no admissible default.`);
}

/** The value a snapshot lists for `key`, or its default when it lists none that the key admits. */
export function readSettingValue<Key extends SettingKey>(
	values: Readonly<Record<string, unknown>>,
	key: Key,
): SettingValues[Key] {
	const value = values[key];
	return isSettingValue(key, value) ? value : settingDefault(key);
}
