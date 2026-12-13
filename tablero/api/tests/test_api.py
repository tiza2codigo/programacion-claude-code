import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import WebSocketDisconnect

from conftest import PASSWORD, login

# --- Autenticación -----------------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/tasks"),
        ("get", "/columns/todo/tasks"),
        ("post", "/tasks"),
        ("patch", "/tasks/1"),
        ("delete", "/tasks/1"),
        ("get", "/users/leo/tasks"),
        ("get", "/stats"),
        ("get", "/auth/me"),
    ],
)
def test_sin_sesion_da_401(client, method, path):
    assert client.request(method, path, json={}).status_code == 401


def test_login_con_contrasena_incorrecta(client):
    r = client.post("/auth/login", json={"username": "leo", "password": "mala"})
    assert r.status_code == 401
    r = client.post("/auth/login", json={"username": "nadie", "password": "cambiame123"})
    assert r.status_code == 401


def test_login_guarda_hash_y_cookie(leo):
    assert leo.cookies.get("sesion")
    assert leo.get("/auth/me").json()["username"] == "leo"


def test_registro_e_inicio_de_sesion(client):
    r = client.post("/auth/register", json={"username": "eva", "password": "secreta123"})
    assert r.status_code == 201
    assert client.get("/auth/me").json()["username"] == "eva"
    client.post("/auth/logout")
    assert client.get("/auth/me").status_code == 401
    login(client, "eva", "secreta123")
    assert client.get("/tasks").status_code == 200


def test_registro_duplicado_y_contrasena_corta(client):
    assert client.post("/auth/register", json={"username": "leo", "password": "otra12345"}).status_code == 409
    assert client.post("/auth/register", json={"username": "eva", "password": "corta"}).status_code == 422


# --- Tareas ------------------------------------------------------------------


def test_listar(leo):
    tasks = leo.get("/tasks").json()
    assert len(tasks) == 60
    assert {"id", "title", "column", "priority", "labels", "assignee", "due_date"} <= tasks[0].keys()


def test_crear(leo):
    r = leo.post("/tasks", json={"title": "  Nueva tarea  ", "priority": "high", "labels": ["docs"]})
    assert r.status_code == 201
    task = r.json()
    assert task["title"] == "Nueva tarea"
    assert task["column"] == "todo"
    assert task["assignee"] == "leo"
    assert task["due_date"] is None
    assert any(t["id"] == task["id"] for t in leo.get("/tasks").json())


def test_crear_con_fecha_limite(leo):
    r = leo.post("/tasks", json={"title": "Con fecha", "due_date": "2027-01-15"})
    assert r.status_code == 201
    assert r.json()["due_date"] == "2027-01-15"


@pytest.mark.parametrize("title", ["", "   "])
def test_crear_con_titulo_vacio(leo, title):
    assert leo.post("/tasks", json={"title": title}).status_code == 422


def test_mover(leo):
    task = leo.post("/tasks", json={"title": "Mover"}).json()
    r = leo.patch(f"/tasks/{task['id']}", json={"column": "doing"})
    assert r.status_code == 200
    assert r.json()["column"] == "doing"
    r = leo.patch(f"/tasks/{task['id']}", json={"column": "done"})
    assert r.json()["column"] == "done"
    assert r.json()["completed_at"] is not None
    stored = next(t for t in leo.get("/tasks").json() if t["id"] == task["id"])
    assert stored["column"] == "done"


def test_mover_a_columna_invalida_o_inexistente(leo):
    assert leo.patch("/tasks/1", json={"column": "archivada"}).status_code == 422
    assert leo.patch("/tasks/9999", json={"column": "done"}).status_code == 404


def _column_ids(client, column):
    return [t["id"] for t in client.get("/tasks").json() if t["column"] == column]


def test_mover_sube_la_version(leo):
    task = leo.post("/tasks", json={"title": "Versiones"}).json()
    assert task["version"] == 1
    assert leo.patch(f"/tasks/{task['id']}", json={"column": "doing"}).json()["version"] == 2
    # Sin cambios no sube
    assert leo.patch(f"/tasks/{task['id']}", json={"column": "doing"}).json()["version"] == 2


