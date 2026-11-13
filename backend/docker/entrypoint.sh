#!/bin/sh
set -e

# Wait for PostgreSQL to accept connections.
python - <<'PY'
import os, sys, time
from urllib.parse import urlparse
import psycopg
url = urlparse(os.environ.get("DATABASE_URL", ""))
for attempt in range(60):
    try:
        psycopg.connect(host=url.hostname, port=url.port or 5432, user=url.username, password=url.password,
                        dbname=url.path.lstrip("/"), connect_timeout=3).close()
        break
    except Exception as exc:  # noqa: BLE001
        print(f"Waiting for database ({exc.__class__.__name__})…", flush=True)
        time.sleep(2)
else:
    sys.exit("Database not reachable")
PY

if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  python manage.py migrate --noinput
  python manage.py createcachetable
fi

if [ "${SEED_DEMO:-0}" = "1" ]; then
  # Idempotent: only creates the demo salons if they do not exist yet.
  python manage.py seed_demo
fi

if [ -n "${SUPERADMIN_EMAIL:-}" ] && [ -n "${SUPERADMIN_PASSWORD:-}" ]; then
  python manage.py shell -c "
from apps.accounts.models import User
import os
email = os.environ['SUPERADMIN_EMAIL'].lower()
if not User.objects.filter(email=email).exists():
    User.objects.create_superuser(email=email, password=os.environ['SUPERADMIN_PASSWORD'], full_name='Platform Admin')
    print('Superadmin created:', email)
"
fi

exec "$@"
