//! The build environment the sidebar marks (ORC-382): development or test, with the checkout a
//! checkout build came from. Release shows no marker. The Shell samples it once from the compiled
//! stem; pure UI traces carry none unless they set one.

// module-layer: values

/// A non-release environment, the only kind with a marker.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MarkedEnvironment {
    Development,
    Test,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct EnvironmentMarker {
    pub(crate) environment: MarkedEnvironment,
    /// The checkout directory's name, for a build whose stem carries that checkout's digest.
    pub(crate) checkout: Option<&'static str>,
}

impl EnvironmentMarker {
    pub const fn new(environment: MarkedEnvironment, checkout: Option<&'static str>) -> Self {
        Self {
            environment,
            checkout,
        }
    }
}
