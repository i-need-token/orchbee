use super::{Read, decode, encode};
use orchbee_workbench_protocol::{WorkbenchNavigationIcons, WorkbenchRevision};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};

/// One change that makes a stored record another record.
type Change = fn(&mut Value);

fn samples() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src/navigation_icon_record/tests/record-samples")
}

fn sample() -> Value {
    serde_json::from_slice(&fs::read(samples().join("navigation-icons-v1.json")).unwrap()).unwrap()
}

fn changed(change: Change) -> Read {
    let mut record = sample();
    change(&mut record);
    decode(&serde_json::to_vec(&record).unwrap())
}

/// Every released format still decodes, and what this build writes back from it decodes to the
/// same record, a later release's members included.
#[test]
fn every_stored_sample_decodes_and_writes_back_unchanged() {
    let mut decoded = 0;
    for entry in fs::read_dir(samples()).unwrap() {
        let name = entry.unwrap().file_name().into_string().unwrap();
        assert!(
            name.starts_with("navigation-icons-v") && name.ends_with(".json"),
            "unknown sample {name}"
        );
        let Read::Kept(record) = decode(&fs::read(samples().join(&name)).unwrap()) else {
            panic!("{name} decodes");
        };
        assert!(
            !record.extensions.is_empty()
                && !record.projects.is_empty()
                && !record.workspaces.is_empty(),
            "{name} holds every part"
        );
        let icons = WorkbenchNavigationIcons {
            revision: WorkbenchRevision::new(1),
            projects: record.projects.clone(),
            workspaces: record.workspaces.clone(),
        };
        assert!(icons.validate().is_ok(), "{name} holds kept choices");
        let written =
            encode(&icons, &record.extensions).unwrap_or_else(|| panic!("{name} encodes"));
        assert_eq!(decode(&written), Read::Kept(record), "{name}");
        decoded += 1;
    }
    assert!(decoded > 0);
}

/// A later version's record is never read as this version's, so nothing replaces it; anything
/// else this build cannot read counts as no record.
#[test]
fn a_later_version_is_left_alone_and_damage_counts_as_no_record() {
    assert_eq!(changed(|record| record["version"] = 2.into()), Read::Newer);
    assert_eq!(
        changed(|record| {
            record["version"] = 2.into();
            record["workspaces"] = "another shape".into();
        }),
        Read::Newer
    );
    let unusable: [(&str, Change); 4] = [
        ("an earlier version", |record| record["version"] = 0.into()),
        ("an unknown member", |record| record["added"] = true.into()),
        ("a missing list", |record| {
            record.as_object_mut().unwrap().remove("projects");
        }),
        ("a choice of another shape", |record| {
            record["workspaces"][0]["choice"]["picture"]["kind"] = "emoji".into();
        }),
    ];
    for (name, change) in unusable {
        assert_eq!(changed(change), Read::Unusable, "{name}");
    }
    assert_eq!(decode(b"not a record"), Read::Unusable);
}
