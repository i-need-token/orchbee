import { useOrchbeeIntl, websiteHomeMessages as messages } from '@orchbee/i18n';
import { orchbeeTerminalColorTheme } from '@orchbee/terminal';
import type { ReactElement, ReactNode } from 'react';

import { DesktopFileBar, type DesktopChange } from '../../../desktop-file-bar/DesktopFileBar';
import { DesktopSidebar } from '../../../desktop-sidebar/DesktopSidebar';
import { DesktopTray } from '../../../desktop-tray/DesktopTray';
import { agentList } from '../../../session-scene/session';
import { ShellWindow } from '../../../shell-window/ShellWindow';
import { bold as boldText, textRow } from '../../../terminal-text/terminal-row';
import { terminalThemeData } from '../../../terminal-text/terminalThemeData';
import type { TuiSidebarWorkspace } from '../../../tui-sidebar/TuiSidebar';
import { MachinePanels } from './components/machine-panels/MachinePanels';
import { OrchestrationWindow } from './components/orchestration-window/OrchestrationWindow';
import { SessionInterface } from './components/session-interface/SessionInterface';
import { FEATURED_AGENTS, RECOGNIZED_AGENTS } from './recognized-agents';
import styles from './Features.module.css';

// A card's lead, in bold before the rest of its words.
const bold = (chunks: readonly ReactNode[]): ReactNode => <strong>{chunks}</strong>;

// The port the demo above tells, as the Sidebar shows it partway: the three leads at work, one of
// them waiting for the person, one done. Titles are the Agents' own words, English on every page.
const WORKSPACES: readonly TuiSidebarWorkspace[] = [
	{
		name: 'tolva',
		branch: 'main',
		agents: [
			{
				title: 'Port the runtime to Rust',
				provider: 'Claude Code',
				state: 'working',
				unread: false,
			},
		],
	},
	{
		name: 'port-rust',
		branch: 'port/rust',
		selected: true,
		ahead: 3,
		agents: [
			{ title: 'Port part A', provider: 'OpenCode', state: 'working', unread: false },
			{ title: 'Port part B', provider: 'Codex', state: 'attention', unread: true },
			{ title: 'Port part C', provider: 'Antigravity CLI', state: 'done', unread: true },
		],
	},
];

// What `orchbee agent list` prints for the same Session, in the terminal's own English.
const SHELL_ROWS = [
	textRow('PS C:\\code\\tolva> ', boldText('orchbee agent list')),
	...agentList([
		{ handle: '@panel:0x2a', agent: 'claude-code', state: 'working', cwd: 'C:\\code\\tolva' },
		{ handle: '@panel:0x41', agent: 'opencode', state: 'working', cwd: 'C:\\code\\port-rust' },
		{ handle: '@panel:0x4c', agent: 'codex', state: 'attention', cwd: 'C:\\code\\port-rust' },
		{ handle: '@panel:0x57', agent: 'antigravity', state: 'done', cwd: 'C:\\code\\port-rust' },
	]),
	textRow('PS C:\\code\\tolva> '),
];

// What the port changed, as Source Control lists it: each module's new crate, the Zig it forwards
// from, and the allocator the crates share.
const CHANGES: readonly DesktopChange[] = [
	{ name: 'lib.rs', folder: 'crates/http/src', status: 'untracked' },
	{ name: 'lib.rs', folder: 'crates/http2/src', status: 'untracked' },
	{ name: 'lib.rs', folder: 'crates/fetch/src', status: 'untracked' },
	{ name: 'alloc.rs', folder: 'crates/bridge/src', status: 'modified' },
	{ name: 'server.zig', folder: 'src/http', status: 'modified' },
	{ name: 'session.zig', folder: 'src/http2', status: 'modified' },
	{ name: 'fetch.zig', folder: 'src/fetch', status: 'modified' },
];

// The drawn terminals take the product's light look, as the page around them does.
const LIGHT = terminalThemeData(orchbeeTerminalColorTheme('light'));

const FEATURED = new Set(FEATURED_AGENTS);

// Under the story, one card per thing Orchbee does, each with its words over a cropped piece of the
// product, orchestration first and wide: Claude Code and the leads it started; the Sidebar with
// each Agent's state; on a dark card, the corner of the desktop where Orchbee waits after its
// window closes; Source Control in the File Bar; the same Session in the terminal interface;
// terminals on two other computers; the command line listing every Agent, on the other dark card;
// and the Agent CLIs Orchbee recognizes, by name. Pieces with terminals carry the light terminal
// theme, which the page's script applies. A card leans a little toward the pointer over it, and its
// piece slides to meet it.
export function Features(): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<section className={styles['features']} aria-label={t(messages.featuresLabel)}>
			<article className={styles['card']} data-wide='' data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresOrchestration, { b: bold })}</p>
				<div className={styles['piece']}>
					<div className={styles['desk']}>
						<OrchestrationWindow label={t(messages.featuresOrchestrationWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<article className={styles['card']} data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresStates, { b: bold })}</p>
				<div className={styles['piece']}>
					<div
						className={styles['app']}
						data-theme='light'
						role='img'
						aria-label={t(messages.featuresStatesWindow)}
					>
						<DesktopSidebar project='tolva' workspaces={WORKSPACES} />
					</div>
				</div>
			</article>
			<article className={styles['card']} data-dark='' data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresBackground, { b: bold })}</p>
				<div
					className={styles['corner']}
					role='img'
					aria-label={t(messages.featuresBackgroundWindow)}
				>
					<DesktopTray />
				</div>
			</article>
			<article className={styles['card']} data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresReview, { b: bold })}</p>
				<div className={styles['piece']}>
					<div
						className={styles['fileBar']}
						data-theme='light'
						role='img'
						aria-label={t(messages.featuresReviewWindow)}
					>
						<DesktopFileBar branch='port/rust' changes={CHANGES} />
					</div>
				</div>
			</article>
			<article className={styles['card']} data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresSession, { b: bold })}</p>
				<div className={styles['piece']}>
					<div className={styles['tui']}>
						<SessionInterface
							label={t(messages.featuresSessionWindow)}
							theme={LIGHT}
							workspaces={WORKSPACES}
						/>
					</div>
				</div>
			</article>
			<article className={styles['card']} data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresMachines, { b: bold })}</p>
				<div className={styles['piece']}>
					<div className={styles['machines']}>
						<MachinePanels label={t(messages.featuresMachinesWindow)} theme={LIGHT} />
					</div>
				</div>
			</article>
			<article className={styles['card']} data-dark='' data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresCommandLine, { b: bold })}</p>
				<div className={styles['piece']}>
					<div className={styles['shell']}>
						<ShellWindow
							label={t(messages.featuresCommandLineWindow)}
							size='full'
							rows={SHELL_ROWS}
						/>
					</div>
				</div>
			</article>
			<article className={styles['card']} data-feature-card=''>
				<p className={styles['words']}>{t(messages.featuresAgents, { b: bold })}</p>
				<div className={styles['piece']}>
					<ul className={styles['names']} aria-label={t(messages.featuresAgentsList)}>
						{RECOGNIZED_AGENTS.map((name) => (
							<li
								className={styles['name']}
								data-featured={FEATURED.has(name) ? '' : undefined}
								key={name.id}
							>
								{t(name)}
							</li>
						))}
					</ul>
				</div>
			</article>
		</section>
	);
}
