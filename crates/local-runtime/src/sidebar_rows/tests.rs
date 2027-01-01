use super::{SidebarRowEnd, change_sidebar_row_end, sidebar_row_end};
use crate::{PrivateCache, StateRecord, tests::Fixture};

#[test]
fn a_change_keeps_what_another_tui_chose_since() {
    let fixture = Fixture::new();
    let root = fixture.root();
    assert_eq!(sidebar_row_end(&root), SidebarRowEnd::default());
    let time = change_sidebar_row_end(&root, |end| end.time = true).unwrap();
    assert!(time.time && !time.agent);
    // The second TUI still shows neither, and turns on only the Agent.
    let both = change_sidebar_row_end(&root, |end| end.agent = true).unwrap();
    assert!(both.time && both.agent);
    assert_eq!(sidebar_row_end(&root), both);
}

#[test]
fn a_record_of_a_later_release_keeps_its_bytes_and_shows_the_title_alone() {
    let fixture = Fixture::new();
    let root = fixture.root();
    let record = StateRecord::SidebarRows;
    let later = br#"{"version":2,"rowEnd":{"time":true,"agent":true}}"#;
    PrivateCache::acquire(&root.state(), record.name())
        .and_then(|mut writer| writer.replace(record.file_name(), later))
        .unwrap();
    assert_eq!(sidebar_row_end(&root), SidebarRowEnd::default());
    assert!(change_sidebar_row_end(&root, |end| end.agent = true).is_err());
    let kept = PrivateCache::read_existing(&root.state(), record.file_name(), 1024).unwrap();
    assert_eq!(kept.as_deref(), Some(&later[..]));
}