def test_reordenar_dentro_de_la_columna(leo):
    ids = _column_ids(leo, "doing")
    first, last = ids[0], ids[-1]
    r = leo.patch(f"/tasks/{last}", json={"column": "doing", "before_id": first})
    assert r.status_code == 200
    assert _column_ids(leo, "doing") == [last, *ids[:-1]]
    # Y de vuelta al final
    leo.patch(f"/tasks/{last}", json={"column": "doing", "before_id": None})
    assert _column_ids(leo, "doing") == ids


def test_mover_a_otra_columna_en_una_posicion(leo):
    todo = _column_ids(leo, "todo")
    doing = _column_ids(leo, "doing")
    moved = todo[0]
    r = leo.patch(f"/tasks/{moved}", json={"column": "doing", "before_id": doing[1]})
    assert r.json()["column"] == "doing"
    assert _column_ids(leo, "doing") == [doing[0], moved, *doing[1:]]
    assert _column_ids(leo, "todo") == todo[1:]


def test_mover_al_final_de_otra_columna(leo):
    moved = _column_ids(leo, "todo")[0]
    r = leo.patch(f"/tasks/{moved}", json={"column": "done", "before_id": None})
    assert r.json()["completed_at"] is not None
    assert _column_ids(leo, "done")[-1] == moved


def test_reordenar_con_referencia_invalida(leo):
    todo, doing = _column_ids(leo, "todo"), _column_ids(leo, "doing")
    assert leo.patch(f"/tasks/{todo[0]}", json={"column": "doing", "before_id": todo[1]}).status_code == 422
    assert leo.patch(f"/tasks/{todo[0]}", json={"column": "doing", "before_id": 9999}).status_code == 422
    assert _column_ids(leo, "doing") == doing


def test_mover_despues_de_una_tarea(leo):
    todo, doing = _column_ids(leo, "todo"), _column_ids(leo, "doing")
    r = leo.patch(f"/tasks/{todo[0]}", json={"column": "doing", "after_id": doing[0]})
    assert r.status_code == 200
    assert _column_ids(leo, "doing") == [doing[0], todo[0], *doing[1:]]
    # Dentro de la misma columna, detrás de la última
    leo.patch(f"/tasks/{todo[0]}", json={"column": "doing", "after_id": doing[-1]})
    assert _column_ids(leo, "doing") == [*doing, todo[0]]


@pytest.mark.parametrize(
    "body",
    [
        {"column": "doing", "before_id": None, "after_id": 1},
        {"column": "doing", "after_id": None},
        {"column": "doing", "after_id": 9999},
    ],
)
def test_mover_despues_con_referencia_invalida(leo, body):
    assert leo.patch(f"/tasks/{_column_ids(leo, 'todo')[0]}", json=body).status_code == 422


# --- Paginación por columna --------------------------------------------------


def _pages(client, column, limit, **params):
    ids, after = [], {}
    while True:
        page = client.get(f"/columns/{column}/tasks", params={"limit": limit, **params, **after}).json()
        ids += [t["id"] for t in page["tasks"]]
        if len(page["tasks"]) < limit:
            return ids, page["total"]
        last = page["tasks"][-1]
        after = {"after_position": last["position"], "after_id": last["id"]}


@pytest.mark.parametrize("column", ["todo", "doing", "done"])
def test_paginas_de_una_columna_en_orden(leo, column):
    ids, total = _pages(leo, column, limit=7)
    assert ids == _column_ids(leo, column)
    assert total == len(ids)


def test_pagina_por_defecto_y_solo_total(leo):
    page = leo.get("/columns/todo/tasks").json()
    assert page["total"] == 25
    assert [t["id"] for t in page["tasks"]] == _column_ids(leo, "todo")
    assert leo.get("/columns/todo/tasks", params={"limit": 0}).json() == {"tasks": [], "total": 25}


