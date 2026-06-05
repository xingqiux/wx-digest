"""WeFlow 客户端：用 respx 模拟 HTTP，验证分页与字段映射。"""

from __future__ import annotations

import httpx
import pytest
import respx

from wxd.weflow import WeFlowClient, WeFlowError


BASE = "http://test-weflow"


def make_client() -> WeFlowClient:
    return WeFlowClient(BASE, "tk")


def test_token_required():
    with pytest.raises(WeFlowError):
        WeFlowClient(BASE, "")


@respx.mock
def test_list_contacts_parses_fields():
    respx.get(f"{BASE}/api/v1/contacts").mock(
        return_value=httpx.Response(
            200,
            json={
                "success": True,
                "count": 1,
                "contacts": [
                    {
                        "username": "wxid_a",
                        "displayName": "张三",
                        "remark": "客户",
                        "nickname": "三哥",
                        "alias": "zs",
                        "type": "friend",
                    }
                ],
            },
        )
    )
    with make_client() as client:
        items = client.list_contacts()
    assert len(items) == 1
    assert items[0].username == "wxid_a"
    assert items[0].display_name == "张三"
    assert items[0].remark == "客户"


@respx.mock
def test_iter_messages_paginates():
    route = respx.get(f"{BASE}/api/v1/messages")
    route.side_effect = [
        httpx.Response(
            200,
            json={
                "success": True,
                "talker": "wxid_a",
                "count": 2,
                "hasMore": True,
                "messages": [
                    {"localId": 1, "localType": 1, "createTime": 100, "content": "hi"},
                    {"localId": 2, "localType": 34, "createTime": 101,
                     "mediaType": "voice",
                     "mediaUrl": "http://test-weflow/api/v1/media/wxid_a/voices/voice_2.wav"},
                ],
            },
        ),
        httpx.Response(
            200,
            json={
                "success": True,
                "talker": "wxid_a",
                "count": 1,
                "hasMore": False,
                "messages": [
                    {"localId": 3, "localType": 1, "createTime": 102, "content": "bye"},
                ],
            },
        ),
    ]
    with make_client() as client:
        all_msgs = list(client.iter_messages("wxid_a"))
    assert [m.local_id for m in all_msgs] == [1, 2, 3]
    assert all_msgs[1].is_voice
    assert all_msgs[1].media_url and "voice_2.wav" in all_msgs[1].media_url


@respx.mock
def test_iter_messages_requests_image_media_by_default():
    route = respx.get(f"{BASE}/api/v1/messages").mock(
        return_value=httpx.Response(
            200,
            json={
                "success": True,
                "talker": "wxid_a",
                "count": 1,
                "hasMore": False,
                "messages": [
                    {
                        "localId": 4,
                        "localType": 3,
                        "createTime": 103,
                        "content": "[图片]",
                        "mediaType": "image",
                        "mediaUrl": "http://test-weflow/api/v1/media/wxid_a/images/image_4.jpg",
                    }
                ],
            },
        )
    )
    with make_client() as client:
        all_msgs = list(client.iter_messages("wxid_a", include_voice=False))
    assert route.calls[0].request.url.params["media"] == "1"
    assert route.calls[0].request.url.params["image"] == "1"
    assert route.calls[0].request.url.params["voice"] == "0"
    assert all_msgs[0].is_image


@respx.mock
def test_http_error_raises():
    respx.get(f"{BASE}/api/v1/sessions").mock(return_value=httpx.Response(401, text="unauthorized"))
    with make_client() as client, pytest.raises(WeFlowError):
        client.list_sessions()
