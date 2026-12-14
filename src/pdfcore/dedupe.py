"""Birebir aynı nesne kopyalarını tek nesnede toplar (kayıpsız).

Birleştirilmiş belgelerde aynı yazı tipi / görüntü onlarca kez gömülü kalır. Yalnız içeriği
BAYTI BAYTINA aynı olanlar birleştirilir: harf kümesi farklı iki alt küme ayrı kalır, yazı bozulmaz.
Sayfa, açıklama, form alanı gibi kimliği olan nesnelere dokunulmaz.
"""

from __future__ import annotations

import hashlib
from typing import Any

import pikepdf

_SOZLUK_TURLERI = ("/Font", "/FontDescriptor", "/Encoding")


def _anahtar(nesne: Any) -> Any:
    if isinstance(nesne, pikepdf.Stream):
        sozluk = {str(k): nesne.stream_dict[k] for k in nesne.stream_dict.keys() if k != "/Length"}
        try:
            if sozluk.get("/Subtype") == pikepdf.Name.Image:
                raise ValueError  # görüntüler açılmadan, ham baytla karşılaştırılır
            veri = nesne.read_bytes()
            sozluk.pop("/Filter", None)
            sozluk.pop("/DecodeParms", None)
            acik = True
        except Exception:
            veri = nesne.read_raw_bytes()
            acik = False
        tanim = pikepdf.Dictionary(sozluk).unparse()
        return ("akis", acik, len(veri), hashlib.sha256(veri).digest(), tanim)
    if isinstance(nesne, pikepdf.Dictionary) and str(nesne.get("/Type", "")) in _SOZLUK_TURLERI:
        return ("sozluk", nesne.unparse(resolved=True))
    return None


def _yonlendir(kap: Any, esleme: dict) -> None:
    """`kap` içindeki (iç içe doğrudan nesneler dâhil) kopya başvurularını asıl nesneye çevirir."""
    if isinstance(kap, pikepdf.Array):
        ogeler = enumerate(list(kap))
    else:
        ogeler = [(k, kap[k]) for k in list(kap.keys())]
    for k, v in ogeler:
        if not isinstance(v, pikepdf.Object):
            continue
        if v.is_indirect:
            asil = esleme.get(v.objgen)
            if asil is not None:
                kap[k] = asil
        elif isinstance(v, (pikepdf.Array, pikepdf.Dictionary)):
            _yonlendir(v, esleme)


def kopyalari_birlestir(pdf: pikepdf.Pdf) -> int:
    """Döner: birleştirilen kopya sayısı. Atıl kalan nesneler kaydederken kendiliğinden düşer."""
    toplam = 0
    atilan: set = set()
    # Katman katman: önce dosya akışları eşitlenir, sonra onları gösteren tanımlar, sonra yazı tipleri.
    for _ in range(6):
        gorulen: dict = {}
        esleme: dict = {}
        for nesne in pdf.objects:
            try:
                if not isinstance(nesne, (pikepdf.Stream, pikepdf.Dictionary)) or nesne.objgen in atilan:
                    continue
                anahtar = _anahtar(nesne)
            except Exception:
                continue
            if anahtar is None:
                continue
            asil = gorulen.setdefault(anahtar, nesne)
            if asil.objgen != nesne.objgen:
                esleme[nesne.objgen] = asil
        if not esleme:
            break
        for kap in list(pdf.objects):
            if isinstance(kap, pikepdf.Stream):
                _yonlendir(kap.stream_dict, esleme)
            elif isinstance(kap, (pikepdf.Dictionary, pikepdf.Array)):
                _yonlendir(kap, esleme)
        _yonlendir(pdf.trailer, esleme)
        atilan.update(esleme)
        toplam += len(esleme)
    return toplam