def test_paginas_filtradas_por_usuario(leo):
    ids, total = _pages(leo, "todo", limit=1, assignee="leo")
    expected = [t["id"] for t in leo.get("/users/leo/tasks").json() if t["column"] == "todo"]
    assert ids == expected
    assert total == len(expected) > 1


def test_la_pagina_siguiente_no_repite_ni_salta_al_mover_las_anteriores(leo):
    ids = _column_ids(leo, "todo")
    first = leo.get("/columns/todo/tasks", params={"limit": 5}).json()["tasks"]
    # Alguien sube al principio una tarea de más abajo: lo cargado no cambia de orden
    leo.patch(f"/tasks/{ids[10]}", json={"column": "todo", "before_id": ids[0]})
    # La web se entera de la nueva posición de su última tarjeta por el WebSocket
    last = next(t for t in leo.get("/tasks").json() if t["id"] == first[-1]["id"])
    rest, _ = _pages(leo, "todo", limit=5, after_position=last["position"], after_id=last["id"])
    assert rest == [i for i in ids[5:] if i != ids[10]]


@pytest.mark.parametrize(
    "params",
    [{"limit": -1}, {"limit": 1001}, {"after_id": 3}, {"after_position": 3}],
)
def test_paginacion_con_parametros_invalidos(leo, params):
    assert leo.get("/columns/todo/tasks", params=params).status_code == 422
    assert leo.get("/columns/archivada/tasks").status_code == 422


def test_borrar_propia(leo):
    task = leo.post("/tasks", json={"title": "Borrar"}).json()
    assert leo.delete(f"/tasks/{task['id']}").status_code == 204
    assert all(t["id"] != task["id"] for t in leo.get("/tasks").json())
    assert leo.delete(f"/tasks/{task['id']}").status_code == 404


# --- Permisos ----------------------------------------------------------------


def test_no_se_puede_borrar_tarea_ajena(leo, ana):
    task = ana.post("/tasks", json={"title": "De Ana"}).json()
    assert leo.delete(f"/tasks/{task['id']}").status_code == 403
    assert any(t["id"] == task["id"] for t in ana.get("/tasks").json())
    assert ana.delete(f"/tasks/{task['id']}").status_code == 204


def test_no_se_puede_borrar_tarea_sin_asignar(leo):
    unassigned = next(t for t in leo.get("/tasks").json() if t["assignee"] is None)
    assert leo.delete(f"/tasks/{unassigned['id']}").status_code == 403


def test_tareas_de_usuario(leo):
    tasks = leo.get("/users/ana/tasks").json()
    assert len(tasks) == 8
    assert {t["assignee"] for t in tasks} == {"ana"}
    assert leo.get("/users/nadie/tasks").status_code == 404


def test_stats(leo):
    stats = leo.get("/stats").json()
    assert stats["by_status"] == {"todo": 25, "doing": 13, "done": 22}
    assert stats["by_user"] == {"ana": 8, "biel": 8, "leo": 14, "noa": 12}
    assert stats["unassigned"] == 18


# --- Tiempo real (WebSocket) -------------------------------------------------
#
# Todo se hace con un solo TestClient (`client`, sin cookies) y la cookie de cada
# usuario en la cabecera: así los sockets y las peticiones comparten el bucle de
# eventos, como en el servidor de verdad.


@pytest.fixture
def tokens(client):
    result = {}
    for name in ("leo", "ana"):
        r = client.post("/auth/login", json={"username": name, "password": PASSWORD})
        result[name] = {"cookie": f"sesion={r.cookies['sesion']}"}
    client.cookies.clear()
    return result


def _apply(state: dict, event: dict) -> None:
    """Lo mismo que hace la web: gana la versión más alta de cada tarea."""
    if event["type"] == "tasks.upserted":
        for t in event["tasks"]:
            if t["id"] not in state or state[t["id"]]["version"] <= t["version"]:
                state[t["id"]] = t
    else:
        state[event["id"]] = {"deleted": True, "version": event["version"]}


