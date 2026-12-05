//! The facts about its host that the UI reads, which the composition samples once.

// module-layer: values

use crate::environment_marker::MarkedEnvironment;
use crate::localization::Locale;
use std::ffi::OsString;

/// What the UI reads about its host: the language of this process's environment, which the System
/// language setting and generated Workspace names follow; this computer's home variables by name,
/// which `~` follows in a folder typed for a Workspace here; where this Client process stands, on a
/// host that keeps that folder in use while it does; and the environment of this build, none for a
/// release build, which About's Version row names. The default reports none, in English.
#[derive(Clone, Debug)]
pub(crate) struct HostFacts {
    pub(crate) locale: Locale,
    pub(crate) home_environment: Vec<(String, OsString)>,
    pub(crate) client_directory: Option<String>,
    pub(crate) environment: Option<MarkedEnvironment>,
}

impl Default for HostFacts {
    fn default() -> Self {
        Self {
            locale: Locale::EnUs,
            home_environment: Vec::new(),
            client_directory: None,
            environment: None,
        }
    }
}
