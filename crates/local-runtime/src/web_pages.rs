//! Whether this build offers web pages, the `workbench-web-pages` capability.

use crate::{EnvironmentKind, environment_kind};

/// Whether release builds offer web pages, true once every part of them ships. While it is false,
/// a release build's Clients and Server leave `workbench-web-pages` out of their `client-server`
/// handshakes, so its Clients read Sessions as builds without web pages do. The conformance corpora
/// that only the capability serves join the frozen fixtures with the change that sets it.
const IN_RELEASE_BUILDS: bool = false;

/// Whether this build offers `workbench-web-pages`. Development and test builds always do, so the
/// work toward web pages runs there; release builds do only once `IN_RELEASE_BUILDS` is set. It is
/// a constant expression, so a caller may decide at compile time.
pub const fn web_pages_live() -> bool {
    match environment_kind() {
        EnvironmentKind::Release => IN_RELEASE_BUILDS,
        EnvironmentKind::Development | EnvironmentKind::Test => true,
    }
}
