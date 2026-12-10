//! A Debian package's window beside the store, on Linux. The package keeps the version it installed
//! in `/opt/<stem>`, and the store's menu entry, once the store has a window, shadows the package's
//! own under the same file name, so after a package upgrade nothing starts the package's window
//! again. A window start notices it instead and hands the store the package's own install.
use super::{CohortArtifact, read_standing, spawn_install, store_root};
use std::{cmp::Ordering, fs::File, io::Read, path::Path};

/// The bound of a window list, as its reader takes it.
const LIST_LIMIT: u64 = 1024 * 1024;

/// Runs the Debian package's own `install --no-path --format json` in the background when
/// `/opt/<stem>` holds a version above the store's active one that the store neither holds after a
/// fallback nor keeps after a person's downgrade, and `window`, this Client's, is not the package's.
/// That install stores the package's runtime and its window, so the store's menu entry starts the
/// package's version from then on.
pub(super) fn install_if_newer(window: &Path) {
    let package = Path::new("/opt").join(orchbee_local_runtime::environment_stem());
    if window == package {
        return;
    }
    let Some(version) = list_version(&package) else {
        return;
    };
    let Ok(root) = store_root() else {
        return;
    };
    let Ok(Some(standing)) = read_standing(&root) else {
        return;
    };
    let compare = orchbee_local_runtime::compare_product_versions;
    let above = |than: &str| compare(&version, than) == Ordering::Greater;
    if !above(&standing.active.version)
        || standing.held.contains(&version)
        || standing.left.as_deref().is_some_and(|left| !above(left))
    {
        return;
    }
    let client = package
        .join("resources")
        .join("cohort")
        .join(CohortArtifact::Client.file_name());
    if client.is_file() {
        spawn_install(super::install_command(&client, true));
    }
}

/// The `version` of the package window's list `desktop-files.json`; none when it is missing,
/// larger than a list may be, or names no version.
fn list_version(package: &Path) -> Option<String> {
    let mut bytes = Vec::new();
    File::open(package.join("desktop-files.json"))
        .ok()?
        .take(LIST_LIMIT + 1)
        .read_to_end(&mut bytes)
        .ok()?;
    if u64::try_from(bytes.len()).ok()? > LIST_LIMIT {
        return None;
    }
    let list = serde_json::from_slice::<serde_json::Value>(&bytes).ok()?;
    list.get("version")?.as_str().map(str::to_owned)
}
