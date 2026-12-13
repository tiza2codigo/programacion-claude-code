"""Nombres devueltos por el modelo de visión → ingredientes del catálogo (B1, D10).

El modelo escribe los nombres como quiere: con mayúsculas, con tildes o sin ellas, en plural, con
apellidos («pimiento rojo», «leche entera») o con otro nombre («nata», «atún»). Aquí se llevan al
catálogo de `data/ingredients.json`, que no se toca (R1): los sinónimos viven en este módulo.

Para cada nombre, con el texto normalizado (sin tildes, mayúsculas, signos ni artículos delante):
1. se busca tal cual entre los nombres del catálogo, sus sinónimos y sus plurales;
2. si no está, se busca el alias más largo con el que empieza («leche entera» → «leche»,
   «pimientos rojos» → «pimientos»).

Lo que no se encuentra se descarta (CA-09.2); los básicos se quitan (CA-09.3) y cada ingrediente
sale una sola vez, en el orden en que el modelo lo nombró por primera vez (CA-09.4).
"""

import re
import sqlite3
from collections.abc import Iterable, Sequence

from app.catalog import all_ingredients, normalize_text
from app.domain import Ingredient

# Otros nombres con los que se suele llamar a ingredientes del catálogo, en singular. Se comparan
# normalizados, así que da igual cómo se escriban las tildes; los plurales se generan solos.
SYNONYMS: dict[str, tuple[str, ...]] = {
    "pepper": ("morrón", "pimiento morrón"),
    "mushroom": ("seta",),
    "beef": ("carne de ternera", "carne picada", "carne de vacuno", "filete de ternera"),
    "pork": ("carne de cerdo", "lomo de cerdo", "chuleta de cerdo"),
    "chicken": ("pechuga de pollo", "muslo de pollo", "carne de pollo"),
    "turkey": ("pechuga de pavo",),
    "ham": ("jamón york", "jamón de york"),
    "tuna": ("atún", "lata de atún"),
    "shrimp": ("langostino",),
    "yogurt": ("yogur", "yogurt"),
    "cream": ("nata", "nata líquida", "crema de leche"),
    "bread": ("barra de pan", "pan de molde"),
    "tortilla_wrap": ("tortilla mexicana", "wrap"),
    "oats": ("avena",),
    "flour": ("harina",),
    "tomato_sauce": ("salsa de tomate",),
    "vegetable_stock": ("caldo vegetal",),
    "white_bean": ("judía blanca",),
    "olive_oil": ("aceite", "aove"),
    "pepper_black": ("pimienta",),
}

# Palabras que no cambian el ingrediente si van delante («unos huevos», «la leche»).
_LEADING_WORDS = frozenset({"el", "la", "los", "las", "un", "una", "unos", "unas"})
# En «aceite de oliva», el plural solo afecta a lo que va antes de «de».
_LINK_WORDS = frozenset({"de", "del", "en", "para", "con"})
_NON_WORD = re.compile(r"[^\w\s]+")


def _clean(text: str) -> str:
    words = _NON_WORD.sub(" ", normalize_text(text).replace("_", " ")).split()
    while words and words[0] in _LEADING_WORDS:
        words = words[1:]
    return " ".join(words)


def _plural_word(word: str) -> str:
    """Plural de una palabra ya normalizada (sin tildes): las reglas regulares del español."""
    if word[-1] in "aeiou":
        return word + "s"  # tomate → tomates, huevo → huevos
    if word[-1] == "z":
        return word[:-1] + "ces"
    if word[-1] in "sx":
        return word  # copos, lunes
    return word + "es"  # limon → limones, champinon → champinones


def _plural(text: str) -> str:
    words = text.split()
    out: list[str] = []
    for position, word in enumerate(words):
        if word in _LINK_WORDS:
            return " ".join(out + words[position:])
        out.append(_plural_word(word))
    return " ".join(out)


def _index(ingredients: Iterable[Ingredient]) -> dict[str, Ingredient]:
    """Texto normalizado → ingrediente: nombre del catálogo, sinónimos, id y sus plurales."""
    index: dict[str, Ingredient] = {}
    for ingredient in ingredients:
        for alias in (ingredient.name, *SYNONYMS.get(ingredient.id, ()), ingredient.id):
            key = _clean(alias)
            index.setdefault(key, ingredient)
            index.setdefault(_plural(key), ingredient)
    return index


def _lookup(index: dict[str, Ingredient], name: str) -> Ingredient | None:
    words = _clean(name).split()
    # Primero el texto entero; si no, el alias más largo con el que empieza, palabra a palabra.
    for size in range(len(words), 0, -1):
        found = index.get(" ".join(words[:size]))
        if found is not None:
            return found
    return None


def resolve_names(conn: sqlite3.Connection, names: Sequence[str]) -> list[Ingredient]:
    """Solo ingredientes de `data/ingredients.json` (CA-09.2), sin básicos (CA-09.3) y sin
    repetidos (CA-09.4)."""
    index = _index(all_ingredients(conn))
    found: dict[str, Ingredient] = {}
    for name in names:
        ingredient = _lookup(index, name)
        if ingredient is not None and not ingredient.is_basic:
            found.setdefault(ingredient.id, ingredient)
    return list(found.values())
