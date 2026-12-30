"""Hassas Veri Gizle — sayfa yazısı DIŞINDAKİ yerler.

Sayfadaki yazıyı silmek yetmez: aynı bilgi form alanında, notta, bağlantı adresinde, belge
özelliklerinde, yer iminde ya da ekli dosyada da durabilir. Sıra:

1. `flatten_interactive` (silmeden ÖNCE): form alanları ve görünür açıklamalar sayfaya işlenir;
   içlerindeki yazı artık normal sayfa yazısıdır ve aynı yöntemle yerinden silinir.
2. `scrub` (kaydetmeden önce): görünmeyen yerler temizlenir.
3. `hidden_leftover` (üretilen dosyada): iz kaldıysa dosya verilmez.

Sayfadaki RESİMLERİN içindeki yazı burada temizlenemez; ön yüz bunu yüklemede söyler.
"""
from __future__ import annotations

from typing import Any, Iterator, Sequence
from urllib.parse import unquote, unquote_plus

import pikepdf

from app.core.redact_safety import MIN_LOOSE_CHARS

MASK = "***"
_TEXT_PROPS = ("/ActualText", "/Alt", "/E")
# Teknik kayıtlar (yazı tipi kimliği, renk tablosu, dosya kimliği): metin değildir. Kısa bir isim bunların
# içinde rastgele eşleşebilir; değiştirilirse belge bozulur.
_TECHNICAL_KEYS = ("/CIDSystemInfo", "/ColorSpace", "/ID", "/Encoding", "/Lookup")
_TECHNICAL_ARRAYS = ("/Indexed", "/Separation", "/DeviceN")


def _technical_array(obj: Any) -> bool:
    return len(obj) > 0 and isinstance(obj[0], pikepdf.Name) and str(obj[0]) in _TECHNICAL_ARRAYS


def _spans(text: str, term: str) -> list[tuple[int, int]]:
    """`term`in `text` içindeki yerleri: büyük/küçük harf duyarsız; uzun terimde boşluk farkı yok sayılır."""
    loose = len("".join(term.split())) >= MIN_LOOSE_CHARS
    chars: list[str] = []
    where: list[int] = []
    for i, c in enumerate(text):
        if loose and (c.isspace() or c in "\x00­"):
            continue
        chars.append(c.lower()[:1])
        where.append(i)
    needle = "".join(c.lower()[:1] for c in term if not (loose and c.isspace()))
    hay = "".join(chars)
    out: list[tuple[int, int]] = []
    pos = hay.find(needle) if needle else -1
    while pos >= 0:
        out.append((where[pos], where[pos + len(needle) - 1] + 1))
        pos = hay.find(needle, pos + len(needle))
    return out


def contains(text: str, terms: Sequence[str]) -> bool:
    forms = {text, unquote(text), unquote_plus(text)}
    return any(_spans(f, t) for f in forms for t in terms)


def mask(text: str, terms: Sequence[str]) -> str:
    for t in terms:
        for a, b in reversed(_spans(text, t)):
            text = text[:a] + MASK + text[b:]
    # Yalnız kodlanmış hâlde (%20 gibi) eşleşiyorsa parça parça maskelenemez: tümü kaldırılır.
    return MASK if contains(text, terms) else text


def flatten_interactive(pdf: pikepdf.Pdf) -> None:
    """Form alanlarını ve görünür açıklamaları sayfaya işler. Bağlantı dışındaki açıklamalar sonra
    kaldırılır (yorum balonlarının görünmeyen yazısı çıktıya taşınmaz)."""
    has_annots = any(
        str(a.get("/Subtype", "")) != "/Link" for p in pdf.pages for a in (p.obj.get("/Annots") or [])
    )
    if has_annots:
        from src.pdf_toolkit_extra import _form_gorunumlerini_hazirla

        try:
            _form_gorunumlerini_hazirla(pdf)
            pdf.flatten_annotations("all")
        except Exception:
            pass  # işlenemeyen alan aşağıda yine kaldırılır; seçilen bilgi bulunamazsa dosya verilmez
        for page in pdf.pages:
            if "/Annots" not in page.obj:
                continue
            links = [a for a in page.obj["/Annots"] if str(a.get("/Subtype", "")) == "/Link"]
            if links:
                page.obj["/Annots"] = pikepdf.Array(links)
            else:
                del page.obj["/Annots"]
    if "/AcroForm" in pdf.Root:  # alan değerleri ve XFA (XML) verisi burada durur
        del pdf.Root["/AcroForm"]


