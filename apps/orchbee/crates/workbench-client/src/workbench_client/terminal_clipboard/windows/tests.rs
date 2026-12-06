use super::*;
use std::thread;
use std::time::Duration;

#[test]
fn hidden_owner_pump_dispatches_once_and_is_joined_without_using_the_shared_clipboard() {
    let (sender, receiver) = mpsc::sync_channel(1);
    let stop = Arc::new(AtomicBool::new(false));
    let thread_stop = Arc::clone(&stop);
    let (observed, received) = mpsc::channel();
    let task = thread::Builder::new()
        .name("orchbee-clipboard-test".into())
        .spawn(move || {
            run(receiver, thread_stop, move |window, value| {
                assert!(!window.ptr().is_null());
                assert!(window.IsWindow());
                assert!(!window.IsWindowVisible());
                observed.send(value.to_owned()).unwrap();
                true
            });
        })
        .unwrap();
    let mut writer = Writer {
        sender: Some(sender),
        stop,
        task: crate::background_thread::BackgroundThread::adopt(task),
    };
    orchbee_tui::workbench_client::terminal_effects::test_support::a_queued_selection_is_dispatched_once_and_settles_delivered(
        |job| {
            writer.submit(job);
            received.recv_timeout(Duration::from_secs(5)).unwrap()
        },
    );
    writer.close();
    assert!(writer.task.is_finished());
    assert!(matches!(
        received.try_recv(),
        Err(mpsc::TryRecvError::Disconnected)
    ));
}
