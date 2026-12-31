use super::offset_in;
use std::{fs, os::unix::fs::symlink};

#[test]
fn a_system_without_a_zone_file_is_on_utc_and_one_with_an_unusable_file_is_unknown() {
    let directory =
        std::env::temp_dir().join(format!("orchbee-system-zone-{}", std::process::id()));
    fs::create_dir(&directory).unwrap();
    let absent = directory.join("localtime");
    let dangling = directory.join("dangling");
    symlink("zoneinfo/not/installed", &dangling).unwrap();
    let malformed = directory.join("malformed");
    fs::write(&malformed, "Europe/Berlin\n").unwrap();
    let now = 1_798_747_200;
    let offsets = [
        offset_in(&absent, now),
        offset_in(&dangling, now),
        offset_in(&malformed, now),
        // Here the file cannot be read, whoever asks.
        offset_in(&directory, now),
        offset_in(&malformed.join("localtime"), now),
    ];
    fs::remove_dir_all(&directory).unwrap();
    assert_eq!(offsets, [Some(0), Some(0), None, None, None]);
}