def _strings(obj: Any, seen: set) -> Iterator[str]:
    """Bir nesnenin (dolaylı alt nesneler dahil) tüm metin değerleri."""
    if getattr(obj, "is_indirect", False):
        if obj.objgen in seen:
            return
        seen.add(obj.objgen)
    if isinstance(obj, pikepdf.String):
        yield str(obj)
    elif isinstance(obj, (pikepdf.Dictionary, pikepdf.Stream)):
        for k in list(obj.keys()):
            if k not in ("/Parent", "/P") and k not in _TECHNICAL_KEYS:
                yield from _strings(obj[k], seen)
    elif isinstance(obj, pikepdf.Array) and not _technical_array(obj):
        for item in obj:
            yield from _strings(item, seen)


def _drop(obj: Any, *keys: str) -> None:
    for k in keys:
        if k in obj:
            del obj[k]


def _mask_inline_props(stream_bytes_owner: Any, terms: Sequence[str]) -> list | None:
    """İçerik akışındaki satır içi metin özellikleri (etiketli PDF: /ActualText). Değiştiyse yeni komutlar."""
    changed = False
    out = []
    for ins in pikepdf.parse_content_stream(stream_bytes_owner):
        if str(ins.operator) in ("BDC", "DP") and len(ins.operands) == 2:
            props = ins.operands[1]
            if isinstance(props, pikepdf.Dictionary):
                for k in _TEXT_PROPS:
                    if k in props and contains(str(props[k]), terms):
                        props[k] = pikepdf.String(mask(str(props[k]), terms))
                        changed = True
        out.append(ins)
    return out if changed else None


def _used_xobjects(owner: Any, res: Any, done: set, depth: int) -> set[str]:
    """`owner` akışının çizdiği XObject adları. Kendi kaynağı olmayan alt biçimler üstünkini kullanır."""
    used: set[str] = set()
    for ins in pikepdf.parse_content_stream(owner):
        if str(ins.operator) != "Do" or not ins.operands:
            continue
        name = str(ins.operands[0])
        used.add(name)
        try:
            child = res["/XObject"][name]
        except Exception:
            continue
        if str(child.get("/Subtype", "")) != "/Form" or depth >= 12:
            continue
        if "/Resources" not in child:
            used |= _used_xobjects(child, res, done, depth + 1)
        elif child.objgen not in done:
            done.add(child.objgen)
            _prune(child, child, child["/Resources"], done, depth + 1)
    return used


def _prune(owner: Any, holder: Any, res: Any, done: set, depth: int) -> None:
    used = _used_xobjects(owner, res, done, depth)
    # Kaynak sözlüğü sayfalar arasında ortak (ya da devralınmış) olabilir: bu sahibe özel kopya yazılır.
    own = pikepdf.Dictionary({k: res[k] for k in res.keys() if k != "/XObject"})
    if "/XObject" in res:
        xobjects = res["/XObject"]
        own["/XObject"] = pikepdf.Dictionary({k: xobjects[k] for k in xobjects.keys() if k in used})
    holder["/Resources"] = own


def prune_unused_xobjects(pdf: pikepdf.Pdf) -> None:
    """Silme, değişen iç içe içeriğin TEMİZ KOPYASINI çizer; eskisi kaynak listesinde kalırsa silinen
    yazı (ya da resmin eski hâli) dosyanın içinden geri çıkarılabilir. Çizilmeyen her şey bırakılır."""
    done: set = set()
    for page in pdf.pages:
        res = page.obj.get("/Resources")
        node = page.obj
        for _ in range(32):  # sayfa ağacından devralınan kaynaklar (bozuk dosyada /Parent kendine dönebilir)
            if res is not None or "/Parent" not in node:
                break
            node = node["/Parent"]
            res = node.get("/Resources")
        if res is not None:
            _prune(page, page.obj, res, done, 0)


