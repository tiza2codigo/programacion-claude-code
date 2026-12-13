import { expect } from '@playwright/test'

export const PASSWORD = 'cambiame123'

export async function login(page, username, password = PASSWORD) {
  await page.goto('/')
  await page.getByLabel('Usuario').fill(username)
  await page.getByLabel('Contraseña').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByTestId('current-user')).toBeVisible()
  await expect(page.getByTestId('task-card').first()).toBeVisible()
}

export function column(page, name) {
  return page.getByRole('region', { name })
}

// Tarjeta con ese título exacto dentro de `scope` (una columna o la página)
export function card(scope, title) {
  return scope
    .getByTestId('task-card')
    .filter({ has: scope.page().getByRole('heading', { name: title, exact: true }) })
}

// Ventana alta para que origen y destino de un arrastre se vean a la vez: si
// Playwright tiene que desplazar la página a mitad de arrastre, Chromium empieza
// a arrastrar la tarjeta que haya quedado debajo del puntero.
export const TALL_VIEWPORT = { width: 1280, height: 3200 }

// Suelta `source` cerca de la parte de arriba de la columna (debajo del título)
export function dragToColumn(source, target) {
  return source.dragTo(target, { targetPosition: { x: 40, y: 60 } })
}

// Página en un contexto propio (cookies separadas) con el usuario ya dentro
export async function newPage(browser, username) {
  const context = await browser.newContext({ viewport: TALL_VIEWPORT })
  const page = await context.newPage()
  await login(page, username)
  return page
}
