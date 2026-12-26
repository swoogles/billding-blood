# Being cancelled is just a sleep that fails
app: Every app
source: server/worker.blood@e9572ca

The server's background jobs wait between rounds a second at a time, so they can stop promptly. There are two ways to be told: a shared flag, or the task itself being cancelled. Blood makes cancellation an error from `sleep`, so one line checks both. And `needs { std.tasks.Tasks }` says up front that this function waits.

```blood
/// Whether the server has been told to stop.
pub fn told_to_stop(stop: Shared<Atomic<bool>>) -> bool { Shared.with(stop) { a => a.load(.Acquire) } }

/// Waits `ticks` of `tick` for something to do, checking for stop between ticks. False when told to stop or a wait is
/// cancelled; true once the whole wait has passed.
pub fn wait_while_running(stop: Shared<Atomic<bool>>, tick: std.time.Duration, ticks: u64) -> bool needs { std.tasks.Tasks } {
    for _ in 0..ticks {
        if told_to_stop(stop) || (try std.tasks.sleep(tick)).is_err() { return false }
    }
    !told_to_stop(stop)
}
```
