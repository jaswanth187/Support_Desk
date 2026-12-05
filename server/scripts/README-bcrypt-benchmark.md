# Authentication bcrypt benchmark

This is a diagnostic-only benchmark. It does not change the login implementation,
read user records, or write to the database.

## Run locally

From the `server` directory:

```bash
npm install --no-save bcrypt
node scripts/benchmark-bcrypt.cjs
```

The existing `bcryptjs` dependency is measured automatically. The native
`bcrypt` implementation is measured when it is installed in that environment.
The benchmark creates a disposable random password and bcryptjs hash at the
configured cost (default 12), then verifies that same hash with both
implementations. It performs warmups and reports median, p95, mean, minimum,
and maximum timings.

## Run in production

Run the same script in the deployed service's runtime environment, not from a
developer machine pointed at the production API. This measures the CPU
environment that executes authentication. Do not expose a public benchmark
endpoint and do not send real user passwords or hashes to the benchmark.

If the Render Free service does not provide an interactive shell, this script
cannot be executed inside that instance through the dashboard. In that case,
use a temporary, access-controlled diagnostic deployment or a paid/available
runtime shell; do not add a public benchmark route. Record the service plan,
Node version, architecture, rounds, warmups, sample count, and complete JSON
output for each environment.

## Interpretation

- Compare median and p95, not a single sample.
- Keep rounds fixed at 12 for the apples-to-apples comparison.
- Run at least two separate batches after the process has warmed up.
- Do not reduce password-hashing cost based solely on this benchmark.
- A faster library result does not guarantee the same speedup under concurrent
  load. This is a single-request, sequential microbenchmark.
