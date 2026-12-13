"""Integridad de `data/` y carga en SQLite (R1, D4)."""

import hashlib
import shutil
import sqlite3
import stat
from pathlib import Path

from fastapi.testclient import TestClient

from app.db import connect
from app.loader import init_db, load_catalog, read_ingredients, read_meal_plan, read_recipes
from app.main import create_app
from tests.conftest import DATA_DIR


def _snapshot(directory: Path) -> dict[str, tuple[str, int]]:
    return {
        p.name: (hashlib.sha256(p.read_bytes()).hexdigest(), p.stat().st_mtime_ns)
        for p in sorted(directory.glob("*.json"))
    }


def test_R1_data_has_120_recipes_and_68_ingredients() -> None:
    assert len(read_recipes(DATA_DIR)) == 120
    assert len(read_ingredients(DATA_DIR).ingredients) == 68


def test_R1_every_recipe_ingredient_exists_in_catalog() -> None:
    ingredient_ids = {i.id for i in read_ingredients(DATA_DIR).ingredients}
    missing = {
        (r.id, i.ingredient_id)
        for r in read_recipes(DATA_DIR)
        for i in r.ingredients
        if i.ingredient_id not in ingredient_ids
    }
    assert missing == set()


def test_R1_ids_are_unique_and_categories_exist() -> None:
    catalog = read_ingredients(DATA_DIR)
    recipes = read_recipes(DATA_DIR)
    category_ids = {c.id for c in catalog.categories}
    assert len({r.id for r in recipes}) == len(recipes)
    assert len({i.id for i in catalog.ingredients}) == len(catalog.ingredients)
    assert {i.category for i in catalog.ingredients} <= category_ids


def test_R1_example_plan_uses_catalog_recipes() -> None:
    plan = read_meal_plan(DATA_DIR)
    recipe_ids = {r.id for r in read_recipes(DATA_DIR)}
    assert [d.day for d in plan.days] == [
        "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    ]  # fmt: skip
    assert {m for d in plan.days for m in (d.lunch, d.dinner)} <= recipe_ids


def test_R1_loading_does_not_modify_data(db_path: Path) -> None:
    before = _snapshot(DATA_DIR)
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)):
        pass
    conn = connect(db_path)
    try:
        load_catalog(conn, DATA_DIR)
    finally:
        conn.close()
    assert _snapshot(DATA_DIR) == before


def test_R1_catalog_loads_from_read_only_data(tmp_path: Path) -> None:
    read_only = tmp_path / "data"
    shutil.copytree(DATA_DIR, read_only)
    for file in read_only.iterdir():
        file.chmod(stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)
    read_only.chmod(stat.S_IRUSR | stat.S_IXUSR)
    try:
        conn = connect(tmp_path / "recetario.db")
        init_db(conn, read_only)
        assert conn.execute("SELECT COUNT(*) FROM recipes").fetchone()[0] == 120
        conn.close()
    finally:
        read_only.chmod(stat.S_IRWXU)


def test_D4_loaded_catalog_matches_data(conn: sqlite3.Connection) -> None:
    def count(table: str) -> int:
        return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    recipes = read_recipes(DATA_DIR)
    assert count("recipes") == 120
    assert count("ingredients") == 68
    assert count("categories") == 7
    assert count("recipe_ingredients") == sum(len(r.ingredients) for r in recipes)
    assert count("recipe_steps") == sum(len(r.steps) for r in recipes)
    assert count("recipe_tags") == sum(len(r.tags) for r in recipes)
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_D4_reload_rebuilds_catalog_and_keeps_house_data(conn: sqlite3.Connection) -> None:
    conn.execute(
        "INSERT INTO plan (id, servings, updated_at) VALUES (1, 2, '2026-01-05T10:00:00+00:00')"
    )
    conn.execute("INSERT INTO plan_meals (day, slot, recipe_id) VALUES ('monday', 'lunch', 'r008')")
    conn.execute("DELETE FROM recipe_steps")

    load_catalog(conn, DATA_DIR)

    assert conn.execute("SELECT COUNT(*) FROM recipe_steps").fetchone()[0] > 0
    assert conn.execute("SELECT servings FROM plan").fetchone()[0] == 2
    assert conn.execute("SELECT recipe_id FROM plan_meals").fetchone()[0] == "r008"


def test_D4_basics_are_salt_olive_oil_and_spices(conn: sqlite3.Connection) -> None:
    rows = conn.execute("SELECT name FROM ingredients WHERE is_basic = 1")
    assert {r["name"] for r in rows} == {
        "sal",
        "aceite de oliva",
        "pimienta negra",
        "pimentón",
        "comino",
        "orégano",
        "canela",
    }


def test_D8_recipe_units_match_catalog_units() -> None:
    units = {i.id: i.unit for i in read_ingredients(DATA_DIR).ingredients}
    mismatched = [
        (r.id, i.ingredient_id)
        for r in read_recipes(DATA_DIR)
        for i in r.ingredients
        if i.unit != units[i.ingredient_id]
    ]
    assert mismatched == []
