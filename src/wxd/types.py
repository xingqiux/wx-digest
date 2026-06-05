"""数据模型：Contact / Session / Message。字段对齐 WeFlow API 返回。"""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class Contact(BaseModel):
    username: str
    display_name: str = Field(default="", alias="displayName")
    remark: str = ""
    nickname: str = ""
    alias: str = ""
    type: str = "friend"

    model_config = {"populate_by_name": True, "extra": "ignore"}


class Session(BaseModel):
    username: str
    display_name: str = Field(default="", alias="displayName")
    type: int = 1
    last_timestamp: int = Field(default=0, alias="lastTimestamp")
    unread_count: int = Field(default=0, alias="unreadCount")

    model_config = {"populate_by_name": True, "extra": "ignore"}


class Message(BaseModel):
    local_id: int = Field(alias="localId")
    server_id: str | None = Field(default=None, alias="serverId")
    local_type: int = Field(alias="localType")
    create_time: int = Field(alias="createTime")
    is_send: int = Field(default=0, alias="isSend")
    sender_username: str | None = Field(default=None, alias="senderUsername")
    content: str = ""
    media_type: str | None = Field(default=None, alias="mediaType")
    media_url: str | None = Field(default=None, alias="mediaUrl")
    media_local_path: str | None = Field(default=None, alias="mediaLocalPath")
    media_file_name: str | None = Field(default=None, alias="mediaFileName")

    transcribed_text: str | None = None
    media_markdown_path: str | None = None

    model_config = {"populate_by_name": True, "extra": "ignore"}

    @field_validator("server_id", mode="before")
    @classmethod
    def _coerce_server_id(cls, v: object) -> str | None:
        if v is None or v == "":
            return None
        return str(v)

    @property
    def is_voice(self) -> bool:
        return self.local_type == 34

    @property
    def is_image(self) -> bool:
        return self.local_type == 3 or self.media_type == "image"
