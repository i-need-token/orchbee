import { processesPageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import { AgentMark } from '../../../../../agent-mark/AgentMark';
import { AGENT_MARK_DRAWINGS } from '../../../../../agent-mark/agent-mark-drawings';
import { DesktopCloseUp } from '../../../../../desktop-close-up/DesktopCloseUp';
import { DesktopPageToolbar } from '../../../../../desktop-page-toolbar/DesktopPageToolbar';
import { DesktopSheet } from '../../../../../desktop-sheet/DesktopSheet';
import {
	NavigationMark,
	type NavigationMarkColor,
} from '../../../../../navigation-mark/NavigationMark';
import { ProductIcon } from '../../../../../product-icon/ProductIcon';
import styles from './PortsPicture.module.css';

/** A service on a port: the program that holds the port, the terminal it runs in, by its Agent's product
 * and title or by its own title, and how long it has run. The person's pointer is on the row that is
 * `under` it. */
interface Service {
	readonly port: number;
	readonly program: string;
	readonly provider?: string;
	readonly terminal: string;
	readonly age: { readonly unit: 'day' | 'hour' | 'minute'; readonly amount: number };
	readonly under?: boolean;
}

/** A Workspace with the services that run in it. */
interface ServiceGroup {
	readonly workspace: string;
	readonly color: NavigationMarkColor;
	readonly services: readonly Service[];
}

const GROUPS: readonly ServiceGroup[] = [
	{
		workspace: 'passkeys',
		color: 'violet',
		services: [
			{
				port: 5173,
				program: 'vite',
				provider: 'Claude Code',
				terminal: 'Build the sign-in page',
				age: { unit: 'minute', amount: 6 },
			},
			{
				port: 4000,
				program: 'server.ts',
				provider: 'Codex',
				terminal: 'Write the passkey API',
				age: { unit: 'minute', amount: 2 },
			},
		],
	},
	{
		workspace: 'search',
		color: 'teal',
		services: [
			{
				port: 5174,
				program: 'vite',
				provider: 'Antigravity CLI',
				terminal: 'Speed up search',
				age: { unit: 'minute', amount: 48 },
			},
			{ port: 7700, program: 'meilisearch', terminal: 'zsh', age: { unit: 'hour', amount: 2 } },
		],
	},
	{
		workspace: 'old-checkout',
		color: 'purple',
		services: [
			{
				port: 5175,
				program: 'vite',
				terminal: 'pnpm dev',
				age: { unit: 'day', amount: 3 },
				under: true,
			},
		],
	},
];

function ServiceRow({
	service: { port, program, provider, terminal, age, under = false },
}: {
	service: Service;
}): ReactElement {
	const { formatNumber } = useOrchbeeIntl();
	const drawing = provider === undefined ? undefined : AGENT_MARK_DRAWINGS.get(provider);
	return (
		<div className={styles['service']} data-active={under ? '' : undefined}>
			<span className={styles['port']}>{port}</span>
			<span className={styles['program']}>{program}</span>
			<span className={styles['terminal']}>
				{drawing === undefined ? (
					<ProductIcon name='terminal' size='disclosure' />
				) : (
					<AgentMark drawing={drawing} />
				)}
				<span className={styles['terminalName']}>{terminal}</span>
			</span>
			{under ? (
				<span className={styles['end']}>
					<ProductIcon name='link-external' />
					<ProductIcon name='stop' />
					<ProductIcon name='ellipsis' />
				</span>
			) : (
				<span className={styles['end']}>
					{formatNumber(age.amount, { style: 'unit', unit: age.unit, unitDisplay: 'short' })}
				</span>
			)}
		</div>
	);
}

/** The application's page of ports: the services that run in each Workspace's terminals, each with its
 * port, its program, its terminal and how long it has run, and under the pointer a forgotten one with the
 * buttons that open and stop it. Its words follow the page language. It is a picture labelled by
 * `label`. */
export function PortsPicture({ label }: { label: string }): ReactElement {
	const { formatMessage: t } = useOrchbeeIntl();
	return (
		<DesktopCloseUp label={label}>
			<div className={styles['page']}>
				<DesktopSheet>
					<div className={styles['view']}>
						<DesktopPageToolbar
							choices={[
								{ label: t(processesPageMessages.categoryPorts) },
								{ label: t(processesPageMessages.categoryProcesses) },
							]}
							field={t(processesPageMessages.filterPorts)}
						/>
						{GROUPS.map(({ workspace, color, services }) => (
							<div className={styles['group']} key={workspace}>
								<div className={styles['heading']}>
									<ProductIcon name='chevron-down' size='disclosure' />
									<NavigationMark name={workspace} color={color} />
									{workspace}
								</div>
								{services.map((service) => (
									<ServiceRow service={service} key={service.port} />
								))}
							</div>
						))}
					</div>
				</DesktopSheet>
			</div>
		</DesktopCloseUp>
	);
}
