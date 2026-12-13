"""`filters.eligible_recipes()` (D6): búsqueda, etiquetas, tiempo y aptas para el plan (B1).

Las alergias (HU-12) también se aplican aquí; sus tests están en `test_allergies.py`.
"""

import json
import sqlite3

import pytest

from app.catalog import normalize_text
from app.config import REPO_ROOT
from app.filters import eligible_recipes

RECIPES = json.loads((REPO_ROOT / "data" / "recipes.json").read_text("utf-8"))


def test_D6_eligible_recipes_without_filters_returns_whole_catalog(
    conn: sqlite3.Connection,
) -> None:
    recipes = eligible_recipes(conn)
    assert len(recipes) == 120
    assert [r.id for r in recipes] == sorted(r.id for r in recipes)


def test_D6_eligible_recipes_returns_recipes_as_in_data(conn: sqlite3.Connection) -> None:
    stew = next(r for r in eligible_recipes(conn) if r.id == "r034")
    assert stew.title == "Guiso de pollo"
    assert stew.servings == 6
    chicken = next(i for i in stew.ingredients if i.ingredient_id == "chicken")
    assert (chicken.quantity, chicken.unit) == (750, "g")
    assert stew.steps and all(stew.steps)


# --- CA-01.2: búsqueda por título ------------------------------------------------------------


def test_CA_01_2_search_arroz_returns_only_titles_containing_it(conn: sqlite3.Connection) -> None:
    titles = [r.title for r in eligible_recipes(conn, q="arroz")]
    expected = [r["title"] for r in RECIPES if "arroz" in r["title"].lower()]
    assert titles and sorted(titles) == sorted(expected)
    assert all(t.startswith("Arroz") for t in titles)


@pytest.mark.parametrize("query", ["ARROZ", "Arroz", "árroz", " arroz "])
def test_CA_01_2_search_ignores_case_and_accents(conn: sqlite3.Connection, query: str) -> None:
    assert eligible_recipes(conn, q=query) == eligible_recipes(conn, q="arroz")


def test_CA_01_2_search_without_accents_finds_accented_titles(conn: sqlite3.Connection) -> None:
    plain = {r.id for r in eligible_recipes(conn, q="champinon")}
    accented = {r.id for r in eligible_recipes(conn, q="CHAMPIÑÓN")}
    assert plain and plain == accented
    assert all("champiñón" in r.title.lower() for r in eligible_recipes(conn, q="champinon"))


def test_CA_01_2_search_only_looks_at_the_title(conn: sqlite3.Connection) -> None:
    # «pimentón» es un ingrediente de r034, pero no está en ningún título.
    assert not [r for r in RECIPES if "pimentón" in r["title"].lower()]
    assert eligible_recipes(conn, q="pimentón") == []


def test_CA_01_2_normalize_text_removes_accents_and_case() -> None:
    assert normalize_text("Brócoli con JAMÓN") == "brocoli con jamon"


# --- CA-01.3: etiquetas con «y» --------------------------------------------------------------


def test_CA_01_3_vegan_and_gluten_free_requires_both_tags(conn: sqlite3.Connection) -> None:
    ids = [r.id for r in eligible_recipes(conn, tags=["vegan", "gluten-free"])]
    expected = [r["id"] for r in RECIPES if {"vegan", "gluten-free"} <= set(r["tags"])]
    assert ids == sorted(expected)
    assert len(ids) == 36
    vegan = {r.id for r in eligible_recipes(conn, tags=["vegan"])}
    gluten_free = {r.id for r in eligible_recipes(conn, tags=["gluten-free"])}
    assert set(ids) == vegan & gluten_free < vegan | gluten_free


# --- CA-01.4: tiempo máximo ------------------------------------------------------------------


def test_CA_01_4_max_30_minutes_keeps_recipes_up_to_30(conn: sqlite3.Connection) -> None:
    recipes = eligible_recipes(conn, max_minutes=30)
    assert all(r.time_minutes <= 30 for r in recipes)
    assert [r.id for r in recipes] == sorted(r["id"] for r in RECIPES if r["time_minutes"] <= 30)
    assert any(r.time_minutes == 30 for r in recipes)  # el límite está incluido


def test_CA_01_4_filters_combine_with_search_and_tags(conn: sqlite3.Connection) -> None:
    recipes = eligible_recipes(conn, q="arroz", tags=["vegan"], max_minutes=30)
    assert all(
        "arroz" in r.title.lower() and "vegan" in r.tags and r.time_minutes <= 30 for r in recipes
    )


# --- Aptas para el plan (glosario; lo usa B2 para CA-03.4) -----------------------------------


def test_D6_for_plan_excludes_breakfast_and_dessert(conn: sqlite3.Connection) -> None:
    recipes = eligible_recipes(conn, for_plan=True)
    assert len(recipes) == 88  # especificación, decisión 2
    assert not any({"breakfast", "dessert"} & set(r.tags) for r in recipes)


def test_D6_for_plan_with_vegan_gluten_free_and_30_minutes_leaves_6(
    conn: sqlite3.Connection,
) -> None:
    recipes = eligible_recipes(conn, tags=["vegan", "gluten-free"], max_minutes=30, for_plan=True)
    assert len(recipes) == 6  # el ejemplo de CA-03.5
