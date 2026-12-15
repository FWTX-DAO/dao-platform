First inspect the source data. Then inspect the report output. Run both commands from the practice directory.

```sh
sqlite3 -readonly -header -column repairs.db 'SELECT id, title, status FROM repairs ORDER BY id;'
sqlite3 -readonly -list repairs.db < ready.sql
```

The second command should print a single row, `1|Replace bench slat`. The coordinator only needs ID and title. An extra status column would change the contract.

Try a second dataset in SQLite's in-memory mode. This command creates a new database for the life of one process. It reads the same fixture and the actual query file, adds one ready repair with a lower ID, and leaves the original file alone.

```sh
sqlite3 -batch -bail -list :memory: <<'SQL'
.read seed.sql
INSERT INTO repairs VALUES (0, 'Tighten bracket', 'ready');
.read ready.sql
SQL
```

Expect these two lines in this order.

```text
0|Tighten bracket
1|Replace bench slat
```

Inspect the query for an explicit ordering clause as well. A small example can return sorted rows by coincidence. For the empty case, try the second command again with `UPDATE repairs SET status = 'done';` in place of the insert. The in-memory report should print zero rows. Record each observed result with its command for the reviewer.

The SQLite command-line reference lists the supported modes and dot commands. [SQLite shell documentation](https://sqlite.org/cli.html)
