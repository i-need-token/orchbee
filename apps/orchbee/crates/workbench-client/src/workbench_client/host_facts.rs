//! The facts about its host that the UI reads, which the composition samples once.

// module-layer: values

use crate::localization::Locale;
use std::ffi::OsString;

/// What the UI reads about its host: the language of this process's environment, which the System
/// language setting and generated Workspace names follow; this computer's home variables by name,
/// which `~` follows in a folder typed for a Workspace here; and where this Client process stands,
/// on a host that keeps that folder in use while it does. The default reports none, in English.
#[derive(Clone, Debug)]
pub(crate) struct HostFacts {
    pub(crate) locale: Locale,
    pub(crate) home_environment: Vec<(String, OsString)>,
    pub(crate) client_directory: Option<String>,
}

impl Default for HostFacts {
    fn default() -> Self {
        Self {
            locale: Locale::EnUs,
            home_environment: Vec::new(),
            client_directory: None,
        }
    }
}
