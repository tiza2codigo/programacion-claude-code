// Tema claro/oscuro: se carga en <head> (sin defer) para aplicar el tema
// guardado antes de pintar la página y evitar un parpadeo.
(function () {
  var STORAGE_KEY = "theme";
  var root = document.documentElement;
  var prefersDark = window.matchMedia("(prefers-color-scheme: dark)");

  function getStored() {
    try {
      var value = localStorage.getItem(STORAGE_KEY);
      return value === "light" || value === "dark" ? value : null;
    } catch (error) {
      return null; // localStorage no disponible (p. ej. modo privado estricto)
    }
  }

  function store(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      // Si no se puede guardar, el cambio vale solo para esta visita.
    }
  }

  function currentTheme() {
    return root.dataset.theme || (prefersDark.matches ? "dark" : "light");
  }

  var stored = getStored();
  if (stored) {
    root.dataset.theme = stored;
  }

  document.addEventListener("DOMContentLoaded", function () {
    var button = document.querySelector(".theme-toggle");
    var label = button && button.querySelector(".theme-toggle-label");
    if (!button || !label) return;

    // El botón indica el tema al que cambia: en oscuro dice «Tema claro».
    function sync() {
      var next = currentTheme() === "dark" ? "light" : "dark";
      button.dataset.next = next;
      label.textContent = next === "dark" ? "Tema oscuro" : "Tema claro";
    }

    button.addEventListener("click", function () {
      var next = currentTheme() === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      store(next);
      sync();
    });

    // Si no hay elección guardada, seguir los cambios del sistema.
    prefersDark.addEventListener("change", sync);

    sync();
    button.hidden = false; // sin JS el botón no serviría, así que empieza oculto
  });
})();
