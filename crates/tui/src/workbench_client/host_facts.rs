//! The facts about its host that the UI reads, which the composition samples once.

// module-layer: values

use crate::environment_marker::MarkedEnvironment;
use crate::localization::Locale;
use orchbee_user_settings::local_clock::LocalClock;
use std::ffi::OsString;

/// What the UI reads about its host: the language of this process's environment, which the System
/// language setting and generated Workspace names follow; this computer's home variables by name,
/// which `~` follows in a folder typed for a Workspace here; where this Client process stands, on a
/// host that keeps that folder in use while it does; the environment of this build, none for a
/// release build, which About's Version row names; and the local date and minute at an instant in
/// Unix milliseconds, none where this computer cannot tell. The default reports none, in English.
#[derive(Clone, Debug)]
pub struct HostFacts {
    pub locale: Locale,
    pub home_environment: Vec<(String, OsString)>,
    pub client_directory: Option<String>,
    pub environment: Option<MarkedEnvironment>,
    pub local_clock: fn(u64) -> Option<LocalClock>,
}

impl Default for HostFacts {
    fn default() -> Self {
        Self {
            locale: Locale::EnUs,
            home_environment: Vec::new(),
            client_directory: None,
            environment: None,
            local_clock: |_| None,
        }
    }
}
