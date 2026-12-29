import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import * as React from 'react';

import { TERMINAL_SETTING_ENTRIES } from '../../constants/terminal-setting-entries';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { SettingsRow } from '../settings-row/SettingsRow';

interface ConfigFileRowProps {
	/** The settings file this Session reads, from its settings snapshot; null until one arrives. */
	readonly filePath: string | null;
	/** Opens the file in the window's own editor; absent where the window opens no file. */
	readonly onOpen: (() => void) | undefined;
	readonly query: string;
}

/**
 * The last card of a category whose remaining options live only in the configuration file. It
 * names the file the Session actually reads, and opens it, or copies its path where the window
 * opens no file.
 */
export function ConfigFileRow({ filePath, onOpen, query }: ConfigFileRowProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [copied, setCopied] = React.useState(false);
	const copy = (): void => {
		if (filePath === null) return;
		void navigator.clipboard.writeText(filePath).then(
			() => setCopied(true),
			() => setCopied(false),
		);
	};
	return (
		<SettingsGroup>
			<SettingsRow
				description={intl.formatMessage(terminalSettingsMessages.pageConfigFileDescription)}
				detail={filePath}
				query={query}
				setting={TERMINAL_SETTING_ENTRIES.configFile}
			>
				{onOpen === undefined ? (
					<Button
						disabled={filePath === null}
						size='sm'
						type='button'
						variant='outline'
						onClick={copy}
						onBlur={() => setCopied(false)}
					>
						{intl.formatMessage(
							copied
								? terminalSettingsMessages.pageConfigFileCopied
								: terminalSettingsMessages.pageConfigFileCopy,
						)}
					</Button>
				) : (
					<Button size='sm' type='button' variant='outline' onClick={() => onOpen()}>
						{intl.formatMessage(terminalSettingsMessages.pageConfigFileOpen)}
					</Button>
				)}
			</SettingsRow>
		</SettingsGroup>
	);
}
