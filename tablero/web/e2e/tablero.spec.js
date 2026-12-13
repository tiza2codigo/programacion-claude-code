import { expect, test } from '@playwright/test'
import { card, column, dragToColumn, login, newPage, TALL_VIEWPORT } from './helpers.js'

test.use({ viewport: TALL_VIEWPORT })

test('leo mueve una tarea a Hecho y sigue ahí al recargar', async ({ page }) => {
  await login(page, 'leo')

  const title = 'Mejorar el formulario de registro'
  const card = (col) => column(page, col).getByTestId('task-card').filter({ hasText: title })

  await expect(card('Por hacer')).toBeVisible()
  const doneCount = Number(await column(page, 'Hecho').getByTestId('column-count').textContent())

  await card('Por hacer').getByRole('button', { name: `Mover «${title}» a En curso` }).click()
  await expect(card('En curso')).toBeVisible()
  await card('En curso').getByRole('button', { name: `Mover «${title}» a Hecho` }).click()
  await expect(card('Hecho')).toBeVisible()
  await expect(card('Por hacer')).toHaveCount(0)
  await expect(column(page, 'Hecho').getByTestId('column-count')).toHaveText(String(doneCount + 1))

  await page.reload()
  await expect(page.getByTestId('current-user')).toHaveText('Leo')
  await expect(card('Hecho')).toBeVisible()
  await expect(card('Por hacer')).toHaveCount(0)
  await expect(card('En curso')).toHaveCount(0)
})

test('el interruptor «Solo las mías» filtra por usuario (leo y ana)', async ({ browser }) => {
  for (const user of ['leo', 'ana']) {
    const context = await browser.newContext()
    const page = await context.newPage()
    await login(page, user)

    const cards = page.getByTestId('task-card')
    const mine = cards.filter({ has: page.getByRole('img', { name: `Asignada a ${user}`, exact: true }) })
    const total = await cards.count()
    const own = await mine.count()
    expect(own).toBeGreaterThan(0)
    expect(own).toBeLessThan(total)

    const toggle = page.getByRole('switch', { name: 'Solo las mías' })
    await expect(toggle).toHaveAttribute('aria-checked', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', 'true')
    await expect(cards).toHaveCount(own)
    await expect(mine).toHaveCount(own)

    await toggle.click()
    await expect(cards).toHaveCount(total)
    await context.close()
  }
})

test('arrastrar una tarjeta a otra columna, en una posición concreta, y sigue ahí al recargar', async ({ page }) => {
  await login(page, 'leo')
  const title = 'Implementar la búsqueda'
  const doing = column(page, 'En curso')
  const before = Number(await doing.getByTestId('column-count').textContent())
  const first = doing.getByTestId('task-card').first()

  // Se suelta sobre la mitad de arriba de la primera tarjeta: queda la primera.
  await card(column(page, 'Por hacer'), title).dragTo(first, { targetPosition: { x: 20, y: 4 } })
  await expect(doing.getByTestId('column-count')).toHaveText(String(before + 1))
  await expect(doing.getByTestId('task-card').first()).toContainText(title)
  await expect(card(column(page, 'Por hacer'), title)).toHaveCount(0)

  // Reordenar dentro de la misma columna: sobre la mitad de abajo de la última, al final
  const last = doing.getByTestId('task-card').last()
  const { height } = await last.boundingBox()
  await card(doing, title).dragTo(last, { targetPosition: { x: 20, y: height - 4 } })
  await expect(doing.getByTestId('task-card').last()).toContainText(title)

  await page.reload()
  await expect(doing.getByTestId('task-card').last()).toContainText(title)
  await expect(doing.getByTestId('column-count')).toHaveText(String(before + 1))
})

test('los cambios de un usuario aparecen en el navegador de otro sin recargar', async ({ browser }) => {
  const [leo, ana] = await Promise.all([newPage(browser, 'leo'), newPage(browser, 'ana')])
  const title = 'Implementar la carga de archivos'

  await dragToColumn(card(column(leo, 'Por hacer'), title), column(leo, 'Hecho'))
  await expect(card(column(ana, 'Hecho'), title)).toBeVisible()
  await expect(card(column(ana, 'Por hacer'), title)).toHaveCount(0)

  const created = 'Creada mientras Ana mira'
  const r = await leo.request.post('/api/tasks', { data: { title: created } })
  expect(r.ok()).toBeTruthy()
  await expect(card(column(ana, 'Por hacer'), created)).toBeVisible()

  await Promise.all([leo.context().close(), ana.context().close()])
})

test('si dos personas mueven la misma tarjeta a la vez, todos acaban viéndola en la misma columna', async ({
  browser,
}) => {
  const [leo, ana] = await Promise.all([newPage(browser, 'leo'), newPage(browser, 'ana')])
  const title = 'Documentar el modo oscuro'
  // null si justo en ese momento React está pasando la tarjeta de una columna a otra
  const columnOf = (page) =>
    card(page.locator('main'), title)
      .evaluate((el) => el.closest('section')?.dataset.column ?? null)
      .catch(() => null)

  // A la vez: Leo la lleva a «En curso» y Ana a «Hecho».
  await Promise.all([
    dragToColumn(card(column(leo, 'Por hacer'), title), column(leo, 'En curso')),
    dragToColumn(card(column(ana, 'Por hacer'), title), column(ana, 'Hecho')),
  ])

  // Gana el último movimiento que aplicó el servidor; los dos navegadores convergen.
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([columnOf(leo), columnOf(ana)])
      return a === b && a !== 'todo' ? a : `leo=${a} ana=${b}`
    })
    .toMatch(/^(doing|done)$/)
  const final = await columnOf(leo)

  // Y es lo que hay guardado: un tercer navegador que entra ahora ve lo mismo.
  const noa = await newPage(browser, 'noa')
  expect(await columnOf(noa)).toBe(final)
  await expect(card(column(noa, 'Por hacer'), title)).toHaveCount(0)

  await Promise.all([leo, ana, noa].map((p) => p.context().close()))
})
