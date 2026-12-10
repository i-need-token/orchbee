use super::session_path;
use std::{ffi::OsStr, path::Path};

const STORE: &str = "/home/a/.local/share/orchbee";

fn composed(inherited: Option<&str>, folder: &str, store_link: bool) -> Option<String> {
    session_path(inherited.map(OsStr::new), Path::new(folder), |commands| {
        store_link && commands == Path::new(STORE).join("bin")
    })
    .map(|value| value.into_string().unwrap())
}

#[test]
fn a_cohort_folder_outside_a_store_goes_last_once() {
    let folder = "/opt/orchbee/resources/cohort";
    assert_eq!(
        composed(Some("/usr/bin:/bin"), folder, false).as_deref(),
        Some("/usr/bin:/bin:/opt/orchbee/resources/cohort")
    );
    // A PATH that already names the folder, with or without a trailing separator, stays.
    assert_eq!(
        composed(Some(&format!("/usr/bin:{folder}")), folder, false),
        None
    );
    assert_eq!(
        composed(Some(&format!("{folder}/:/usr/bin")), folder, false),
        None
    );
}

#[test]
fn a_store_version_names_the_store_link_and_drops_every_version_folder() {
    let folder = format!("{STORE}/versions/1.3.0");
    let inherited = format!("/usr/bin:{STORE}/versions/1.2.0/:/bin");
    assert_eq!(
        composed(Some(&inherited), &folder, true).as_deref(),
        Some(format!("/usr/bin:/bin:{STORE}/bin").as_str())
    );
    // Before the store keeps its link the version folder goes last, and only the other versions go.
    let inherited = format!("{STORE}/versions/1.2.0:/usr/bin:{folder}");
    assert_eq!(
        composed(Some(&inherited), &folder, false).as_deref(),
        Some(format!("/usr/bin:{folder}").as_str())
    );
    // Another store's folders, and folders deeper in this one, stay.
    let inherited = format!("/opt/other/versions/1.2.0:{STORE}/versions/1.2.0/lib:{STORE}/bin");
    assert_eq!(composed(Some(&inherited), &folder, true), None);
}

#[test]
fn a_path_the_system_default_covers_or_no_entry_can_name_stays() {
    assert_eq!(composed(None, "/opt/orchbee", false), None);
    assert_eq!(composed(Some(""), "/opt/orchbee", false), None);
    assert_eq!(composed(Some("/usr/bin"), "relative/orchbee", false), None);
    assert_eq!(composed(Some("/usr/bin"), "/opt/a:b", false), None);
}
