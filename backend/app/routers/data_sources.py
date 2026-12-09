"""Admin registry of external data sources.

The registry heals/upserts on read so existing databases show the actual
configured integrations: BazarDor, DAM via Dordekha, Open-Meteo and World
Bank have bounded live checks; FAOSTAT, CGIAR and PlantVillage remain
manual dataset sources. OpenWeatherMap is no longer displayed.

The registry and sync logic live in services/datasources/sync.py, shared
with the in-app scheduler; this module is only the HTTP surface.
SEED_SOURCES and ensure_seeded are re-exported here so
scripts/seed_data_sources.py keeps importing them from this module.
"""
from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models
from ..database import get_db
from ..security import require_role
from ..services.datasources.sync import (REGISTRY_ORDER, SEED_SOURCES,
                                        ensure_seeded, sync_source)

__all__ = ["router", "SEED_SOURCES", "ensure_seeded"]

router = APIRouter(prefix="/api/v1/admin/data-sources", tags=["data-sources"])
admin = require_role("admin")


def _serialize(row: models.ExternalDataSource) -> dict:
    try:
        countries = json.loads(row.countries or "[]")
    except (ValueError, TypeError):
        countries = []
    return {"id": row.id, "name": row.name, "kind": row.kind,
            "endpoint": row.endpoint, "countries": countries,
            "last_sync_at": row.last_sync_at, "status": row.status,
            "notes": row.notes}


@router.get("")
def list_data_sources(db: Session = Depends(get_db), user=Depends(admin)):
    rows = ensure_seeded(db)
    rows.sort(key=lambda r: REGISTRY_ORDER.get(r.kind, len(REGISTRY_ORDER)))
    return [_serialize(r) for r in rows]


@router.post("/{source_id}/sync")
def sync_data_source(source_id: int, db: Session = Depends(get_db), user=Depends(admin)):
    ensure_seeded(db)
    row = db.query(models.ExternalDataSource).filter_by(id=source_id).first()
    if not row:
        raise HTTPException(404, "Data source not found")
    return sync_source(db, row)
