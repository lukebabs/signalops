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
  candidates=(
    /etc/signalops/openbao-signalops-pgbackrest-production-runtime.env \
    /etc/signalops/openbao-signalops-pgbackrest-production-runtime \
    /etc/signalops/pgbackrest-source.env \
    "${SIGNALOPS_REPOSITORY_DIR:-}/.env"
  )
  for admin_only in true false; do
    for candidate in "${candidates[@]}"; do
      if [[ -r "$candidate" ]] && { [[ "$admin_only" == true ]] && grep -Eiq '^[[:space:]]*(OPENBAO_ADMIN_TOKEN|openbao_admin_token)[[:space:]]*=[[:space:]]*[^[:space:]]' "$candidate" || [[ "$admin_only" == false ]] && grep -Eiq '^[[:space:]]*(OPENBAO_ADMIN_TOKEN|OPENBAO_TOKEN|BAO_TOKEN|VAULT_TOKEN|openbao_admin_token|openbao_token)[[:space:]]*=[[:space:]]*[^[:space:]]' "$candidate"; }; then
        RUNTIME_ENV_FILE="$candidate"
        break 2
      fi
    done
  done
  if [[ -z "$RUNTIME_ENV_FILE" ]]; then
    for candidate in "${candidates[@]}"; do
      if [[ -r "$candidate" ]]; then
      RUNTIME_ENV_FILE="$candidate"
      break
      fi
    done
  fi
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
command -v curl >/dev/null 2>&1 || fail "curl is required"
api_tmp="$(mktemp -d)"
ca_file="$api_tmp/openbao-ca.crt"
port_forward_log="$api_tmp/port-forward.log"
port_forward_pid=""
cleanup() { [[ -n "$port_forward_pid" ]] && kill "$port_forward_pid" 2>/dev/null || true; rm -rf "$api_tmp"; }
trap cleanup EXIT
kubectl get secret signalops-openbao-ca -n "$DATA_NAMESPACE" -o jsonpath='{.data.ca\.crt}' | base64 -d >"$ca_file"
[[ -s "$ca_file" ]] || fail "OpenBao CA certificate secret is empty"
kubectl -n "$OPENBAO_NAMESPACE" port-forward svc/openbao 18200:8200 >"$port_forward_log" 2>&1 &
port_forward_pid=$!
for _ in $(seq 1 30); do
  health_code="$(curl --silent --output /dev/null --write-out '%{http_code}' --connect-timeout 2 --max-time 5 --resolve openbao.openbao.svc:18200:127.0.0.1 --cacert "$ca_file" "https://openbao.openbao.svc:18200/v1/sys/health" || true)"
  if [[ "$health_code" != "000" ]]; then break; fi
  sleep 1
done
api_base="https://openbao.openbao.svc:18200"
[[ "$health_code" != "000" ]] || { cat "$port_forward_log" >&2 || true; fail "OpenBao port-forward health check failed"; }
api_post() { curl --silent --show-error --fail --connect-timeout 2 --max-time 30 --resolve openbao.openbao.svc:18200:127.0.0.1 --cacert "$ca_file" -H "X-Vault-Token: $admin_token" -H 'Content-Type: application/json' -X POST --data "$2" "$1"; }
api_put() { curl --silent --show-error --fail --connect-timeout 2 --max-time 30 --resolve openbao.openbao.svc:18200:127.0.0.1 --cacert "$ca_file" -H "X-Vault-Token: $admin_token" -H 'Content-Type: application/json' -X PUT --data "$2" "$1"; }
policy_json=$(printf '{"policy":"path \\\"%s\\\" { capabilities = [\\\"read\\\"] }"}' "${OPENBAO_KV_MOUNT}/data/${BACKUP_SECRET_PATH}")
api_put "$api_base/v1/sys/policies/acl/${BACKUP_POLICY}" "$policy_json" >/dev/null
role_json=$(printf '{"bound_service_account_names":["%s"],"bound_service_account_namespaces":["%s"],"token_policies":["%s"],"token_ttl":"1h","token_max_ttl":"2h"}' "$BACKUP_SERVICE_ACCOUNT" "$DATA_NAMESPACE" "$BACKUP_POLICY")
api_post "$api_base/v1/auth/kubernetes/role/${BACKUP_ROLE}" "$role_json" >/dev/null
login_json=$(printf '{"role":"%s","jwt":"%s"}' "$BACKUP_ROLE" "$backup_jwt")
login_response=$(api_post "$api_base/v1/auth/kubernetes/login" "$login_json")
backup_token=$(printf '%s' "$login_response" | sed -n 's/.*"client_token":"\([^"]*\)".*/\1/p')
[[ -n "$backup_token" ]] || fail "OpenBao Kubernetes login returned no token"
secret_response=$(curl --silent --show-error --fail --connect-timeout 2 --max-time 30 --resolve openbao.openbao.svc:18200:127.0.0.1 --cacert "$ca_file" -H "X-Vault-Token: $backup_token" "$api_base/v1/${OPENBAO_KV_MOUNT}/${BACKUP_SECRET_PATH}")
[[ -n "$secret_response" ]] || fail "OpenBao secret read returned no response"
printf 'openbao_signalops_pgbackrest_backup_verified\n'
printf 'role=%s\npolicy=%s\nservice_account=%s\nsecret_path=%s/%s\n' "$BACKUP_ROLE" "$BACKUP_POLICY" "$BACKUP_SERVICE_ACCOUNT" "$OPENBAO_KV_MOUNT" "$BACKUP_SECRET_PATH"
