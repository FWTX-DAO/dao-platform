Write down the constraints a second contributor would need to know. Place this file in the root of the practice repository.

```sh
cat > AGENTS.md <<'TEXT'
## Repair report

Use repairs.db in this directory for report verification. Open it read-only.
Keep seed.sql as the shared fixture.
The coordinator's report prints id and title for ready repairs in ascending id order.
Keep the query in ready.sql. Show the result and the diff before declaring the change ready.
TEXT
git add AGENTS.md
git -c user.name=Learner -c user.email=learner@example.invalid commit -qm 'Record the report contract'
```

Ask your agent to read `AGENTS.md` and name the expected output columns, row order, and file it may edit. Reading the answer establishes whether the agent has the right context. If any detail is missing, point it back to the relevant line before allowing an edit.

The project instructions persist for the next session. Your immediate prompt supplies the particular job. File access and command approvals are enforced by the terminal agent's host. Keep secrets outside the repository even when instructions tell the agent to ignore them.
