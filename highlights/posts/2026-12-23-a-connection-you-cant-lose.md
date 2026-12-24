# A connection you can't lose
app: Every app
source: server/db.blood@370cf54

Six workers share a few database connections. A connection is linear: the compiler makes every path use it up exactly once. Here that means closing it, keeping it, or handing it back. Forgetting one, which slowly starves a server, isn't a bug you can write.

```blood
priv fn Conns.give_back(conns: Conns, move conn: pg.Conn) needs { std.sys.Net, std.sys.Poll } {
    if conn.is_closed() || !(conn.tx_status() is .Idle) { pg.Conn.close(move conn); return }
    let extra: Option<pg.Conn> = Shared.with_mutex(conns.idle) { mut all =>
        if all.len_linear() < KEPT { all.push_linear(move conn); .None } else { .Some(move conn) }
    }
    close_if_open(move extra)
}
```
