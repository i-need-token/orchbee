import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';

/** The command that names the Session's own file, which the settings snapshot does not name. */
const SESSION_FILE_COMMAND = 'orchbee config check';

interface ConfigFileRowProps {
	/** The computer's settings file, from the Session's settings snapshot; null until one arrives. */
	readonly filePath: string | null;
	/** Whether the options are in the Session's own file and not the computer's. */
	readonly ofSession?: boolean | undefined;
	readonly query: string;
}

/**
 * The last card of a category whose remaining options live only in a configuration file. For the
 * computer's it names the file that is in effect and copies that path, and for the Session's own
 * the command that names it; it never opens the file.
 */
export function ConfigFileRow({
	filePath,
	ofSession = false,
	query,
}: ConfigFileRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [copied, setCopied] = React.useState(false);
	const place = ofSession ? SESSION_FILE_COMMAND : filePath;
	const copy = (): void => {
		if (place === null) return;
		void navigator.clipboard.writeText(place).then(
			() => setCopied(true),
			() => setCopied(false),
		);
	};
	const copyLabel = ofSession
		? terminalSettingsMessages.pageSessionConfigFileCopy
		: terminalSettingsMessages.pageConfigFileCopy;
	return (
		<SettingsGroup>
			<SettingsRow
				description={
					ofSession
						? intl.formatMessage(terminalSettingsMessages.pageSessionConfigFileDescription)
						: undefined
				}
				detail={place}
				query={query}
				setting={
					ofSession
						? TERMINAL_SETTING_ENTRIES.sessionConfigFile
						: TERMINAL_SETTING_ENTRIES.configFile
				}
			>
				<Button
					disabled={place === null}
					size='sm'
					type='button'
					variant='outline'
					onClick={copy}
					onBlur={() => setCopied(false)}
				>
					{intl.formatMessage(copied ? terminalSettingsMessages.pageConfigFileCopied : copyLabel)}
				</Button>
			</SettingsRow>
		</SettingsGroup>
	);
}
