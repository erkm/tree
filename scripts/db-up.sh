#!/usr/bin/env bash
# Starts the local PostgreSQL server and makes sure the dev role and the dev and test databases exist.
# Safe to run repeatedly.
set -euo pipefail

if ! pg_isready -q -h localhost -p 5432; then
  if [ "$(id -u)" -eq 0 ]; then
    service postgresql start
  else
    sudo service postgresql start
  fi
  for _ in $(seq 1 30); do
    pg_isready -q -h localhost -p 5432 && break
    sleep 1
  done
fi

as_postgres() {
  if [ "$(id -u)" -eq 0 ]; then
    su postgres -c "$1"
  else
    sudo -u postgres bash -c "$1"
  fi
}

as_postgres "psql -tAc \"select 1 from pg_roles where rolname='tree'\"" | grep -q 1 ||
  as_postgres "psql -c \"create role tree login password 'tree' createdb\""
as_postgres "psql -tAc \"select 1 from pg_database where datname='tree'\"" | grep -q 1 ||
  as_postgres "createdb -O tree tree"
# Separate database for the integration tests, which truncate their tables.
as_postgres "psql -tAc \"select 1 from pg_database where datname='tree_test'\"" | grep -q 1 ||
  as_postgres "createdb -O tree tree_test"

echo "PostgreSQL ready: postgres://tree:tree@localhost:5432/tree"
