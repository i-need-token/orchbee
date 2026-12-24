//! Whether this build offers web pages, the `workbench-web-pages` capability.

use crate::{EnvironmentKind, environment_kind};

/// Whether release builds offer web pages: true from 0.1.0-beta.36 on. While it is false, a release
/// build's Clients and Server leave `workbench-web-pages` out of their `client-server` handshakes,
/// so its Clients read Sessions as builds without web pages do, and its machine hub, the hub's
/// clients and its remote helpers leave `tcp` out of their `machine-hub` and `machine-link`
/// handshakes, so no page's connection crosses a Machine.
const IN_RELEASE_BUILDS: bool = true;

/// Whether this build offers `workbench-web-pages`. Development and test builds always do; release
/// builds do while `IN_RELEASE_BUILDS` is set. It is a constant expression, so a caller may decide
/// at compile time.
pub const fn web_pages_live() -> bool {
    match environment_kind() {
        EnvironmentKind::Release => IN_RELEASE_BUILDS,
        EnvironmentKind::Development | EnvironmentKind::Test => true,
    }
}
