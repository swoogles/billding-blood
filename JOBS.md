# Background jobs

Run workers as separate processes. `billding` with no arguments serves HTTP and never starts a sender.
Workers need an always-on process outside the web app's scale-to-zero group. `jobs.schedules`
is created by the Blood migration after `secret_santa`. Every job starts disabled. Never enable
a worker in a copy of production with real mail credentials.

## Secret Santa handoff

1. Run `./out/billding jobs status santa` with `DATABASE_URL`. Read the pending and exhausted
   counts privately: `SELECT send_failures >= 5 AS exhausted, count(*) FROM secret_santa.assignments WHERE emailed_at IS NULL GROUP BY 1`.
   This includes old draws. Review old mail and resolve stale pending deliveries before proceeding.
2. Stop the Scala sender and wait for its outstanding mail and database updates. Confirm no other
   Scala replica or rolling deployment can restart it. Scala does not check the Blood schedule.
3. Check the worker's `BASE_DOMAIN`, SMTP account and normal server settings. Grant the worker
   read access to draws/exchanges, read/update access to assignments and schedules, and read,
   insert and delete access to `jobs.santa_claim`. Keep the schedule disabled through rehearsal.
4. Only at handoff: `UPDATE jobs.schedules SET enabled=true WHERE name='santa' AND state='idle'`.
   `./out/billding jobs once santa` processes at most one due assignment. Verify delivery before
   starting `./out/billding jobs run santa`. Multiple runners coordinate through the database.
   The poll interval is 15 seconds; an empty queue waits five minutes. Successful letters are
   spaced 120–180 seconds apart. Pre-delivery errors retry with exponential backoff. After five
   failures or an ambiguous SMTP response, the worker holds the queue for review.
5. To pause: `UPDATE jobs.schedules SET enabled=false WHERE name='santa'`. Stop all Blood
   workers. Confirm the last attempt was reconciled before enabling Scala again.

## Recovery

Alert on `review`, unexpected process exits or `running` persisting beyond a normal send.
Inspect `jobs.santa_claim` privately after stopping all workers. A crash can leave a committed
reservation even when delivery succeeded. Check the provider's sent records. If delivery is
uncertain, leave the job paused. Never automatically retry an uncertain message.

After establishing the outcome, in **one transaction**, lock the disabled schedule and the
claim, mark the matching assignment `emailed_at` if sent (or resolve the issue and reset
`send_failures` if confirmed unsent), remove the claim, and set the schedule to `idle` with
`due_at=now()`. A stale `running` job with no claim had no pending letter. Audit the assignment
before resuming. Re-enable only one owner.

## Tests

Build `out/migrate` and `out/billding` as in the README, then run `bash tools/test-migrate.sh --jobs`.
This uses temporary PostgreSQL and a loopback mail sink. It races two workers, rejects a recipient,
and cuts the connection after accepting the body to test the review hold.
