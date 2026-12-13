"""Receta para unas raciones (HU-02): escalado, básicos y orden de `data/` (B1)."""

import json
import sqlite3

import pytest

from app.catalog import scale_quantity, scaled_recipe
from app.config import REPO_ROOT
from app.errors import RecipeNotFound

RECIPES = {r["id"]: r for r in json.loads((REPO_ROOT / "data" / "recipes.json").read_text("utf-8"))}


def test_CA_02_1_chicken_stew_for_2_servings_has_250_g_of_chicken(
    conn: sqlite3.Connection,
) -> None:
    stew = scaled_recipe(conn, "r034", servings=2)
    assert stew.recipe.title == "Guiso de pollo"
    assert (stew.recipe.servings, stew.servings) == (6, 2)
    chicken = next(i for i in stew.ingredients if i.ingredient_id == "chicken")
    assert (chicken.quantity, chicken.unit) == (250, "g")


def test_CA_02_2_ingredients_have_catalog_name_unit_and_order(conn: sqlite3.Connection) -> None:
    catalog = json.loads((REPO_ROOT / "data" / "ingredients.json").read_text("utf-8"))
    names = {i["id"]: i["name"] for i in catalog["ingredients"]}
    stew = scaled_recipe(conn, "r034")
    data = RECIPES["r034"]
    assert [i.ingredient_id for i in stew.ingredients] == [
        i["ingredient_id"] for i in data["ingredients"]
    ]
    assert [i.name for i in stew.ingredients] == [
        names[i["ingredient_id"]] for i in data["ingredients"]
    ]
    assert [i.unit for i in stew.ingredients] == [i["unit"] for i in data["ingredients"]]


def test_CA_02_2_steps_keep_the_order_of_data(conn: sqlite3.Connection) -> None:
    for recipe_id in ("r001", "r034", "r120"):
        assert list(scaled_recipe(conn, recipe_id).recipe.steps) == RECIPES[recipe_id]["steps"]


def test_CA_02_2_without_servings_uses_the_recipe_servings(conn: sqlite3.Connection) -> None:
    stew = scaled_recipe(conn, "r034")
    assert stew.servings == 6
    assert [i.quantity for i in stew.ingredients] == [
        i["quantity"] for i in RECIPES["r034"]["ingredients"]
    ]


def test_CA_02_3_basic_ingredients_are_marked(conn: sqlite3.Connection) -> None:
    for recipe_id in RECIPES:
        for item in scaled_recipe(conn, recipe_id).ingredients:
            expected = item.ingredient_id in {"salt", "olive_oil"} or item.category == "spices"
            assert item.is_basic == expected, (recipe_id, item.ingredient_id)
    basics = [i for i in scaled_recipe(conn, "r034").ingredients if i.is_basic]
    assert any(i.category == "spices" for i in basics)  # el pimentón de CA-12.3
    assert not next(
        i for i in scaled_recipe(conn, "r034").ingredients if i.ingredient_id == "chicken"
    ).is_basic


@pytest.mark.parametrize("servings", [1, 2, 3, 4, 7, 12])
def test_CA_02_4_every_quantity_follows_the_scaling_formula(
    conn: sqlite3.Connection, servings: int
) -> None:
    for recipe_id, data in RECIPES.items():
        scaled = scaled_recipe(conn, recipe_id, servings)
        assert [i.quantity for i in scaled.ingredients] == pytest.approx(
            [i["quantity"] * servings / data["servings"] for i in data["ingredients"]]
        )


def test_CA_02_4_scaling_is_exact_without_rounding() -> None:
    assert scale_quantity(750, 6, 2) == 250
    assert scale_quantity(100, 3, 1) == pytest.approx(33.3333333)
    assert scale_quantity(1, 4, 2) == 0.5


def test_CA_02_2_unknown_recipe_raises_not_found(conn: sqlite3.Connection) -> None:
    with pytest.raises(RecipeNotFound):
        scaled_recipe(conn, "r999")
