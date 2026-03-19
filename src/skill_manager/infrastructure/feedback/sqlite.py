from __future__ import annotations

import sqlite3
from pathlib import Path

from ...domain.models import FeedbackEvent, FeedbackSummary


class SQLiteFeedbackStore:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        if self.path.parent:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        return connection

    def _init_db(self) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS feedback_events (
                    plan_id TEXT NOT NULL,
                    selected_skill TEXT NOT NULL,
                    accepted INTEGER NOT NULL,
                    execution_status TEXT NOT NULL,
                    latency_ms INTEGER,
                    cost REAL,
                    human_score REAL,
                    notes TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )

    def record(self, event: FeedbackEvent) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO feedback_events (
                    plan_id,
                    selected_skill,
                    accepted,
                    execution_status,
                    latency_ms,
                    cost,
                    human_score,
                    notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event.plan_id,
                    event.selected_skill,
                    int(event.accepted),
                    event.execution_status,
                    event.latency_ms,
                    event.cost,
                    event.human_score,
                    event.notes,
                ),
            )

    def summary_for(self, skill_id: str) -> FeedbackSummary:
        with self._connect() as connection:
            row = connection.execute(
                """
                SELECT
                    COUNT(*) AS total_events,
                    AVG(accepted) AS accepted_ratio,
                    AVG(CASE WHEN execution_status = 'success' THEN 1.0 ELSE 0.0 END)
                        AS execution_success_ratio,
                    AVG(human_score) AS average_human_score
                FROM feedback_events
                WHERE selected_skill = ?
                """,
                (skill_id,),
            ).fetchone()

        total_events = int(row["total_events"]) if row else 0
        accepted_ratio = float(row["accepted_ratio"] or 0.0) if row else 0.0
        success_ratio = float(row["execution_success_ratio"] or 0.0) if row else 0.0
        average_score = float(row["average_human_score"]) if row and row["average_human_score"] is not None else None
        return FeedbackSummary(
            skill_id=skill_id,
            total_events=total_events,
            accepted_ratio=accepted_ratio,
            average_human_score=average_score,
            execution_success_ratio=success_ratio,
        )
