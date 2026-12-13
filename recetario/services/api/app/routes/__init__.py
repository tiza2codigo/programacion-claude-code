"""Rutas de la API, un fichero por área para que cada tarea toque solo el suyo."""

from fastapi import APIRouter

from app.routes import allergies, health, ingredients, matches, plan, recipes, shopping

ROUTERS: tuple[APIRouter, ...] = (
    recipes.router,
    ingredients.router,
    plan.router,
    allergies.router,
    shopping.router,
    matches.router,
    health.router,
)
