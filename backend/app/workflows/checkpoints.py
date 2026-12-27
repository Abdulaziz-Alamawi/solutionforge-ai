import base64
import json
import threading
from collections import defaultdict

from langgraph.checkpoint.memory import InMemorySaver
from sqlalchemy import select

from app.database.session import session_scope
from app.models import WorkflowCheckpoint, WorkflowRun


def _encode(value):
    if isinstance(value, bytes):
        return {"b": base64.b64encode(value).decode("ascii")}
    if isinstance(value, tuple):
        return {"t": [_encode(v) for v in value]}
    if isinstance(value, list):
        return [_encode(v) for v in value]
    if isinstance(value, dict):
        return {"d": [[_encode(k), _encode(v)] for k, v in value.items()]}
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    raise TypeError(f"Unsupported checkpoint value: {type(value).__name__}")


def _decode(value):
    if isinstance(value, list):
        return [_decode(v) for v in value]
    if isinstance(value, dict):
        if "b" in value:
            return base64.b64decode(value["b"])
        if "t" in value:
            return tuple(_decode(v) for v in value["t"])
        if "d" in value:
            return {_decode(k): _decode(v) for k, v in value["d"]}
    return value


class DatabaseSaver(InMemorySaver):
    """Persist LangGraph checkpoints for one workflow in the application database."""

    def __init__(self, workflow_id: str):
        super().__init__()
        self.workflow_id = workflow_id
        self._lock = threading.RLock()
        with session_scope() as db:
            row = db.scalar(
                select(WorkflowCheckpoint).where(
                    WorkflowCheckpoint.workflow_id == workflow_id,
                    WorkflowCheckpoint.checkpoint_id == "snapshot",
                )
            )
            if row:
                data = json.loads(base64.b64decode(row.data["snapshot"]))
                restored = _decode(data)
                self.storage = defaultdict(lambda: defaultdict(dict))
                for thread, namespaces in restored["storage"].items():
                    for namespace, checkpoints in namespaces.items():
                        self.storage[thread][namespace].update(checkpoints)
                self.writes = defaultdict(dict, restored["writes"])
                self.blobs = dict(restored["blobs"])

    def _save(self) -> None:
        # Retain only the latest checkpoint in each namespace to bound storage.
        retained_versions = set()
        retained_checkpoints = set()
        for thread, namespaces in self.storage.items():
            for namespace, checkpoints in namespaces.items():
                if not checkpoints:
                    continue
                latest = max(checkpoints)
                saved = checkpoints[latest]
                checkpoints.clear()
                checkpoints[latest] = saved
                retained_checkpoints.add((thread, namespace, latest))
                checkpoint = self.serde.loads_typed(saved[0])
                for channel, version in checkpoint.get("channel_versions", {}).items():
                    retained_versions.add((thread, namespace, channel, version))
        self.blobs = {k: v for k, v in self.blobs.items() if k in retained_versions}
        self.writes = defaultdict(dict, {k: v for k, v in self.writes.items() if k in retained_checkpoints})

        payload = _encode({"storage": self.storage, "writes": self.writes, "blobs": self.blobs})
        encoded = base64.b64encode(json.dumps(payload).encode()).decode("ascii")
        with session_scope() as db:
            run = db.get(WorkflowRun, self.workflow_id)
            row = db.scalar(
                select(WorkflowCheckpoint).where(
                    WorkflowCheckpoint.workflow_id == self.workflow_id,
                    WorkflowCheckpoint.checkpoint_id == "snapshot",
                )
            )
            if row:
                row.data = {"snapshot": encoded}
            else:
                db.add(
                    WorkflowCheckpoint(
                        project_id=run.project_id,
                        workflow_id=self.workflow_id,
                        thread_id=self.workflow_id,
                        namespace="",
                        checkpoint_id="snapshot",
                        data={"snapshot": encoded},
                    )
                )

    def put(self, config, checkpoint, metadata, new_versions):
        with self._lock:
            result = super().put(config, checkpoint, metadata, new_versions)
            self._save()
            return result

    def put_writes(self, config, writes, task_id, task_path=""):
        with self._lock:
            result = super().put_writes(config, writes, task_id, task_path)
            self._save()
            return result
