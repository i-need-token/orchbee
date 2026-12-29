import { terminalSettingsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import type * as React from 'react';

import type { UserSettingsControl } from '../../../user-settings';
import { useUserSettings } from '../../hooks/useUserSettings';
import type { TerminalSettingsSurfaceProps } from '../../types/terminal-settings-surface';
import { SettingsBanner } from '../settings-banner/SettingsBanner';

interface SettingsFileStatusProps {
	readonly control: UserSettingsControl;
	/** Whether the person dismissed the dismissible notice for this open page. */
	readonly dismissed?: boolean | undefined;
	readonly onDismiss?: (() => void) | undefined;
	/** Opens the file, at the place it cannot be read from; absent where the window opens no file. */
	readonly onOpen: TerminalSettingsSurfaceProps['onOpenSettingsFile'];
}

/**
 * One page notice about the settings file. A syntax error or an unreadable file names the file,
 * opens it, at the error's place where it has one, and stays while the page shows the last valid
 * values read-only; an unreachable settings service can be dismissed. A healthy file shows nothing.
 */
export function SettingsFileStatus({
	control,
	dismissed = false,
	onDismiss,
	onOpen,
}: SettingsFileStatusProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const { available, snapshot } = useUserSettings(control);
	const path = snapshot?.filePath ?? 'config.toml';
	const open = (place?: { readonly column: number; readonly line: number }): React.ReactNode =>
		onOpen === undefined ? undefined : (
			<Button size='sm' type='button' onClick={() => onOpen(place)}>
				{intl.formatMessage(terminalSettingsMessages.pageConfigFileOpen)}
			</Button>
		);
	switch (snapshot?.file.status) {
		case 'syntax-error':
			return (
				<SettingsBanner
					action={open({ column: snapshot.file.column, line: snapshot.file.line })}
					title={intl.formatMessage(terminalSettingsMessages.fileSyntaxError, {
						column: snapshot.file.column,
						line: snapshot.file.line,
						path,
					})}
				/>
			);
		case 'unreadable':
			return (
				<SettingsBanner
					action={open()}
					title={intl.formatMessage(terminalSettingsMessages.fileUnreadable, { path })}
				/>
			);
		default:
			return available || dismissed ? null : (
				<SettingsBanner
					title={intl.formatMessage(terminalSettingsMessages.sharedUnavailable)}
					onDismiss={onDismiss}
				/>
			);
	}
}
