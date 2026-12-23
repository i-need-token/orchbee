use super::{parse, print};
use orchbee_workbench_protocol::ProcessReference;

#[test]
fn only_an_id_as_printed_names_a_process() {
    for (pid, created) in [
        (1, 0),
        (4321, 35),
        (4321, 134_107_128_000_000_000),
        (u32::MAX, u64::MAX),
    ] {
        let process = ProcessReference { pid, created };
        assert_eq!(parse(&print(process)), Some(process));
    }
    for id in [
        "", "4321", "4321-", "-z", "0-z", "04321-z", "+4321-z", "4321-0z", "4321-Z", "4321-z-1",
        "4321-+z",
    ] {
        assert_eq!(parse(id), None, "{id}");
    }
}
