use super::*;
use crate::{
    SessionCatalog as Catalog, SessionChangeFailure, SessionLabel, SessionName,
    durable_sessions::{Directory, Record},
};
use std::ffi::OsStr;

// A listing names the folders of `sessions/`, then reads each folder the names gave. A Session that
// a deletion removes between those two steps is no Session, so the listing skips it.
#[test]
fn a_session_removed_after_the_listing_named_it_is_skipped() {
    let base = Fixture::new();
    let local = Fixture::new();
    let root = local.root();
    let directory = Directory::create(&root).unwrap();
    let name = SessionName::parse("victim").unwrap();
    let runtime = base.0.canonicalize().unwrap().join(name.as_str());
    let record = Record::registered(&runtime, &name, [1; 16], &[], Default::default()).unwrap();
    directory.publish(name.as_str(), &record).unwrap();

    // Step one: the listing names the Session's folder.
    let listing = directory.listing().unwrap();
    assert!(listing.iter().any(|leaf| leaf == name.as_str()));
    // The deletion lands between the two steps.
    directory.remove(name.as_str()).unwrap();
    // Step two: the listing reads the folder it named, which is gone.
    assert!(
        directory
            .listed(OsStr::new(name.as_str()))
            .unwrap()
            .is_none()
    );

    let deadline = Instant::now() + Duration::from_secs(5);
    let entries = Catalog::list(&base.0, &root, deadline).unwrap();
    assert!(entries.iter().all(|entry| entry.name != name));
}

// `session create` makes a stopped Session that lists after those made before it, and a new display
// name keeps the rest of its record. A copy takes the source's Session settings and saved machines,
// which keep their IDs, and nothing else; `default`, while it reads `config.toml`, gives the Session
// keys there, and no copy takes a key of the computer, not even one an earlier release left in the
// source's file. A refused create writes nothing.
#[test]
fn created_sessions_list_in_order_and_a_copy_takes_only_settings_and_machines() {
    let base = Fixture::new();
    let local = Fixture::new();
    let root = local.root();
    let home = local.0.clone().into_os_string();
    let env = move |name: &str| (name == crate::data_root::HOME_VARIABLE).then(|| home.clone());
    let name = |text: &str| SessionName::parse(text).unwrap();
    let catalog = Catalog::try_lock(&base.0, &root).unwrap();
    let config = "[general]\nlanguage = \"zh-CN\"\n\n[appearance]\nmode = \"dark\"\n\n[agents]\nweb_pages = false\n";
    write_private(root.config_file(), config).unwrap();
    let machines = format!(
        r#"{{"version":{},"machines":[{{"id":"{}"}}]}}"#,
        crate::VersionedRecord::Machines.current_version(),
        "1".repeat(32)
    );
    let _pins = crate::data_root::create_state_directory(&root.state()).unwrap();
    write_private(root.state().join("machines.json"), &machines).unwrap();
    write_private(root.state().join("machine-spaces.json"), "{}").unwrap();

    let label = SessionLabel::parse("客户 work").unwrap();
    catalog
        .create(&name("work"), Some(&label), Some(&name("default")), &env)
        .unwrap();
    let work = root.sessions().join("work");
    let settings = fs::read_to_string(work.join("config.toml")).unwrap();
    assert_eq!(settings.trim(), "[agents]\nweb_pages = false");
    assert_eq!(fs::read_to_string(root.config_file()).unwrap(), config);
    assert_eq!(
        fs::read_to_string(work.join("machines.json")).unwrap(),
        machines
    );
    assert!(!work.join("machine-spaces.json").exists());
    assert!(!work.join("session.json").exists());
    for taken in ["WORK", "default"] {
        assert!(matches!(
            catalog.create(&name(taken), None, None, &env),
            Err(SessionChangeFailure::Exists)
        ));
    }
    assert!(matches!(
        catalog.create(&name("other"), None, Some(&name("nobody")), &env),
        Err(SessionChangeFailure::NotFound)
    ));
    assert!(!root.sessions().join("other").exists());

    // A source that holds nothing but the computer's keys leaves its copy with the defaults.
    fs::write(work.join("config.toml"), "[appearance]\nmode = \"dark\"\n").unwrap();
    catalog
        .create(&name("again"), None, Some(&name("work")), &env)
        .unwrap();
    assert!(!root.sessions().join("again").join("config.toml").exists());

    // A later millisecond, so the two creation times differ.
    std::thread::sleep(Duration::from_millis(5));
    catalog.create(&name("alpha"), None, None, &env).unwrap();
    let renamed = SessionLabel::parse("Client work").unwrap();
    assert!(catalog.set_label(&name("Work"), Some(&renamed)).unwrap());
    assert!(!catalog.set_label(&name("work"), Some(&renamed)).unwrap());
    assert!(matches!(
        catalog.set_label(&name("nobody"), Some(&renamed)),
        Err(SessionChangeFailure::NotFound)
    ));
    drop(catalog);

    let deadline = Instant::now() + Duration::from_secs(5);
    let entries = Catalog::list(&base.0, &root, deadline).unwrap();
    let listed: Vec<_> = entries
        .iter()
        .map(|entry| (entry.name.as_str(), entry.label.as_deref()))
        .collect();
    assert_eq!(
        listed,
        [
            ("default", None),
            ("work", Some("Client work")),
            ("again", None),
            ("alpha", None)
        ]
    );
}

// A writer that holds a Session folder for one step, such as the step that removes it, refuses the
// listing's pin of that folder for the step. The pin outlasts the hold: the writer lets go between
// the pin's first attempt and its second.
#[cfg(windows)]
#[test]
fn a_session_folder_pin_outlasts_a_writers_momentary_hold() {
    use std::os::windows::fs::OpenOptionsExt;
    const DELETE: u32 = 0x0001_0000;
    const BACKUP_SEMANTICS: u32 = 0x0200_0000;
    let local = Fixture::new();
    let folder = local.0.join("held");
    fs::create_dir(&folder).unwrap();
    let mut hold = Some(
        fs::OpenOptions::new()
            .access_mode(DELETE)
            .share_mode(7)
            .custom_flags(BACKUP_SEMANTICS)
            .open(&folder)
            .unwrap(),
    );
    let mut attempts = 0;
    let pins = crate::private_filesystem::outlast_open(|| {
        attempts += 1;
        if attempts == 2 {
            hold.take();
        }
        crate::private_filesystem::open_tree(&folder)
    })
    .unwrap();
    assert_eq!(attempts, 2);
    drop(pins);
}
