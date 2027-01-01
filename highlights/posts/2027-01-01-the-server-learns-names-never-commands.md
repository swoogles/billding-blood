# The server learns names, never commands
app: Lab
source: lab/runner.blood@d1648bd

Lab's runner on the Mac runs commands on the home lab's machines when someone presses Run on the website. Its file says what each command runs, and the server must never see that. `offered` builds the `Command`s it sends, and `Command` has no field for what to run. So the arguments can't go to the server by mistake. Nothing in the type could carry them.

```blood
pub struct Configured {
    pub name: str,
    pub device: str = "",
    pub title: str = "",
    pub confirm: bool = false,
    pub run: Vec<str> = [],
    /// Seconds it may take before it's stopped.
    pub timeout: u64 = 600,
}
…
/// What the runner tells the server it offers: each command's name, device and title, and never what it runs.
pub fn RunnerConfig.offered(c: RunnerConfig) -> Vec<Command> {
    [Command { name: cmd.name.clone(), device: cmd.device.clone(), title: cmd.label(), confirm: cmd.confirm } for cmd in c.commands]
}
```
