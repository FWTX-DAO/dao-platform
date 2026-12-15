Start in a fresh terminal. Run these commands in the same shell session. They create a temporary Git repository containing three fictional repairs. The database stays on this machine.

```sh
git --version
sqlite3 --version
course_dir=$(mktemp -d)
cd "$course_dir"
git init -q
printf '%s\n' 'repairs.db*' > .gitignore
cat > seed.sql <<'SQL'
CREATE TABLE repairs (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'backlog', 'done'))
);
INSERT INTO repairs VALUES
  (3, 'Paint the gate', 'done'),
  (1, 'Replace bench slat', 'ready'),
  (2, 'Oil the hinge', 'backlog');
SQL
cat > ready.sql <<'SQL'
SELECT id, title FROM repairs ORDER BY id;
SQL
sqlite3 -bail repairs.db < seed.sql
git add .gitignore seed.sql ready.sql
git -c user.name=Learner -c user.email=learner@example.invalid commit -qm 'Set up repair report'
git status --short
```

An empty status means your baseline is committed. Run `pwd` to locate this workspace if you need to return to it. Run setup once per fresh directory.

Launch your agent from this directory. Choose workspace-scoped file access and interactive approval for shell commands where your host provides those options. Keep connectors and network tools unused for this exercise. If the agent has no suitable access controls, ask it to propose commands in chat and run approved commands yourself. All it needs for this report is the fixture, the query, and their output.

Before approving a command, identify the file it reads or changes. For example, `sqlite3 -readonly repairs.db < ready.sql` runs the report against this fixture. A request to list your home directory or to connect a cloud database has no role in answering the coordinator's question.
