# The signature tells you what it touches
app: Help
source: server/vault.blood@370cf54

Sealing something private needs randomness, writes to the log, and can fail. Opening it needs nothing and can't fail: it gives you the words, or nothing. You know all that before reading a line of either body, and the compiler holds them to it.

```blood
pub fn Vault.seal(v: Vault, label: str, plain: [u8]) -> Vec<u8> needs { std.sys.Random, std.sys.Stdio } fails { DbFailed } {
…
pub fn Vault.open(v: Vault, label: str, sealed: [u8]) -> Option<Vec<u8>> {
```