def test_ws_sin_sesion_se_cierra_con_1008(client):
    with client.websocket_connect("/ws") as ws, pytest.raises(WebSocketDisconnect) as exc:
        ws.receive_json()
    assert exc.value.code == 1008


def test_ws_con_origen_ajeno_se_rechaza(client, tokens):
    headers = {**tokens["leo"], "origin": "http://malicioso.example"}
    with (
        pytest.raises(WebSocketDisconnect) as exc,
        client.websocket_connect("/ws", headers=headers),
    ):
        pass
    assert exc.value.code == 1008


def test_ws_avisa_de_altas_movimientos_y_borrados(client, tokens):
    leo, ana = tokens["leo"], tokens["ana"]
    with (
        client.websocket_connect("/ws", headers={**leo, "origin": "http://testserver"}) as ws_leo,
        client.websocket_connect("/ws", headers=ana) as ws_ana,
    ):
        task = client.post("/tasks", json={"title": "En directo"}, headers=leo).json()
        for ws in (ws_leo, ws_ana):
            assert ws.receive_json() == {"type": "tasks.upserted", "tasks": [task]}

        moved = client.patch(f"/tasks/{task['id']}", json={"column": "doing"}, headers=ana).json()
        for ws in (ws_leo, ws_ana):
            assert ws.receive_json() == {"type": "tasks.upserted", "tasks": [moved]}

        # Al reordenar llegan todas las tareas que cambian de posición
        first = next(t for t in client.get("/tasks", headers=ana).json() if t["column"] == "doing")
        client.patch(f"/tasks/{task['id']}", json={"column": "doing", "before_id": first["id"]}, headers=ana)
        for ws in (ws_leo, ws_ana):
            changed = ws.receive_json()["tasks"]
            assert {task["id"], first["id"]} <= {t["id"] for t in changed}

        assert client.delete(f"/tasks/{task['id']}", headers=leo).status_code == 204
        for ws in (ws_leo, ws_ana):
            event = ws.receive_json()
            assert event["type"] == "task.deleted"
            assert event["id"] == task["id"]


def test_movimientos_simultaneos_gana_el_ultimo(client, tokens):
    """Leo y Ana mueven a la vez la misma tarjeta a columnas distintas.

    Sea cual sea el orden en que se aplican las peticiones y llegan los eventos,
    todos acaban viendo la columna del último movimiento, que es la que queda
    guardada en la base de datos.
    """
    leo, ana = tokens["leo"], tokens["ana"]
    task = client.post("/tasks", json={"title": "Disputada"}, headers=leo).json()
    columns = ("todo", "doing", "done")

    with (
        client.websocket_connect("/ws", headers=leo) as ws_leo,
        client.websocket_connect("/ws", headers=ana) as ws_ana,
        ThreadPoolExecutor(max_workers=2) as pool,
    ):
        views = {"leo": {task["id"]: task}, "ana": {task["id"]: task}}
        current = task["column"]
        for _ in range(10):
            targets = [c for c in columns if c != current]
            barrier = threading.Barrier(2)

            def move(headers, column, barrier=barrier):
                barrier.wait()
                r = client.patch(f"/tasks/{task['id']}", json={"column": column}, headers=headers)
                return r.json()

            results = list(pool.map(move, (leo, ana), targets))

            # Los dos movimientos cambian de columna: llegan dos eventos a cada socket.
            for name, ws in (("leo", ws_leo), ("ana", ws_ana)):
                for _ in range(2):
                    _apply(views[name], ws.receive_json())

            stored = next(t for t in client.get("/tasks", headers=leo).json() if t["id"] == task["id"])
            last = max(results, key=lambda t: t["version"])
            assert sorted(r["version"] for r in results) == [stored["version"] - 1, stored["version"]]
            assert stored["column"] == last["column"]
            for view in views.values():
                assert view[task["id"]]["column"] == stored["column"]
                assert view[task["id"]]["version"] == stored["version"]
            current = stored["column"]
