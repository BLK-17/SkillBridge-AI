// Independent exercises, rather than three labels for the same assignment.
export const practiceVariants = {
  'Campus fare calculator': [
    ['Grade classifier', 'Write grade(score) using conditional branches. Accept integer scores from 0 to 100; return A for 90+, B for 75–89, C for 50–74 and F below 50.', ['90 returns A and 89 returns B', '50 returns C and 49 returns F', 'Reject -1, 101 and non-numeric input']],
    ['Weekly expense accumulator', 'Write totalExpenses(values) using a loop and a running total. Accept non-negative integer amounts in cents and return both the total and the largest expense.', ['[100, 250, 50] returns total 400 and largest 250', 'An empty list returns two zeros', 'Reject negative amounts; do not modify the input list']],
  ],
  'Attendance summary': [
    ['Word frequency report', 'Write a Python function that lowercases a sentence, splits on whitespace and counts each word in a dictionary. Sort results by decreasing count, then alphabetically.', ['"red blue red" ranks red first with count 2', 'Equal counts are ordered alphabetically', 'An empty string returns an empty list']],
    ['CSV inventory reader', 'Use Python csv.DictReader to read name and quantity columns from a local CSV. Convert quantities to integers and collect invalid rows in a separate error list.', ['Valid rows produce integer quantities', 'Missing and negative quantities are rejected', 'Quoted names containing commas are parsed correctly']],
  ],
  'Reviewable bug fix': [
    ['Resolve a merge conflict', 'Create two branches in a disposable repository that edit the same line differently. Merge them and resolve the conflict while preserving the intended content from both changes.', ['The merge initially reports a conflict', 'No conflict markers remain in the final file', 'A merge commit records both parents']],
    ['Ignore generated files', 'In a new local repository, configure .gitignore for dependencies, build output and a local environment file. Keep an example configuration with placeholder values tracked.', ['git status excludes the generated files', 'The example configuration remains tracked', 'git ls-files contains no local environment file']],
  ],
  'Support ticket queue': [
    ['Balanced bracket checker', 'Implement a stack-based function for parentheses, square brackets and braces. Ignore ordinary text characters and return whether all brackets close in the correct order.', ['([]) returns true', '([)] and an unmatched closing bracket return false', 'An empty string returns true']],
    ['Duplicate student ids', 'Given a list of student ids, use a set to return each duplicated id exactly once, preserving the order in which it first becomes a duplicate.', ['[3, 1, 3, 1, 3] returns [3, 1]', 'Unique inputs return an empty list', 'Explain expected linear time and the extra memory used']],
  ],
  'Find an appointment slot': [
    ['Merge meeting intervals', 'Sort a list of meeting intervals and merge overlapping or touching intervals. Return a new list and reject intervals whose end is before the start.', ['[1,3], [2,5], [8,9] becomes [1,5], [8,9]', 'Touching intervals [1,2], [2,3] become [1,3]', 'Empty input returns an empty list']],
    ['Shortest campus route', 'Represent an unweighted campus map with adjacency lists. Use breadth-first search to return the minimum number of edges between two buildings, or -1 when unreachable.', ['A direct neighbor has distance 1', 'A building to itself has distance 0', 'Disconnected buildings return -1']],
  ],
  'Department order report': [
    ['Monthly revenue grouping', 'Create orders with a date and amount. Group by calendar month and calculate revenue, ordering results by month rather than by formatted month name.', ['Orders within one month combine into one result', 'January from different years stays separate', 'The sum of monthly revenue equals the source total']],
    ['Top customer ranking', 'Aggregate order totals per customer and use DENSE_RANK to rank customers by revenue. Return every customer tied within the top three ranks.', ['Equal totals receive the same rank', 'Ranks contain no gaps after a tie', 'Customers outside rank three are excluded']],
  ],
  'Atomic seat booking': [
    ['Query plan comparison', 'Create a synthetic appointments table and compare EXPLAIN ANALYZE output for a selective patient-id query before and after adding an index.', ['Use the same query and data for both runs', 'Record actual plans and execution times', 'Explain if the planner still chooses a sequential scan']],
    ['Savepoint recovery', 'Use a PostgreSQL transaction with a savepoint before a deliberately invalid insert. Roll back to the savepoint, insert a valid row, and commit the remaining work.', ['The invalid row is absent', 'Valid work before the savepoint remains', 'The final transaction commits successfully']],
  ],
  'Library loan schema': [
    ['Normalize course enrollment', 'Split a flat student-course spreadsheet into students, courses and enrollments tables. Add a composite uniqueness constraint preventing duplicate enrollment.', ['A student can enroll in multiple courses', 'Duplicate student-course pairs are rejected', 'Changing a course title requires one update']],
    ['Model order line items', 'Design orders, products and order_items. Store the price paid on each order item so later product price changes do not rewrite historical order totals.', ['Quantity must be positive', 'Changing product price leaves old order totals unchanged', 'Every item references an existing order and product']],
  ],
  'Campus issue API': [
    ['Paginated issue list', 'Implement GET /issues with validated page and limit query parameters, stable ordering and a JSON response containing items and the total count.', ['Page boundaries do not duplicate items', 'Invalid or excessive limits are rejected', 'A page past the end returns an empty items list']],
    ['Idempotent status update', 'Implement PUT /issues/:id/status accepting open or closed. Repeating the same request must leave the issue in the same state without duplicate transition events.', ['Two identical updates have the same final state', 'An unsupported status returns 400', 'An unknown issue returns 404']],
  ],
  'Shopping cart totals': [
    ['Immutable task updates', 'Write toggleTask(tasks, id) with JavaScript array methods. Return a new array and replace only the matching task object; preserve the remaining objects.', ['Only the matching completed value toggles', 'The original input remains unchanged', 'An unknown id does not modify any task']],
    ['Group expenses by category', 'Use reduce to group integer-cent expenses into totals by category. Return an object with no inherited keys and reject invalid amounts.', ['Two food expenses are added together', 'An empty array returns an empty result', 'A category named constructor is handled as ordinary data']],
  ],
  'Health endpoint': [
    ['Stream a large file', 'Use Node streams to copy a local input file to an output file without loading the entire file into memory. Handle read and write failures through pipeline.', ['Output bytes equal the original', 'A missing input produces a handled error', 'Memory usage does not scale with the whole file size']],
    ['Environment configuration', 'Read PORT from the environment, default to 3000 when absent, and validate that a supplied value is an integer between 1 and 65535 before starting the server.', ['No PORT uses 3000', 'PORT=8080 starts on 8080', 'PORT=abc or 70000 prevents startup with an explanatory error']],
  ],
  'Protected profile endpoint': [
    ['Ticket ownership check', 'Add object-level authorization to GET /tickets/:id using the authenticated user id from the session. Never trust a user id supplied by the client.', ['The owner can access their ticket', 'A different user cannot access it', 'An unauthenticated request returns 401']],
    ['Login throttling', 'Add bounded login attempt throttling using a maintained limiter. Test with synthetic accounts and keep responses generic to avoid revealing account existence.', ['Repeated attempts eventually return 429', 'Attempts succeed again after the configured window', 'Existing and unknown users receive the same failure message']],
  ],
  'Typed API result': [
    ['Validate unknown JSON', 'Write a TypeScript type guard for an object with a string id and numeric stock. Treat parsed JSON as unknown until the guard succeeds.', ['A valid object narrows to the item type', 'Null and arrays are rejected', 'A string stock value is rejected']],
    ['Exhaustive status renderer', 'Define a union of pending, active and closed statuses. Render a label for each and use a never check so adding an unhandled status causes a compiler error.', ['All three current statuses compile', 'Adding archived without a handler fails compilation', 'No any casts bypass the check']],
  ],
  'Regression test suite': [
    ['API contract tests', 'Write integration tests for an issue API covering creation, missing records and invalid bodies. Start a dedicated test server and close it after the suite.', ['Valid creation asserts status and response shape', 'Invalid body asserts 400', 'Tests exit without leaving an open server']],
    ['Deterministic expiry test', 'Inject a clock into a session expiry function and test the boundary without real sleeps. A session is expired when now is greater than or equal to expiresAt.', ['One millisecond before expiry is valid', 'Exactly at expiry is expired', 'Repeated runs do not depend on wall-clock time']],
  ],
  'Containerized service': [
    ['Compose application stack', 'Write a Compose file for an API and PostgreSQL using an internal service name for the database connection. Keep local database state in a named volume.', ['The API connects using the service hostname', 'Restarting containers preserves a saved row', 'Credentials are supplied through local configuration']],
    ['Multi-stage image build', 'Convert an application Dockerfile to a multi-stage build. Copy only runtime files into the final image and compare image size with the original build.', ['The application still starts successfully', 'Build tools are absent from the final stage', 'Record measured image sizes rather than assumed savings']],
  ],
  'Pull request checks': [
    ['Build artifact workflow', 'Add a workflow job that uploads the built application as a named artifact only after tests pass. Set an explicit artifact retention period.', ['Passing builds produce a downloadable artifact', 'Failing tests prevent artifact publication', 'The artifact contains build output rather than secrets']],
    ['Dependency cache check', 'Configure the package-manager cache keyed by the lockfile. Run the workflow with an unchanged lockfile and then with an updated dependency.', ['An unchanged lockfile reuses the cache', 'A changed lockfile does not use a stale exact key', 'Installation still uses the lockfile deterministically']],
  ],
  'Log summary script': [
    ['Process health script', 'Write a Linux script that checks whether a specified local HTTP health endpoint returns 200. Add a timeout and a nonzero exit code on failure.', ['A healthy service exits zero', 'A stopped service exits nonzero', 'An unresponsive endpoint times out']],
    ['Least-privilege file access', 'In a disposable directory, create a private configuration file and inspect its permissions. Restrict access to the owning user and document the resulting mode.', ['The owner can read and write the file', 'Group and other users have no permissions', 'Record the mode and explain each permission bit']],
  ],
  'Deployment readiness plan': [
    ['Backup restore drill', 'Create a local database backup, restore it into a separate disposable database and compare counts and sample records. Record the measured recovery time.', ['The restored schema contains the expected tables', 'Source and restored row counts match', 'The original database remains unchanged']],
    ['Configuration separation', 'Separate development and deployment configuration for a service. Validate required settings on startup and provide a secret-free example file.', ['Missing required values stop startup clearly', 'Different environments use distinct database targets', 'The example file contains placeholders only']],
  ],
  'Local service deployment': [
    ['Rolling update and rollback', 'On a local Kubernetes cluster, update a Deployment image tag, observe rollout status, and roll back to the previous revision.', ['Rollout reaches the desired replica count', 'The new version is visible through the Service', 'Rollback restores the previous version']],
    ['ConfigMap-driven response', 'Supply a non-secret greeting to a Kubernetes application through a ConfigMap. Update the value and restart the workload to load the new configuration.', ['The response uses the configured greeting', 'The application image does not need rebuilding', 'Document how configuration changes reach running pods']],
  ],
  'Read-heavy catalog design': [
    ['Background job design', 'Design an asynchronous email notification flow with a queue, retries and a dead-letter path. Specify an idempotency key to prevent duplicate processing.', ['Transient failures retry with bounded backoff', 'Permanent failures reach a reviewable dead-letter state', 'Repeated delivery does not send the same notification twice']],
    ['Rate limiter design', 'Design a per-client token-bucket limiter for an API. State bucket capacity, refill rate and behavior when several servers serve the same client.', ['A burst cannot exceed bucket capacity', 'Tokens refill according to elapsed time', 'Explain how shared state avoids per-server limit multiplication']],
  ],
  'Campus service desk': [
    ['Ticket search and audit trail', 'Extend a service desk with paginated search and an append-only status history including actor and timestamp. Apply the same authorization rules to search results.', ['Search never exposes another user’s private tickets', 'Each status transition records its actor', 'Pagination has deterministic ordering']],
    ['Service recovery exercise', 'Run a service desk locally, interrupt its database connection and observe the API behavior. Restore connectivity and document recovery with logs and an automated regression test.', ['Database failure returns a controlled error', 'Recovery does not create duplicate tickets', 'The README reproduces the failure and recovery steps']],
  ],
  'Validated inventory endpoint': [
    ['FastAPI query filters', 'Add a GET /items endpoint with optional minimum price and bounded limit query parameters. Use FastAPI validation and document the resulting OpenAPI schema.', ['Valid filters return matching items only', 'Negative limits are rejected with 422', 'The schema describes the filter parameters']],
    ['FastAPI dependency override', 'Inject a repository dependency into an endpoint and replace it with a fake in tests. Keep the test independent of a real database connection.', ['The fake returns a predictable response', 'No real database is contacted during the test', 'Overrides are cleared after each test']],
  ],
  'Express ticket router': [
    ['Request-id middleware', 'Add Express middleware that assigns a generated request id, returns it in a response header and includes it in request logs.', ['Every response has a request id', 'Logs for the request contain the same id', 'Client-controlled values cannot inject multiline log entries']],
    ['Express error boundary', 'Create a route that intentionally fails in development and a final error middleware returning a consistent JSON error. Avoid returning stack traces to clients.', ['The failure reaches the error middleware', 'The client receives status 500 and a stable error shape', 'The next healthy request still succeeds']],
  ],
  'Accessible registration form': [
    ['Semantic event schedule', 'Build an HTML event schedule using table headings, a caption and time elements. Include a descriptive link to each event detail.', ['Column headers are associated with data cells', 'Link text identifies the event without context', 'The page remains understandable without CSS']],
    ['Keyboard dialog', 'Build a dialog that opens from a button, receives focus, closes with Escape and restores focus to its trigger. Include a visible accessible title.', ['Tab stays within the open dialog', 'Escape closes the dialog', 'Focus returns to the opening button']],
  ],
  'Responsive opportunity cards': [
    ['Responsive navigation', 'Build a navigation bar that wraps or collapses at small widths without obscuring content. Include clear hover and keyboard-focus styles.', ['Links remain reachable at 320px width', '200% zoom does not hide navigation controls', 'Focus indicators are visible against the background']],
    ['Fluid article layout', 'Create a readable article with a constrained text width, responsive images and a sidebar that moves below the article on narrow screens.', ['Images do not overflow their container', 'Long URLs wrap within the article', 'The reading order remains logical on mobile']],
  ],
  'Filterable task board': [
    ['Controlled booking form', 'Create a React booking form with controlled name and date fields, inline validation and a summary after valid submission. Prevent duplicate submissions.', ['Empty required fields show useful errors', 'Valid submission displays the entered values', 'Typing in one field preserves the other field']],
    ['Reducer-based shopping cart', 'Use useReducer to add products, change quantities and remove items. Derive totals from cart state rather than storing redundant totals.', ['Adding an existing product increases its quantity', 'Removing a product updates the total', 'The reducer never mutates its previous state']],
  ],
  'Searchable contact list': [
    ['Delegated list actions', 'Use one event listener on a list container to handle delete buttons added dynamically. Identify the clicked item through data attributes.', ['Newly added rows can be deleted', 'Clicking a label does not delete its row', 'Only the selected row is removed']],
    ['Accessible status update', 'Add a live region to a small form and announce success or validation failure through textContent. Keep focus on the relevant form control.', ['Status text updates after submission', 'Failed validation identifies the field', 'Messages are inserted as text rather than HTML']],
  ],
  'Reliable data loader': [
    ['Parallel request aggregation', 'Fetch two independent local JSON endpoints concurrently and combine their results. Use allSettled when partial results can still be displayed.', ['Both requests begin without waiting for each other', 'One failure does not hide the successful result', 'The UI identifies which part failed']],
    ['Bounded retry helper', 'Write an async retry helper that retries transient failures at most three times with increasing delays. Never retry validation failures.', ['Success ends retries immediately', 'Repeated transient failures stop at the limit', 'A validation failure runs only once']],
  ],
  'Task detail routes': [
    ['URL-based filters', 'Store a task status filter in the URL search parameters. Initialize the view from the URL and update it when the user changes the filter.', ['A copied URL restores the selected filter', 'Browser back restores the earlier filter', 'An invalid parameter falls back safely']],
    ['Nested project routes', 'Create project overview and settings routes under one shared project layout. Display a not-found page for unknown project ids.', ['The layout persists between nested pages', 'Direct navigation to settings works', 'Unknown ids display the not-found view']],
  ],
  'Measure a page improvement': [
    ['Lazy-loaded feature', 'Split an infrequently used page into a lazy-loaded module with a visible loading state. Compare the initial bundle before and after the change.', ['The main page works before the module loads', 'Loading failure shows a recoverable error', 'Record actual bundle sizes']],
    ['Long-list rendering measurement', 'Measure rendering a large synthetic list, then introduce pagination or virtualization. Compare timings using the same data and machine.', ['All items remain reachable', 'Keyboard navigation is usable', 'Report repeated measurements and their variability']],
  ],
  'Validated product collection': [
    ['Atomic stock decrement', 'Update product stock with a conditional MongoDB operation requiring stock to be greater than zero. Return whether a unit was successfully reserved.', ['Stock cannot become negative', 'Two requests for the last unit produce one success', 'Unknown products do not create new documents']],
    ['Category aggregation', 'Use a MongoDB aggregation pipeline to group synthetic products by category and calculate product counts and total stock.', ['Counts match the source documents', 'Categories with zero stock are retained', 'The overall stock sum reconciles with the source']],
  ],
  'Expense workbook': [
    ['Lookup price sheet', 'Create a product table and an order sheet that looks up prices by product id. Display a clear message for unknown ids and calculate line totals.', ['Known ids return the matching price', 'Unknown ids do not silently become zero-priced items', 'Changing a quantity updates the line total']],
    ['Monthly expense pivot', 'Build a pivot table of synthetic expenses by month and category. Add new rows and refresh the pivot to include them.', ['Grand totals match the source', 'New rows appear after refresh', 'Dates from different years remain distinguishable']],
  ],
  'Delivery-time summary': [
    ['Weighted completion rate', 'Compute an overall completion rate for two groups: 8 of 10 and 20 of 40. Compare the pooled rate with the unweighted average of group rates.', ['The pooled rate is 28/50 = 56%', 'The unweighted average is 65%', 'Explain why unequal denominators make the averages differ']],
    ['Sampling variability simulation', 'Simulate repeated samples from a fixed synthetic population with a fixed random seed. Plot the distribution of sample means for small and larger sample sizes.', ['Repeated runs use the same seed', 'Population and sample means are clearly labeled', 'Describe the measured spread without claiming certainty from one sample']],
  ],
  'Clean a sales export': [
    ['Reconcile merged tables', 'Merge synthetic orders with a customer lookup using pandas and validate a many-to-one relationship. Keep unmatched order rows for review.', ['Duplicate lookup keys raise a validation error', 'Unmatched customer ids are counted', 'The merge does not unexpectedly multiply order rows']],
    ['Time-series resampling', 'Parse dated sales records with pandas and resample revenue by week. Explicitly choose how missing weeks should appear in the output.', ['Revenue totals reconcile before and after resampling', 'Records on week boundaries group consistently', 'Missing weeks follow the documented rule']],
  ],
  'Vectorized feature scaling': [
    ['Pairwise distance matrix', 'Use NumPy broadcasting to calculate Euclidean distances between rows of a two-dimensional numeric matrix. Check the result against a small hand-calculated example.', ['The diagonal contains zeros', 'The matrix is symmetric', 'Points (0,0) and (3,4) have distance 5']],
    ['Least-squares line fit', 'Use NumPy to fit y = ax + b to a small synthetic dataset. Report coefficients and residuals and compare predictions with the original observations.', ['Exact points on y=2x+1 recover a=2 and b=1', 'Noisy data produces nonzero residuals', 'Input arrays remain unchanged']],
  ],
  'Sales performance dashboard': [
    ['Drill-through detail page', 'Add a category detail page to a synthetic sales dashboard and configure drill-through from the overview. Keep the selected category visible in the title.', ['The detail page contains only the selected category', 'Totals match the corresponding overview value', 'A back action returns to the overview']],
    ['Data quality dashboard', 'Build a report showing missing values, duplicate ids and rejected dates in a synthetic dataset. Keep quality counts separate from business totals.', ['Each quality metric has a clear denominator', 'Filters do not hide the definition of the metric', 'Reported problem rows can be traced to the source']],
  ],
  'Evidence-based recommendation': [
    ['Metric definition sheet', 'Define activation, retention and conversion for a fictional service. Specify events, denominators, time windows and exclusion rules for each metric.', ['Another analyst can reproduce each calculation', 'Time windows are explicit', 'No metric mixes users and events in one denominator']],
    ['Compare two interventions', 'Prepare a decision table for two fictional service improvements using stated cost, effort and expected benefit assumptions. Show how the choice changes when assumptions change.', ['Assumptions are distinguished from measurements', 'Both options use the same units', 'At least one sensitivity scenario is shown']],
  ],
  'Leakage-free classifier': [
    ['Cross-validation comparison', 'Compare two scikit-learn classifiers using the same stratified cross-validation splits and preprocessing pipelines. Keep a final test set untouched during comparison.', ['Both models use identical folds', 'Report mean and spread of validation scores', 'The final test set is used only after selecting a model']],
    ['Class imbalance evaluation', 'Create an imbalanced synthetic classification dataset and compare accuracy, precision, recall and a confusion matrix against a majority-class baseline.', ['The class distribution is reported', 'Baseline and model use the same held-out data', 'Explain why accuracy alone can be misleading']],
  ],
  'Reproducible image classifier': [
    ['Gradient update inspection', 'Build a tiny PyTorch linear model on synthetic data. Inspect gradients before and after backward, then perform one optimizer step and compare parameters.', ['Gradients appear after backward', 'An optimizer step changes model parameters', 'Gradients are cleared before the next update']],
    ['Image preprocessing check', 'Create an image preprocessing pipeline that resizes and normalizes synthetic images. Verify tensor shapes, channel order and normalization consistency at inference.', ['Every output has the expected dimensions', 'Training and inference use the same normalization', 'Invalid image input is handled explicitly']],
  ],
  'Grounded question answering': [
    ['Question-answer evaluation set', 'Create ten answerable and ten unanswerable questions over a synthetic document. Measure answer correctness and false answers using a written scoring rubric.', ['Each answerable question has a source span', 'Unanswerable questions have no supporting span', 'Report separate scores for the two groups']],
    ['Document chunk retrieval', 'Split a long synthetic document into overlapping chunks and retrieve candidate chunks before question answering. Return the chunk id with every result.', ['Chunk boundaries do not drop text', 'Results include traceable source identifiers', 'A question outside the document produces no fabricated citation']],
  ],
  'Semantic document retrieval': [
    ['Embedding dimension validation', 'Validate embedding length and numeric values before inserting vectors into a local collection. Return useful errors for incompatible vectors.', ['Correct dimensions are accepted', 'Wrong dimensions are rejected before insertion', 'Non-finite values are rejected']],
    ['Retrieval quality comparison', 'Create a labeled set of synthetic queries and relevant document ids. Compare retrieval with and without metadata filtering using recall at a fixed k.', ['Use the same queries for both runs', 'Report the chosen k and relevance labels', 'Explain any loss of recall caused by filtering']],
  ],
  'Prediction service': [
    ['Model version rollback', 'Run two local versions of a prediction service and document switching traffic back to the earlier version. Keep version identifiers in responses.', ['Responses identify the active version', 'Rollback restores the previous model', 'Fixed-input predictions can be compared across versions']],
    ['Batch prediction validation', 'Add a batch prediction endpoint with a maximum batch size and item-level validation. Define whether a partially invalid batch is rejected or partially processed.', ['Oversized batches are rejected', 'Invalid items follow the documented policy', 'Response order corresponds to input order']],
  ],
  'Request observability': [
    ['Error-rate alert rule', 'Define a local monitoring rule based on failed requests divided by total requests over a time window. Test it with synthetic traffic including a low-volume case.', ['The alert uses a documented denominator', 'A minimum request count avoids noisy low-volume alerts', 'The alert clears after recovery']],
    ['Latency histogram report', 'Record local request durations in histogram buckets and compare median and high-percentile latency under two synthetic loads.', ['Units and bucket boundaries are documented', 'Measurements include enough requests to interpret percentiles', 'Report observed values rather than invented targets']],
  ],
};
