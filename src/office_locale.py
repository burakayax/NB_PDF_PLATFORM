"""Excel → PDF için sayı/tarih yazımının bölge ayarı.

.xlsx dosyasında sayıların nokta/virgülü YOKTUR (yalnız ham sayı + biçim kodu); Excel bunları açan
bilgisayarın bölge ayarına göre koyar. PDF'in kullanıcının Excel'inde gördüğüyle aynı olması için
LibreOffice'e de kullanıcının ayarı verilir. Sunucu bu ayarı göremez; tarayıcının gönderdiği
``Accept-Language`` en yakın bilgidir. Dosyanın içeriği ve biçimleri değiştirilmez; metin olarak
yazılmış hücreler etkilenmez.
"""

from __future__ import annotations

from pathlib import Path

DEFAULT_LOCALE = "tr-TR"

# Yalnız bu liste LibreOffice ayar dosyasına yazılır (başlık kullanıcı girdisidir).
_DEFAULT_BY_LANGUAGE = {
    "tr": "tr-TR", "en": "en-US", "de": "de-DE", "fr": "fr-FR", "es": "es-ES", "it": "it-IT",
    "nl": "nl-NL", "pt": "pt-PT", "ru": "ru-RU", "az": "az-AZ", "ar": "ar-SA", "pl": "pl-PL",
    "sv": "sv-SE", "da": "da-DK", "nb": "nb-NO", "fi": "fi-FI", "el": "el-GR", "cs": "cs-CZ",
    "ro": "ro-RO", "bg": "bg-BG", "hu": "hu-HU", "uk": "uk-UA", "ja": "ja-JP", "zh": "zh-CN",
    "ko": "ko-KR",
}
SUPPORTED_LOCALES = frozenset(_DEFAULT_BY_LANGUAGE.values()) | {
    "en-GB", "en-AU", "en-CA", "en-IN", "en-IE", "en-NZ", "en-ZA",
    "de-AT", "de-CH", "fr-BE", "fr-CA", "fr-CH", "it-CH", "nl-BE", "es-MX", "es-AR", "es-US",
    "pt-BR", "zh-TW",
}

_XCU = """<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema">
{items}
</oor:items>
"""
_LOCALE_ITEM = (
    '<item oor:path="/org.openoffice.Setup/L10N"><prop oor:name="ooSetupSystemLocale" oor:op="fuse">'
    "<value>{locale}</value></prop></item>"
)
# Yüklenen belge güvenilmez: makro çalışmaz, belgenin gösterdiği dış adres (iç ağ dahil) yüklenmez.
_SECURITY_ITEMS = "".join(
    f'<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="{name}" oor:op="fuse">'
    f"<value>{value}</value></prop></item>"
    for name, value in (
        ("DisableMacrosExecution", "true"),
        ("MacroSecurityLevel", "3"),
        ("BlockUntrustedRefererLinks", "true"),
    )
)


def locale_from_accept_language(header: str | None) -> str:
    """Tarayıcının EN ÇOK tercih ettiği, desteklenen ayar; yoksa Türkiye."""
    choices: list[tuple[float, int, str]] = []
    for order, part in enumerate((header or "")[:400].split(",")):
        tag, _, params = part.strip().partition(";")
        weight = 1.0
        if params.strip().startswith("q="):
            try:
                weight = float(params.strip()[2:])
            except ValueError:
                weight = 0.0
        if tag and weight > 0:
            choices.append((-weight, order, tag.strip()))
    for _, _, tag in sorted(choices):
        pieces = tag.replace("_", "-").split("-")
        language = pieces[0].lower()
        region = next((p.upper() for p in pieces[1:] if len(p) == 2 and p.isalpha()), "")
        if region and f"{language}-{region}" in SUPPORTED_LOCALES:
            return f"{language}-{region}"
        if language in _DEFAULT_BY_LANGUAGE:
            return _DEFAULT_BY_LANGUAGE[language]
    return DEFAULT_LOCALE


def write_profile(profile_dir: str, locale: str | None = None) -> None:
    """Boş (tek kullanımlık) LibreOffice profiline güvenlik ayarlarını ve verildiyse bölge ayarını yazar."""
    items = _SECURITY_ITEMS
    if locale is not None:
        items += _LOCALE_ITEM.format(locale=locale if locale in SUPPORTED_LOCALES else DEFAULT_LOCALE)
    user_dir = Path(profile_dir) / "user"
    user_dir.mkdir(parents=True, exist_ok=True)
    (user_dir / "registrymodifications.xcu").write_text(_XCU.format(items=items), encoding="utf-8")
