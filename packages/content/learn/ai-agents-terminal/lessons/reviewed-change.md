Prepare your change for a human reviewer. In the practice repository, inspect the working tree and compare the query with the committed baseline.

```sh
git status --short
git diff --check HEAD
git diff HEAD -- ready.sql
```

The changed query should keep both output columns, filter on the ready status, and specify ascending ID order. Check that the fixture and project instructions still match the baseline. If the agent committed the fix already, compare its commit with the preceding baseline using `git show -- ready.sql`.

**Submit this evidence in the lab.**

1. Include the diff for `ready.sql` and a sentence explaining why the old report included the wrong rows.
2. Include the baseline output and the commands and results for the corrected fixture, second ready repair, and empty case. Label the empty result as zero rows.
3. Identify one decision you made after observing a command's output. Describe the tool call you would allow for the MCP report and why it needs no arguments.

Use only the fictional exercise rows and relative filenames. A pasted diff and short terminal excerpts are enough to review the work.

**Review criteria.** The grader checks the diff against the report contract, verifies that the evidence exercises all three datasets, and checks your explanation against the observed results and tool schema. The lab counts toward completion after staff approval. If a reviewer requests changes, address their specific finding, rerun the affected check, and submit the revised evidence.
