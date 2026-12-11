"""Misafir günlük hakkı IPv6'da /64 bloğu bazında sayılır."""

import pytest

from app.core import editor_daily_limit as edl
from app.core import guest_daily_limit as gdl
from app.core.client_ip import quota_ip


@pytest.mark.parametrize("mod", [gdl, edl])
def test_same_ipv6_block_shares_key(mod):
    first = mod.guest_key("2001:db8:1:2::1")
    assert mod.guest_key("2001:0db8:0001:0002:ffff:eeee:dddd:cccc") == first
    assert mod.guest_key("2001:db8:1:3::1") != first


@pytest.mark.parametrize("mod", [gdl, edl])
def test_ipv4_unchanged(mod):
    assert mod.guest_key("203.0.113.7") == f"g:{mod.hash_ip('203.0.113.7')}"
    assert mod.guest_key("203.0.113.7") != mod.guest_key("203.0.113.8")
    assert mod.guest_key("::ffff:203.0.113.7") == mod.guest_key("203.0.113.7")


def test_unparsable_value_kept():
    assert quota_ip("<bilinmiyor>") == "<bilinmiyor>"
    assert quota_ip("testclient") == "testclient"
