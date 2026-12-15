Give your terminal agent this first request while the baseline query is still in place.

> Read AGENTS.md, seed.sql, and ready.sql. Predict which repairs the coordinator's report currently prints. Run the query read-only, compare it with the report contract, and explain the smallest change you would try. Wait for me to review your plan before editing.

Inspect the proposed command and output. The initial report should contain IDs 1, 2, and 3. Look up what status each ID had in the fixture. Two rows violate the contract. If the agent reports success from the baseline output, ask it to match each row to its status.

After recording that observation, authorize the change with a bounded follow-up.

> Edit ready.sql to select every ready repair in ascending ID order. Preserve the output columns and fixture. Show the exact diff, rerun the report, and stop for review.

An ID filter that happens to select today's ready repair would pass the three-row example. Think of one more ready repair with a different ID. In the next lesson you will use that case to distinguish the intended rule from an accidental match.
