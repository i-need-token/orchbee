use super::rehomed;

// A folder keeps its place under the home across platforms, a Windows home matching without regard
// to case, and a folder outside the home has no counterpart.
#[test]
fn a_folder_keeps_its_place_under_the_home() {
    assert_eq!(
        rehomed(
            r"C:\Users\Luna\code\orchbee",
            r"c:\users\luna",
            "/Users/luna"
        )
        .as_deref(),
        Some("/Users/luna/code/orchbee")
    );
    assert_eq!(
        rehomed("/home/luna/code/orchbee", "/home/luna/", r"C:\Users\luna").as_deref(),
        Some(r"C:\Users\luna\code\orchbee")
    );
    assert_eq!(
        rehomed("/home/luna", "/home/luna", "/Users/luna").as_deref(),
        Some("/Users/luna")
    );
    assert_eq!(rehomed("/srv/app", "/home/luna", "/Users/luna"), None);
    assert_eq!(rehomed("/home/Luna/app", "/home/luna", "/Users/luna"), None);
    assert_eq!(rehomed("/home/lunatic", "/home/luna", "/Users/luna"), None);
}
