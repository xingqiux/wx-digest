"""WeFlow HTTP API 客户端（端口 5031）。"""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import httpx

from wxd.types import Contact, Message, Session


class WeFlowError(RuntimeError):
    pass


class WeFlowClient:
    def __init__(self, base_url: str, token: str, *, timeout: float = 30.0):
        if not token:
            raise WeFlowError("WEFLOW_TOKEN 未配置；请在 WeFlow 设置页复制 Access Token 写入 .env")
        self._client = httpx.Client(
            base_url=base_url,
            timeout=timeout,
            headers={"Authorization": f"Bearer {token}"},
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> WeFlowClient:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def list_sessions(self, keyword: str | None = None, limit: int = 200) -> list[Session]:
        params: dict[str, Any] = {"limit": limit}
        if keyword:
            params["keyword"] = keyword
        payload = self._get_json("/api/v1/sessions", params)
        return [Session.model_validate(item) for item in payload.get("sessions", [])]

    def list_contacts(self, keyword: str | None = None, limit: int = 500) -> list[Contact]:
        params: dict[str, Any] = {"limit": limit}
        if keyword:
            params["keyword"] = keyword
        payload = self._get_json("/api/v1/contacts", params)
        return [Contact.model_validate(item) for item in payload.get("contacts", [])]

    def list_group_members(self, chatroom_id: str) -> list[dict[str, Any]]:
        payload = self._get_json("/api/v1/group-members", {"chatroomId": chatroom_id})
        return payload.get("members", [])

    def iter_messages(
        self,
        talker: str,
        *,
        start: str | None = None,
        end: str | None = None,
        include_voice: bool = True,
        include_image: bool = True,
        page_size: int = 1000,
    ) -> Iterator[Message]:
        offset = 0
        while True:
            params: dict[str, Any] = {
                "talker": talker,
                "limit": page_size,
                "offset": offset,
            }
            if start:
                params["start"] = start
            if end:
                params["end"] = end
            if include_voice or include_image:
                params["media"] = 1
                params["voice"] = 1 if include_voice else 0
                params["image"] = 1 if include_image else 0
                params["video"] = 0
                params["emoji"] = 0
            payload = self._get_json("/api/v1/messages", params)
            messages = payload.get("messages", [])
            for raw in messages:
                yield Message.model_validate(raw)
            if not payload.get("hasMore") or len(messages) == 0:
                return
            offset += len(messages)

    def download_media(self, media_url: str, dest: Path) -> Path:
        dest.parent.mkdir(parents=True, exist_ok=True)
        with self._client.stream("GET", media_url) as response:
            self._raise_on_error(response)
            with dest.open("wb") as handle:
                for chunk in response.iter_bytes():
                    handle.write(chunk)
        return dest

    def _get_json(self, path: str, params: dict[str, Any]) -> dict[str, Any]:
        response = self._client.get(path, params=params)
        self._raise_on_error(response)
        payload = response.json()
        if isinstance(payload, dict) and payload.get("success") is False:
            raise WeFlowError(f"{path} returned success=false: {payload}")
        return payload

    @staticmethod
    def _raise_on_error(response: httpx.Response) -> None:
        if response.is_success:
            return
        snippet = response.text[:200]
        raise WeFlowError(f"WeFlow API HTTP {response.status_code}: {snippet}")
