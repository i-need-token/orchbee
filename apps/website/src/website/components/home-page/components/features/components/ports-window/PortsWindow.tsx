import { processesPageMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import { Codicon } from '../../../../../codicon/Codicon';
import { DesktopPageToolbar } from '../../../../../desktop-page-toolbar/DesktopPageToolbar';
import { DesktopTabStrip } from '../../../../../desktop-tab-strip/DesktopTabStrip';
import { DesktopWindow } from '../../../../../desktop-window/DesktopWindow';
import { cueOf, present, stillOf, trackOf } from '../../../../../figure/figure-attributes';
import { Figure } from '../../../../../figure/Figure';
import { tellStory, type Changing, type Cue, type Flag } from '../../../../../figure/tellStory';
import { Pointer } from '../../../../../pointer/Pointer';
import styles from './PortsWindow.module.css';

/** The story of the ports: two Agents start servers, and the person finds one that has run for days in
 * a Workspace they had forgotten, and stops it. */
const STORY = tellStory(
	{ starts: 1300, startsAgain: 1500, goes: 1500, over: 700, press: 1100, stops: 100, gone: 800 },
	{ still: 'over', rest: 3000 },
);
const { at, cue, track } = STORY;

type Unit = 'day' | 'hour' | 'minute' | 'second';

/** How long a service has run: a time that stands, or the seconds since the story started it. */
type Age =
	| { readonly unit: Unit; readonly amount: number }
	| { readonly since: 'starts' | 'startsAgain' };

/** A service on a port: the program that holds the port, the terminal it runs in, by its Agent's product
 * and title or by its own title, and how long it has run. The person's pointer is on its row while
 * `under`, and it ends while `ending`. */
interface Service {
	readonly port: number;
	readonly program: string;
	readonly provider?: string;
	readonly terminal: string;
	readonly age: Age;
	readonly cue?: Cue;
	readonly under?: Flag;
	readonly rest?: Cue;
	readonly ending?: Cue;
}

/** A Workspace with the services that run in it. */
interface ServiceGroup {
	readonly workspace: string;
	readonly services: readonly Service[];
	readonly cue?: Cue;
}

/** `age` as the product's page writes it in the page language, on one line. */
function writtenAge(intl: IntlShape, age: Age): Changing<string> {
	const written = (amount: number, unit: Unit): string =>
		intl
			.formatNumber(amount, { style: 'unit', unit, unitDisplay: 'short' })
			.replaceAll(' ', '\u00A0');
	if ('unit' in age) return written(age.amount, age.unit);
	return track(
		written(0, 'second'),
		...Array.from({ length: 9 }, (_, second) => {
			const passed = second + 1;
			return [[age.since, passed * 1000], written(passed, 'second')] as const;
		}),
	);
}

const GROUPS: readonly ServiceGroup[] = [
	{
		workspace: 'passkeys',
		services: [
			{
				port: 5173,
				program: 'vite',
				provider: 'Antigravity CLI',
				terminal: 'Build the sign-in page',
				age: { unit: 'minute', amount: 6 },
			},
			{
				port: 4000,
				program: 'server.ts',
				provider: 'Codex',
				terminal: 'Write the passkey API',
				age: { since: 'starts' },
				cue: cue('starts'),
			},
		],
	},
	{
		workspace: 'search',
		services: [
			{
				port: 5174,
				program: 'vite',
				provider: 'Claude Code',
				terminal: 'Speed up search',
				age: { since: 'startsAgain' },
				cue: cue('startsAgain'),
			},
			{ port: 7700, program: 'meilisearch', terminal: 'zsh', age: { unit: 'hour', amount: 2 } },
		],
	},
	{
		workspace: 'old-checkout',
		cue: cue('start', 'gone'),
		services: [
			{
				port: 5175,
				program: 'vite',
				terminal: 'pnpm dev',
				age: { unit: 'day', amount: 3 },
				under: track('off', ['over', 'on'], [['stops', 200], 'off']),
				rest: cue('start', 'stops'),
				ending: cue('stops'),
			},
		],
	},
];

function ServiceRow({ service }: { service: Service }): ReactElement {
	const intl = useOrchbeeIntl();
	const { port, program, provider, terminal, cue: shows, under, rest, ending } = service;
	const age = writtenAge(intl, service.age);
	const drawing = provider === undefined ? undefined : AGENT_MARK_DRAWINGS.get(provider);
	return (
		<div
			className={styles['service']}
			data-active={present(under)}
			data-actives={trackOf(under)}
			data-place={under === undefined ? undefined : 'service'}
			data-cue={cueOf(shows)}
		>
			<span className={styles['port']}>{port}</span>
			<span className={styles['program']}>{program}</span>
			<span className={styles['terminal']}>
				{drawing === undefined ? (
					<Codicon name='terminal' />
				) : (
					<AgentMark drawing={drawing} current />
				)}
				<span className={styles['terminalName']}>{terminal}</span>
			</span>
			<span className={styles['end']} data-cut='' data-cue={cueOf(rest)}>
				<span className={styles['age']} data-clock={stillOf(age)} data-clocks={trackOf(age)} />
				{under === undefined ? null : (
					<span className={styles['actions']}>
						<span className={styles['action']}>
							<Codicon name='link-external' />
						</span>
						<span className={styles['action']}>
							<Codicon name='stop' />
							<span className={styles['pressed']} data-place='stop' />
						</span>
						<span className={styles['action']}>
							<Codicon name='ellipsis' />
						</span>
					</span>
				)}
			</span>
			{ending === undefined ? null : (
				<span className={styles['end']} data-cut='' data-cue={cueOf(ending)}>
					{intl.formatMessage(processesPageMessages.stopping)}
				</span>
			)}
		</div>
	);
}

/**
 * The desktop application with its Sidebar hidden on its page Ports & Processes, as narrow as whatever
 * holds it: the services that run in each Workspace's terminals, each with its port, its program, its
 * terminal and how long it has run. Its texts follow the page language. It is a picture labelled by
 * `label`.
 */
export function PortsWindow({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<Figure story={STORY}>
			<DesktopWindow
				label={label}
				size='fit'
				pointer={
					<Pointer
						places={track(
							'away',
							[['goes', -500], 'rest'],
							['goes', 'service'],
							[['over', 300], 'stop'],
							[['gone', 300], 'away'],
						)}
						presses={[at('press')]}
					/>
				}
			>
				<DesktopTabStrip
					tabs={[{ title: t(processesPageMessages.title), icon: 'plug' }]}
					sidebarHidden
					end='cut'
				/>
				<div className={styles['page']}>
					<DesktopPageToolbar
						choices={[
							{ label: t(processesPageMessages.categoryPorts) },
							{ label: t(processesPageMessages.categoryProcesses) },
						]}
						filter={t(processesPageMessages.filterPorts)}
					/>
					<div className={styles['list']}>
						{GROUPS.map(({ workspace, services, cue: shows }) => (
							<div key={workspace} data-cue={cueOf(shows)}>
								<div className={styles['group']}>
									<span className={styles['twistie']}>
										<Codicon name='chevron-down' />
									</span>
									{workspace}
								</div>
								{services.map((service) => (
									<ServiceRow service={service} key={service.port} />
								))}
							</div>
						))}
						<div className={styles['group']} data-quiet=''>
							<span className={styles['twistie']}>
								<Codicon name='chevron-right' />
							</span>
							{t(processesPageMessages.others)}
							<span className={styles['count']}>9</span>
						</div>
					</div>
				</div>
			</DesktopWindow>
		</Figure>
	);
}
