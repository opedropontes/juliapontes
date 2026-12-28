# Token compartilhado do /api/metrics (app) e /metrics (worker).
# Referenciado pelo Prometheus via `authorization.credentials_file`.
#
# O arquivo real `metrics_token` NÃO é versionado (ver .gitignore nesta pasta).
# Ops/Coolify deve gravá-lo (sem newline) com o MESMO valor de METRICS_TOKEN
# antes de subir o perfil `observability`:
#
#   printf '%s' "$METRICS_TOKEN" > docker/observability/secrets/metrics_token
#   chmod 600 docker/observability/secrets/metrics_token
#
# Enquanto o arquivo não existir, os jobs `app` e `worker` apenas falham o
# scrape (target DOWN); o restante da stack sobe normalmente.
