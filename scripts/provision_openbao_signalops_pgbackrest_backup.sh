#!/usr/bin/env bash
set -euo pipefail
OPENBAO_NAMESPACE="${OPENBAO_NAMESPACE:-openbao}"
OPENBAO_POD="${OPENBAO_POD:-openbao-0}"
OPENBAO_ADDR="${OPENBAO_ADDR:-https://openbao.openbao.svc:8200}"
OPENBAO_KV_MOUNT="${OPENBAO_KV_MOUNT:-signalops}"
BACKUP_ROLE="${OPENBAO_BACKUP_ROLE:-signalops-pgbackrest-backup}"
BACKUP_POLICY="${OPENBAO_BACKUP_POLICY:-signalops-pgbackrest-backup}"
DATA_NAMESPACE="${DATA_NAMESPACE:-signalops-data}"
BACKUP_SERVICE_ACCOUNT="${BACKUP_SERVICE_ACCOUNT:-signalops-backup-restore}"
BACKUP_SECRET_PATH="${BACKUP_SECRET_PATH:-k8s/data/pgbackrest-runtime-production}"
if [[ "$#" -gt 0 ]]; then
  RUNTIME_ENV_FILE="$1"
elif [[ -n "${SIGNALOPS_K8S_PGBACKREST_RUNTIME_ENV_FILE:-}" ]]; then
  RUNTIME_ENV_FILE="$SIGNALOPS_K8S_PGBACKREST_RUNTIME_ENV_FILE"
else
  RUNTIME_ENV_FILE=""
  for candidate in \
    /etc/signalops/openbao-signalops-pgbackrest-production-runtime.env \
    /etc/signalops/openbao-signalops-pgbackrest-production-runtime \
    /etc/signalops/pgbackrest-source.env \
    "${SIGNALOPS_REPOSITORY_DIR:-}/.env"; do
    if [[ -r "$candidate" ]] && grep -Eiq '^[[:space:]]*(OPENBAO_ADMIN_TOKEN|OPENBAO_TOKEN|BAO_TOKEN|VAULT_TOKEN|openbao_admin_token|openbao_token)[[:space:]]*=' "$candidate"; then
      RUNTIME_ENV_FILE="$candidate"
      break
    fi
  done
  [[ -n "$RUNTIME_ENV_FILE" ]] || RUNTIME_ENV_FILE=/etc/signalops/openbao-signalops-pgbackrest-production-runtime.env
fi
fail() { printf 'openbao_signalops_pgbackrest_backup_failed: %s\n' "$1" >&2; exit 1; }
command -v kubectl >/dev/null 2>&1 || fail "kubectl is required"
[[ -r "$RUNTIME_ENV_FILE" ]] || fail "runtime env file is missing or unreadable: $RUNTIME_ENV_FILE"
set -a
# shellcheck disable=SC1090
source "$RUNTIME_ENV_FILE"
set +a
admin_token="${OPENBAO_ADMIN_TOKEN:-${OPENBAO_TOKEN:-${BAO_TOKEN:-${VAULT_TOKEN:-${openbao_admin_token:-${openbao_token:-}}}}}}"
[[ -n "$admin_token" ]] || fail "runtime env file must provide OPENBAO_ADMIN_TOKEN"
kubectl get pod "$OPENBAO_POD" -n "$OPENBAO_NAMESPACE" >/dev/null || fail "OpenBao pod not found"
kubectl get serviceaccount "$BACKUP_SERVICE_ACCOUNT" -n "$DATA_NAMESPACE" >/dev/null || fail "backup service account missing"
backup_jwt="$(kubectl create token "$BACKUP_SERVICE_ACCOUNT" -n "$DATA_NAMESPACE" --duration=10m)"
[[ -n "$backup_jwt" ]] || fail "failed to create backup service-account token"
policy_payload="$(mktemp)"
trap 'rm -f "$policy_payload"' EXIT
{
  printf '%s\n' 'set -eu'
  printf '%s\n' 'OPENBAO_CLI=""; for candidate in /proc/1/exe /bin/openbao /usr/local/bin/openbao /openbao /usr/bin/openbao openbao bao vault; do if [ -x "$candidate" ]; then OPENBAO_CLI="$candidate"; break; elif command -v "$candidate" >/dev/null 2>&1; then OPENBAO_CLI="$(command -v "$candidate")"; break; fi; done; if [ -z "$OPENBAO_CLI" ]; then echo "OpenBao CLI is required; executable candidates:" >&2; find / -xdev -type f \( -name openbao -o -name bao -o -name vault \) -print 2>/dev/null >&2; exit 1; fi'
  printf 'export BAO_ADDR=%q\n' "$OPENBAO_ADDR"
  printf 'export BAO_TOKEN=%q\n' "$admin_token"
  printf 'printf '\''path "%s" {\\n  capabilities = ["read"]\\n}\\n'\'' %q | "$OPENBAO_CLI" policy write %q -\n' "${OPENBAO_KV_MOUNT}/data/${BACKUP_SECRET_PATH}" "$BACKUP_POLICY"
  printf '"$OPENBAO_CLI" write auth/kubernetes/role/%q bound_service_account_names=%q bound_service_account_namespaces=%q token_policies=%q token_ttl=1h token_max_ttl=2h >/dev/null\n' "$BACKUP_ROLE" "$BACKUP_SERVICE_ACCOUNT" "$DATA_NAMESPACE" "$BACKUP_POLICY"
  printf '%s\n' 'unset BAO_TOKEN'
  printf 'backup_token="$("$OPENBAO_CLI" write -field=token auth/kubernetes/login role=%q jwt=%q)"\n' "$BACKUP_ROLE" "$backup_jwt"
  printf '%s\n' '[[ -n "$backup_token" ]] || { echo "OpenBao Kubernetes login returned no token" >&2; exit 1; }'
  printf 'BAO_TOKEN="$backup_token" "$OPENBAO_CLI" kv get %q >/dev/null\n' "${OPENBAO_KV_MOUNT}/${BACKUP_SECRET_PATH}"
} >"$policy_payload"
kubectl exec -i -n "$OPENBAO_NAMESPACE" "$OPENBAO_POD" -- sh <"$policy_payload" >/dev/null
printf 'openbao_signalops_pgbackrest_backup_verified\n'
printf 'role=%s\npolicy=%s\nservice_account=%s\nsecret_path=%s/%s\n' "$BACKUP_ROLE" "$BACKUP_POLICY" "$BACKUP_SERVICE_ACCOUNT" "$OPENBAO_KV_MOUNT" "$BACKUP_SECRET_PATH"