def scrub(pdf: pikepdf.Pdf, terms: Sequence[str]) -> None:
    """Görünmeyen yerleri temizler. Ekli dosyalar içine bakılamadığı için HER ZAMAN çıkarılır."""
    prune_unused_xobjects(pdf)
    for node in [pdf.Root.get("/Pages")]:  # devralınan kaynaklar artık sayfaların kendi kopyasında
        if node is not None and "/Resources" in node:
            del node["/Resources"]
    names = pdf.Root.get("/Names")
    if names is not None:
        _drop(names, "/EmbeddedFiles", "/JavaScript")
    _drop(pdf.Root, "/AF", "/Collection", "/AA", "/PieceInfo", "/Metadata")
    if "/OpenAction" in pdf.Root and any(contains(s, terms) for s in _strings(pdf.Root["/OpenAction"], set())):
        del pdf.Root["/OpenAction"]

    for page in pdf.pages:
        # /Thumb: sayfanın silinmeden önceki küçük resmi.
        _drop(page.obj, "/Thumb", "/AF", "/AA", "/PieceInfo", "/Metadata")
        if "/Annots" in page.obj:
            keep = [a for a in page.obj["/Annots"] if not any(contains(s, terms) for s in _strings(a, set()))]
            if len(keep) != len(page.obj["/Annots"]):
                page.obj["/Annots"] = pikepdf.Array(keep)
        try:
            new = _mask_inline_props(page, terms)
            if new is not None:
                page.obj["/Contents"] = pdf.make_stream(pikepdf.unparse_content_stream(new))
        except Exception:
            pass  # okunamayan akışta iz kaldıysa son kontrol dosyayı durdurur

    for obj in list(pdf.objects):
        if isinstance(obj, pikepdf.Stream):
            _drop(obj, "/Metadata", "/PieceInfo", "/AF")
            if str(obj.get("/Subtype", "")) == "/Form":
                try:
                    new = _mask_inline_props(obj, terms)
                    if new is not None:
                        obj.write(pikepdf.unparse_content_stream(new))
                except Exception:
                    pass

    # Kalan her metin değeri (yer imi, belge özelliği, etiket metni, sayfa adı...) maskelenir.
    seen: set = set()

    def walk(obj: Any) -> None:
        if getattr(obj, "is_indirect", False):
            if obj.objgen in seen:
                return
            seen.add(obj.objgen)
        if isinstance(obj, (pikepdf.Dictionary, pikepdf.Stream)):
            for k in list(obj.keys()):
                if k in _TECHNICAL_KEYS:
                    continue
                v = obj[k]
                if isinstance(v, pikepdf.String):
                    if contains(str(v), terms):
                        obj[k] = pikepdf.String(mask(str(v), terms))
                else:
                    walk(v)
        elif isinstance(obj, pikepdf.Array) and not _technical_array(obj):
            for i in range(len(obj)):
                v = obj[i]
                if isinstance(v, pikepdf.String):
                    if contains(str(v), terms):
                        obj[i] = pikepdf.String(mask(str(v), terms))
                else:
                    walk(v)

    # pdf.objects tek tek gezilir: yer imleri gibi derin zincirler özyinelemeye takılmasın.
    for obj in list(pdf.objects):
        if isinstance(obj, (pikepdf.Dictionary, pikepdf.Stream, pikepdf.Array)):
            walk(obj)
    walk(pdf.trailer)


def hidden_leftover(data: bytes, terms: Sequence[str]) -> bool:
    """Üretilen dosyanın nesnelerinde seçilen bilgi hâlâ duruyor mu? (sayfa yazısı ayrıca denetlenir)"""
    import io

    with pikepdf.open(io.BytesIO(data)) as pdf:
        if len(pdf.attachments) > 0:
            return True

        def direct(obj: Any) -> bool:
            if isinstance(obj, pikepdf.String):
                return contains(str(obj), terms)
            if isinstance(obj, (pikepdf.Dictionary, pikepdf.Stream)):
                values = [obj[k] for k in list(obj.keys()) if k not in _TECHNICAL_KEYS]
            elif isinstance(obj, pikepdf.Array) and not _technical_array(obj):
                values = list(obj)
            else:
                return False
            return any(direct(v) for v in values if not getattr(v, "is_indirect", False))

        for obj in pdf.objects:
            if isinstance(obj, pikepdf.Stream):
                kind = (str(obj.get("/Type", "")), str(obj.get("/Subtype", "")))
                if "/Metadata" in kind or "/EmbeddedFile" in kind or "/XML" in kind:
                    return True
            if direct(obj):
                return True
        return direct(pdf.trailer.get("/Info", pikepdf.Dictionary()))
