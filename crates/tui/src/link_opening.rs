//! Where a person's click on a web address in a terminal opens, as the Session's
//! `terminal.open_links` setting chooses: the Open Link box, which offers the page to Orchbee, or
//! the system browser. A remote terminal's local address always goes to the Open Link box, since
//! this computer's browser would reach this computer's address of that name, not the remote one.
// module-layer: values

use orchbee_workbench_protocol::{SettingPath, SettingScalar, SettingsSnapshot};
use std::net::{Ipv4Addr, Ipv6Addr};

/// The setting's key and the spelling of each of its choices.
pub const KEY: &str = "terminal.open_links";
const ORCHBEE: &str = "orchbee";
const LOCAL_IN_ORCHBEE: &str = "local-in-orchbee";
const SYSTEM_BROWSER: &str = "system-browser";

/// The choices of `terminal.open_links`.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum LinkOpening {
    /// Every web address opens in Orchbee; the default.
    #[default]
    Orchbee,
    /// Local addresses open in Orchbee and the others in the system browser.
    LocalInOrchbee,
    /// Every web address opens in the system browser.
    SystemBrowser,
}

impl LinkOpening {
    /// The choice `snapshot` holds, the default where it holds none this build knows.
    pub fn of(snapshot: &SettingsSnapshot) -> Self {
        let value = SettingPath::parse(KEY)
            .ok()
            .and_then(|key| snapshot.values.get(&key).cloned().flatten());
        match value {
            Some(SettingScalar::Text(text)) => Self::spelled(Some(&text)),
            _ => Self::Orchbee,
        }
    }

    /// The choice the setting's value `text` spells, the default for none this build knows.
    pub fn spelled(text: Option<&str>) -> Self {
        match text {
            Some(LOCAL_IN_ORCHBEE) => Self::LocalInOrchbee,
            Some(SYSTEM_BROWSER) => Self::SystemBrowser,
            _ => Self::Orchbee,
        }
    }

    /// How the setting's value spells this choice.
    pub const fn spelling(self) -> &'static str {
        match self {
            Self::Orchbee => ORCHBEE,
            Self::LocalInOrchbee => LOCAL_IN_ORCHBEE,
            Self::SystemBrowser => SYSTEM_BROWSER,
        }
    }

    /// Whether a click on `url` in a terminal opens it in Orchbee rather than the system browser,
    /// where `remote` says the terminal runs on another machine than this computer.
    pub fn in_orchbee(self, url: &str, remote: bool) -> bool {
        match self {
            Self::Orchbee => true,
            Self::LocalInOrchbee => local_address(url),
            Self::SystemBrowser => remote && local_address(url),
        }
    }
}

/// Whether `url` addresses the machine it is opened on, as VS Code counts it: `localhost` and the
/// names under it, `127.0.0.0/8`, `0.0.0.0`, `[::1]` and `[::]`, at any port.
pub fn local_address(url: &str) -> bool {
    let Some(rest) = url
        .strip_prefix("http://")
        .or_else(|| url.strip_prefix("https://"))
    else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or(rest);
    let host = authority
        .rsplit_once('@')
        .map_or(authority, |(_, host)| host);
    if let Some(literal) = host.strip_prefix('[') {
        return literal
            .split_once(']')
            .and_then(|(address, _)| address.parse::<Ipv6Addr>().ok())
            .is_some_and(|address| address.is_loopback() || address.is_unspecified());
    }
    let name = host
        .split_once(':')
        .map_or(host, |(name, _)| name)
        .to_ascii_lowercase();
    name == "localhost"
        || name.ends_with(".localhost")
        || name
            .parse::<Ipv4Addr>()
            .is_ok_and(|address| address.is_loopback() || address.is_unspecified())
}

#[cfg(test)]
mod tests;
