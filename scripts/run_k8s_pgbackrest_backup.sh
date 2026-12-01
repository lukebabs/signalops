#!/usr/bin/env bash
set -euo pipefail

namespace="${SIGNALOPS_K8S_DATA_NAMESPACE:-signalops-data}"
backup_type="${SIGNALOPS_K8S_PGBACKREST_BACKUP_TYPE:-full}"
repo_path="${SIGNALOPS_PGBACKREST_REPO_PATH:-/signalops-postgres}"
bucket="${SIGNALOPS_PGBACKREST_S3_BUCKET:-${PGBACKREST_REPO1_S3_BUCKET:-}}"
region="${SIGNALOPS_PGBACKREST_S3_REGION:-${PGBACKREST_REPO1_S3_REGION:-us-east-1}}"
endpoint="${SIGNALOPS_PGBACKREST_S3_ENDPOINT:-${PGBACKREST_REPO1_S3_ENDPOINT:-s3.amazonaws.com}}"
access_key="${SIGNALOPS_PGBACKREST_S3_ACCESS_KEY_ID:-${PGBACKREST_REPO1_S3_KEY:-}}"
secret_key="${SIGNALOPS_PGBACKREST_S3_SECRET_ACCESS_KEY:-${PGBACKREST_REPO1_S3_KEY_SECRET:-}}"
session_token="${SIGNALOPS_PGBACKREST_S3_SESSION_TOKEN:-${PGBACKREST_REPO1_S3_TOKEN:-}}"
cipher_pass="${SIGNALOPS_PGBACKREST_CIPHER_PASS:-${PGBACKREST_REPO1_CIPHER_PASS:-}}"

case "$backup_type" in
  full|diff|incr) ;;
  *) printf 'unsupported backup type: %s\n' "$backup_type" >&2; exit 2 ;;
esac
for name in bucket access_key secret_key cipher_pass; do
  [[ -n "${!name}" ]] || { printf 'missing OpenBao pgBackRest value: %s\n' "$name" >&2; exit 3; }
done
command -v kubectl >/dev/null 2>&1 || { printf 'kubectl is required\n' >&2; exit 4; }

run_target() {
  local name="$1" selector="$2" stanza="$3" db_path="$4"
  local pod
  pod="$(kubectl -n "$namespace" get pod -l "$selector" -o jsonpath='{.items[0].metadata.name}')"
  [[ -n "$pod" ]] || { printf 'backup target pod not found: %s\n' "$name" >&2; return 1; }
  printf 'k8s_pgbackrest_target=%s pod=%s stanza=%s backup_type=%s\n' "$name" "$pod" "$stanza" "$backup_type"
  cat <<EOF | kubectl -n "$namespace" exec -i "$pod" -- sh -ec 'cat > /tmp/signalops-pgbackrest.conf; chmod 0600 /tmp/signalops-pgbackrest.conf; trap "rm -f /tmp/signalops-pgbackrest.conf" EXIT; pgbackrest --config=/tmp/signalops-pgbackrest.conf --stanza='"$stanza"' stanza-create && pgbackrest --config=/tmp/signalops-pgbackrest.conf --stanza='"$stanza"' check && pgbackrest --config=/tmp/signalops-pgbackrest.conf --stanza='"$stanza"' --type='"$backup_type"' backup && pgbackrest --config=/tmp/signalops-pgbackrest.conf --stanza='"$stanza"' info --output=json'
[global]
repo1-type=s3
repo1-path=$repo_path
repo1-s3-bucket=$bucket
repo1-s3-region=$region
repo1-s3-endpoint=$endpoint
repo1-s3-key=$access_key
repo1-s3-key-secret=$secret_key
repo1-s3-token=$session_token
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=$cipher_pass
repo1-retention-full=12
repo1-retention-full-type=count
repo1-retention-diff=35
start-fast=y
process-max=2
archive-async=y
spool-path=/var/spool/pgbackrest
log-level-console=info

[$stanza]
pg1-path=$db_path
pg1-user=signalops
EOF
}

run_target signalops-postgres 'app.kubernetes.io/name=signalops-postgres-production' signalops /var/lib/postgresql/data/pgdata
run_target signalops-temporal 'app.kubernetes.io/name=signalops-timescaledb-production' signalops-temporal /var/lib/postgresql/data/pgdata
run_target marketops-primary 'app.kubernetes.io/name=marketops-postgres-production' marketops-primary /var/lib/postgresql/data/pgdata
run_target marketops-temporal 'app.kubernetes.io/name=marketops-timescaledb-production' marketops-temporal /var/lib/postgresql/data/pgdata

printf 'k8s_pgbackrest_backup_verified=1\n'
