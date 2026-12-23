use super::*;

#[test]
fn malformed_listing_never_selects_an_unproven_checkout() {
    let head = "a".repeat(40);
    for text in [
        "".to_owned(),
        "worktree C:/repo\0".to_owned(),
        format!("worktree relative\0HEAD {head}\0branch refs/heads/main\0\0"),
        format!("worktree C:/repo\0HEAD {head}\0HEAD {head}\0branch refs/heads/main\0\0"),
        format!("worktree C:/repo\0HEAD {head}\0branch refs/heads/main\0detached\0\0"),
        "worktree C:/repo\0bare\0branch refs/heads/main\0\0".to_owned(),
    ] {
        assert!(parse(text.as_bytes()).is_err());
    }
    assert!(parse(format!("worktree C:/repo\0HEAD {head}\0detached\0\0").as_bytes()).is_ok());
    assert!(parse(b"worktree C:/repo\0bare\0\0").is_ok());
}
