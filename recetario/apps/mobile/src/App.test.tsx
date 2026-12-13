import { fireEvent, screen } from 'expo-router/testing-library';
import { renderApp } from './test/render.tsx';

const TABS_ES = ['Catálogo', 'Plan', 'Compra', 'Nevera', 'Ajustes'];
const TABS_EN = ['Catalog', 'Plan', 'Shopping', 'Fridge', 'Settings'];

describe('App navigation', () => {
  it('R2: shows the tabs in Spanish', async () => {
    await renderApp('/', { language: 'es' });
    for (const label of TABS_ES) expect(await screen.findByLabelText(label)).toBeOnTheScreen();
  });

  it('R2: shows the tabs in English', async () => {
    await renderApp('/', { language: 'en' });
    for (const label of TABS_EN) expect(await screen.findByLabelText(label)).toBeOnTheScreen();
  });

  it('D19: with a server configured, opens the catalog', async () => {
    const app = await renderApp('/');
    expect(await screen.findByRole('header', { name: 'Catálogo' })).toBeOnTheScreen();
    expect(app.getPathname()).toBe('/catalog');
  });

  it('D19: each tab opens its screen', async () => {
    const app = await renderApp('/');
    await screen.findByRole('header', { name: 'Catálogo' });
    for (const [label, pathname] of [
      ['Plan', '/plan'],
      ['Compra', '/shopping'],
      ['Nevera', '/fridge'],
      ['Ajustes', '/settings'],
    ] as const) {
      await fireEvent.press(screen.getByLabelText(label));
      expect(await screen.findByRole('header', { name: label })).toBeOnTheScreen();
      expect(app.getPathname()).toBe(pathname);
    }
  });
});
