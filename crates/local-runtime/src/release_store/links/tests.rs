//! The link rule over a scratch home: the command link counts as the store's only when it names a
//! version's Client below that store, nothing else at its name is ever replaced, a staged link
//! changes nothing until it is committed, and no name ever stands empty.
use super::*;

fn scratch(tag: &str) -> PathBuf {
    let directory = std::env::temp_dir().join(format!(
        "olr-store-links-{}-{tag}-{}",
        std::process::id(),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    ));
    fs::create_dir(&directory).expect("create scratch home");
    directory
}

/// Stages and commits `link` naming `target`.
fn place(link: &Path, target: &Path) {
    if let Some(staged) = StagedLink::stage(link, target).unwrap() {
        staged.commit().unwrap();
    }
}

#[test]
fn the_command_link_is_the_stores_only_when_it_names_one_of_its_clients() {
    let home = scratch("rule");
    let root = home.join("store");
    let link = command_link(Some(home.as_os_str())).expect("absolute home");
    let first = version_client(&root, "1.0.0");
    let second = version_client(&root, "1.1.0");
    assert_eq!(
        command_link_occupant(&link, &root).unwrap(),
        LinkOccupant::Absent
    );

    // A staged link changes nothing a reader sees until it is committed, and a dropped one leaves
    // nothing behind.
    drop(StagedLink::stage(&link, &first).unwrap());
    assert_eq!(
        command_link_occupant(&link, &root).unwrap(),
        LinkOccupant::Absent
    );
    let staged = StagedLink::stage(&link, &first).unwrap().unwrap();
    assert_eq!(
        command_link_occupant(&link, &root).unwrap(),
        LinkOccupant::Absent
    );
    staged.commit().unwrap();
    assert_eq!(fs::read_link(&link).unwrap(), first);
    assert_eq!(
        command_link_occupant(&link, &root).unwrap(),
        LinkOccupant::Store
    );
    // The same target stages nothing; another version of the store is followed.
    assert!(StagedLink::stage(&link, &first).unwrap().is_none());
    place(&link, &second);
    assert_eq!(fs::read_link(&link).unwrap(), second);
    // A link to another store's version is Orchbee's.
    assert_eq!(
        command_link_occupant(&link, &home.join("elsewhere")).unwrap(),
        LinkOccupant::OtherStore
    );
    // Nothing but the link is left in the folder.
    let names: Vec<_> = fs::read_dir(link.parent().unwrap())
        .unwrap()
        .map(|entry| entry.unwrap().file_name())
        .collect();
    assert_eq!(names, [link.file_name().unwrap().to_owned()]);

    // A relative link, a link to anything but a version's Client, and a file are foreign.
    for foreign in [
        Path::new("store/versions/1.0.0").join(CohortArtifact::Client.file_name()),
        PathBuf::from("/usr/bin/true"),
    ] {
        fs::remove_file(&link).unwrap();
        std::os::unix::fs::symlink(&foreign, &link).unwrap();
        assert_eq!(
            command_link_occupant(&link, &root).unwrap(),
            LinkOccupant::Foreign,
            "{foreign:?}"
        );
    }
    fs::remove_file(&link).unwrap();
    fs::write(&link, b"#!/bin/sh\n").unwrap();
    assert_eq!(
        command_link_occupant(&link, &root).unwrap(),
        LinkOccupant::Foreign
    );

    fs::remove_dir_all(&home).unwrap();
}

#[test]
fn the_store_link_follows_the_pointer_with_a_relative_target() {
    let home = scratch("store");
    let root = home.join("store");
    fs::create_dir(&root).unwrap();
    let staged = stage_store_link(&root, "1.0.0").unwrap().unwrap();
    assert!(fs::symlink_metadata(store_link(&root)).is_err());
    staged.commit().unwrap();
    assert_eq!(
        fs::read_link(store_link(&root)).unwrap(),
        Path::new("../versions/1.0.0").join(CohortArtifact::Client.file_name())
    );
    assert!(stage_store_link(&root, "1.0.0").unwrap().is_none());
    fs::remove_dir_all(&home).unwrap();
}

#[test]
fn a_relative_or_missing_home_names_no_command_link() {
    assert_eq!(command_link(None), None);
    assert_eq!(command_link(Some(OsStr::new("relative/home"))), None);
    assert_eq!(
        command_link(Some(OsStr::new("/home/a"))),
        Some(Path::new("/home/a/.local/bin").join(environment_stem()))
    );
}
