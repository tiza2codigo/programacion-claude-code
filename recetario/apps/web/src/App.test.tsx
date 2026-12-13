import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from './test/render.tsx';

function navLinks(name: string) {
  const nav = screen.getByRole('navigation', { name });
  return within(nav)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

describe('App navigation', () => {
  it('R2: shows the navigation in Spanish', () => {
    renderApp('es');
    expect(navLinks('Navegación principal')).toEqual([
      'Catálogo',
      'Plan',
      'Compra',
      'Nevera',
      'Ajustes',
    ]);
  });

  it('R2: shows the navigation in English', () => {
    renderApp('en');
    expect(navLinks('Main navigation')).toEqual([
      'Catalog',
      'Plan',
      'Shopping',
      'Fridge',
      'Settings',
    ]);
  });

  it('D19: opens the catalog by default', () => {
    renderApp('es');
    expect(screen.getByRole('heading', { level: 1, name: 'Catálogo' })).toBeInTheDocument();
  });

  it('D19: each navigation link opens its screen', async () => {
    const user = userEvent.setup();
    renderApp('en');
    for (const name of ['Plan', 'Shopping', 'Fridge', 'Settings', 'Catalog']) {
      await user.click(screen.getByRole('link', { name }));
      expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument();
      expect(screen.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });
});
