# K3s pgBackRest backup control

The production data overlay now contains the signalops-pgbackrest-backup
data-plane CronJob scheduled at 02:45 UTC with Forbid concurrency and no
automatic retry. It runs pgBackRest inside each live production database pod:

- signalops (shared SignalOps PostgreSQL)
- signalops-temporal (shared SignalOps temporal store)
- marketops-primary (dedicated MarketOps PostgreSQL)
- marketops-temporal (dedicated MarketOps temporal store)

The backup pod has only pods get/list and pods/exec create/get in signalops-data.
Its OpenBao role is signalops-pgbackrest-backup, separate from the database
signalops-data role, and is limited to the pgBackRest runtime secret path.
It receives the repository endpoint, short-lived S3 credentials, and AES-256
cipher pass through OpenBao. No credentials are committed, logged, or placed in
a Kubernetes Secret. The expected OpenBao KV path is:

signalops/data/k8s/data/pgbackrest-runtime-production

Provision or reconcile that role with:

    sudo ./scripts/provision_openbao_signalops_pgbackrest_backup.sh /etc/signalops/openbao-signalops-pgbackrest-production-runtime

The path must expose either the SIGNALOPS_PGBACKREST_* names rendered by the
CronJob or the equivalent PGBACKREST_REPO1_* aliases. The job fails closed when
any repository or cipher value is missing.

The controlled one-shot action is:

    sudo -n signalops-deploy-agent k8s-pgbackrest-backup

It creates one Job from the CronJob, waits for completion, and prints only
sanitized pgBackRest target/metadata output. Repository metadata is verified by
the pgbackrest info --output=json result from each target. The action does not
change DNS, application traffic, MarketOps schedules, or provider polling.

The old Docker/systemd backup path remains available only as a recovery
fallback until K3s backup evidence is accepted. Do not run both authorities
concurrently.
