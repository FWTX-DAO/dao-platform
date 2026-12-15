A volunteer coordinator needs a list of repairs that are ready for a crew. Yesterday's report also listed a repair marked done. In this course you will use a terminal agent to find the error, make a small change, and give a reviewer enough evidence to approve it.

A terminal agent combines a model with tools such as file reads, edits, and shell commands. When you give it a task, it chooses an action. Its host runs an allowed action and returns what happened. The model uses that observation to decide what to do next. You can intervene at each decision.

For this report, the first useful observation is a list of the rows it prints today. If the output includes a completed job, asking for the query that selected it is a reasonable next step. If the report instead fails to open its database, changing the query would be premature. The observed result changes the plan.

Keep three short notes as you work.

- **Prediction.** Which result would support your current explanation?
- **Observation.** What did the command actually return?
- **Decision.** What will you inspect or change based on that difference?

You will need a terminal, Git, the SQLite command-line program, and a terminal agent of your choice. The practice data is fictional. Your final submission will include a local Git diff and query results. Course credit requires an approved lab and at least five correct answers on the six-question quiz.
