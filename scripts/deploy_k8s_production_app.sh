#!/usr/bin/env bash
set -euo pipefail

namespace="${SIGNALOPS_K8S_APP_NAMESPACE:-signalops-app}"
kubeconfig="${SIGNALOPS_K8S_KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"
image_tag="${1:-$(git -C "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)" rev-parse --short=12 HEAD)}"

gateway="ghcr.io/syncratic-inc/signalops-gateway:${image_tag}"
web="ghcr.io/syncratic-inc/signalops-web:${image_tag}"

kubectl --kubeconfig "$kubeconfig" -n "$namespace" set image \
  deployment/signalops-gateway-production gateway="$gateway"
kubectl --kubeconfig "$kubeconfig" -n "$namespace" set image \
  deployment/signalops-web-production web="$web"
kubectl --kubeconfig "$kubeconfig" -n "$namespace" rollout status \
  deployment/signalops-gateway-production --timeout="${SIGNALOPS_K8S_ROLLOUT_TIMEOUT:-180s}"
kubectl --kubeconfig "$kubeconfig" -n "$namespace" rollout status \
  deployment/signalops-web-production --timeout="${SIGNALOPS_K8S_ROLLOUT_TIMEOUT:-180s}"

printf 'signalops_k8s_production_app_rollout_verified\nimage_tag=%s\nnamespace=%s\n' "$image_tag" "$namespace"
