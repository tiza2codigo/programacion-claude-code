"""Nombres del modelo de visión → ingredientes del catálogo (CA-09.2–09.4).

Los nombres simulados son los de `data/ingredients.json` escritos de otras formas (D21).
"""

import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.allergies import save_allergies
from app.catalog import all_ingredients
from app.config import REPO_ROOT
from app.resolve import SYNONYMS, resolve_names

INGREDIENTS = json.loads((REPO_ROOT / "data" / "ingredients.json").read_text("utf-8"))[
    "ingredients"
]
RECIPES = json.loads((REPO_ROOT / "data" / "recipes.json").read_text("utf-8"))


def _ids(conn: sqlite3.Connection, names: list[str]) -> list[str]:
    return [i.id for i in resolve_names(conn, names)]


# --- CA-09.2: solo ingredientes del catálogo, por su nombre del catálogo ---------------------


def test_CA_09_2_every_catalog_name_resolves_to_itself(conn: sqlite3.Connection) -> None:
    non_basic = [i for i in all_ingredients(conn) if not i.is_basic]
    resolved = resolve_names(conn, [i.name for i in non_basic])
    assert resolved == non_basic


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Tomate", "tomato"),
        ("  TOMATES ", "tomato"),
        ("champinon", "mushroom"),
        ("Champiñones", "mushroom"),
        ("limones", "lemon"),
        ("calabacines", "zucchini"),
        ("melocotones", "peach"),
        ("huevos", "egg"),
        ("unos huevos", "egg"),
        ("platano", "banana"),
        ("alubias blancas", "white_bean"),
        ("jamones cocidos", "ham"),
        ("copos de avena", "oats"),
    ],
)
def test_CA_09_2_case_accents_articles_and_plurals_are_ignored(
    conn: sqlite3.Connection, name: str, expected: str
) -> None:
    assert _ids(conn, [name]) == [expected]


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("atún", "tuna"),
        ("nata", "cream"),
        ("yogures", "yogurt"),
        ("setas", "mushroom"),
        ("langostinos", "shrimp"),
        ("jamón york", "ham"),
        ("pechuga de pollo", "chicken"),
        ("harina", "flour"),
    ],
)
def test_CA_09_2_synonyms_resolve_to_the_catalog_ingredient(
    conn: sqlite3.Connection, name: str, expected: str
) -> None:
    assert _ids(conn, [name]) == [expected]


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("pimiento rojo", "pepper"),
        ("pimientos verdes", "pepper"),
        ("leche entera", "milk"),
        ("queso manchego", "cheese"),
        ("cebolla morada", "onion"),
        ("tomates cherry", "tomato"),
    ],
)
def test_CA_09_2_names_with_extra_words_resolve_by_their_start(
    conn: sqlite3.Connection, name: str, expected: str
) -> None:
    assert _ids(conn, [name]) == [expected]


def test_CA_09_2_the_longest_catalog_name_wins(conn: sqlite3.Connection) -> None:
    # «tomate frito» es un ingrediente propio, no un tomate.
    assert _ids(conn, ["tomate frito", "tomates fritos"]) == ["tomato_sauce"]
    assert _ids(conn, ["tortilla de trigo"]) == ["tortilla_wrap"]


def test_CA_09_2_names_outside_the_catalog_are_discarded(conn: sqlite3.Connection) -> None:
    # Títulos de recetas de `data/`: son textos del catálogo, pero no ingredientes (D21).
    titles = ["Tortilla de patata", "Crema de champiñón", "Guiso de pollo"]
    assert {r["title"] for r in RECIPES} >= set(titles)
    assert _ids(conn, [*titles, "", "   ", "huevo"]) == ["egg"]


def test_CA_09_2_resolved_ingredients_carry_their_catalog_name(conn: sqlite3.Connection) -> None:
    [mushroom] = resolve_names(conn, ["CHAMPIÑONES"])
    assert mushroom.name == "champiñón"


def test_CA_09_2_synonyms_point_to_catalog_ingredients(conn: sqlite3.Connection) -> None:
    assert set(SYNONYMS) <= {i["id"] for i in INGREDIENTS}


# --- CA-09.3: sin básicos ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "name",
    [
        "aceite",
        "Aceite de oliva",
        "aceite de oliva virgen extra",
        "sal",
        "pimienta negra",
        "pimentón",
        "comino",
        "orégano",
        "canela",
    ],
)
def test_CA_09_3_basics_are_not_returned(conn: sqlite3.Connection, name: str) -> None:
    assert _ids(conn, [name, "lechuga"]) == ["lettuce"]


def test_CA_09_3_vinegar_parsley_and_basil_are_not_basics(conn: sqlite3.Connection) -> None:
    # Decisión 1 de la especificación.
    assert _ids(conn, ["vinagre", "perejil", "albahaca"]) == ["vinegar", "parsley", "basil"]


def test_CA_09_3_basics_are_dropped_even_with_an_allergy(conn: sqlite3.Connection) -> None:
    # Las alergias no cambian la nevera: solo filtran recetas en `eligible_recipes()` (D6).
    save_allergies(conn, ["paprika", "egg"])
    assert _ids(conn, ["pimentón", "huevo"]) == ["egg"]


# --- CA-09.4: sin repetidos -------------------------------------------------------------------


def test_CA_09_4_repeated_ingredient_appears_once(conn: sqlite3.Connection) -> None:
    names = ["huevo", "Huevos", "tomate", "HUEVO", "tomates cherry", "leche", "huevo"]
    assert _ids(conn, names) == ["egg", "tomato", "milk"]


def test_CA_09_4_order_is_the_first_mention(conn: sqlite3.Connection) -> None:
    assert _ids(conn, ["leche", "huevo", "leche entera"]) == ["milk", "egg"]


# --- Ruta -------------------------------------------------------------------------------------


def test_CA_09_2_route_returns_catalog_ingredients(client: TestClient) -> None:
    response = client.post(
        "/api/ingredients/resolve",
        json={"names": ["Huevos", "aceite", "Tortilla de patata", "huevo", "champiñones"]},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {
        "ingredients": [
            {"id": "egg", "name": "huevo", "category": "dairy", "unit": "unit", "is_basic": False},
            {
                "id": "mushroom",
                "name": "champiñón",
                "category": "produce",
                "unit": "g",
                "is_basic": False,
            },
        ]
    }


def test_CA_09_2_route_with_no_names_returns_an_empty_list(client: TestClient) -> None:
    # CA-09.7: la pantalla pasa a la corrección con la lista vacía.
    response = client.post("/api/ingredients/resolve", json={"names": []})
    assert response.status_code == 200
    assert response.json() == {"ingredients": []}


def test_CA_09_2_route_validates_the_body(client: TestClient) -> None:
    assert client.post("/api/ingredients/resolve", json={"names": "huevo"}).status_code == 422
    assert client.post("/api/ingredients/resolve", json={}).status_code == 422
