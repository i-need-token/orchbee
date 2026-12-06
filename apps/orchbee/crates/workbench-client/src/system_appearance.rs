//! The host's own light or dark appearance, which settles the outer terminal's appearance when its
//! default-color probe goes unanswered.

// module-layer: workflow

use crate::host_appearance::HostAppearance;

/// Uses only an implemented host appearance adapter after the terminal probe expires.
pub fn system_fallback() -> HostAppearance {
    #[cfg(windows)]
    {
        from_windows_apps_use_light_theme(orchbee_local_runtime::read_windows_apps_use_light_theme())
    }
    #[cfg(target_os = "macos")]
    {
        // A remote login's outer terminal shows another machine, which this Mac's setting does not
        // describe.
        from_macos_dark_appearance(
            (!crate::host_capabilities::unix::remote_login(|name| std::env::var_os(name)))
                .then(orchbee_local_runtime::read_macos_dark_appearance)
                .flatten(),
        )
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        HostAppearance::Unknown
    }
}

/// Maps the Windows current-user app-theme registry value; invalid or missing stays unknown.
#[cfg(any(windows, test))]
const fn from_windows_apps_use_light_theme(light: Option<bool>) -> HostAppearance {
    match light {
        Some(true) => HostAppearance::Light,
        Some(false) => HostAppearance::Dark,
        None => HostAppearance::Unknown,
    }
}

/// Maps the macOS appearance read; an unread appearance stays unknown.
#[cfg(target_os = "macos")]
const fn from_macos_dark_appearance(dark: Option<bool>) -> HostAppearance {
    match dark {
        Some(true) => HostAppearance::Dark,
        Some(false) => HostAppearance::Light,
        None => HostAppearance::Unknown,
    }
}

#[cfg(test)]
mod tests;
