use super::inside;

#[test]
fn only_a_file_beneath_the_folder_is_inside_as_its_machine_spells_both() {
    for (directory, path) in [
        ("/home/me/brain/a", "/home/me/brain/a/logs/transcript.jsonl"),
        ("/home/me/brain/a/", "/home/me/brain/a/one:two"),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\a\logs\transcript.jsonl",
        ),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\a/logs/transcript.jsonl",
        ),
    ] {
        assert!(inside(directory, path), "{path} is in {directory}");
    }
    for (directory, path) in [
        ("/home/me/brain/a", "/home/me/brain/a"),
        ("/home/me/brain/a", "/home/me/brain/a/"),
        ("/home/me/brain/a", "/home/me/brain/ab/transcript.jsonl"),
        ("/home/me/brain/a", "/home/me/brain/a/../b/transcript.jsonl"),
        ("/home/me/brain/a", "/home/me/brain/a//etc/passwd"),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\ab\transcript.jsonl",
        ),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\a\..\b\transcript.jsonl",
        ),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\a\.. \b\transcript.jsonl",
        ),
        (r"C:\Users\me\brain\a", r"C:\Users\me\brain\a\D:\secret"),
        (
            r"C:\Users\me\brain\a",
            r"C:\Users\me\brain\a\record.jsonl:stream",
        ),
    ] {
        assert!(!inside(directory, path), "{path} is not in {directory}");
    }
}
