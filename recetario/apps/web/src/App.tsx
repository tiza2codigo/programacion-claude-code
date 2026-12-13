import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router';
import type { MessageKey } from '@recetario/client';
import { useI18n } from './i18n.tsx';
import { CatalogPage } from './pages/CatalogPage.tsx';
import { FridgePage } from './pages/FridgePage.tsx';
import { PlanPage } from './pages/PlanPage.tsx';
import { RecipePage } from './pages/RecipePage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { ShoppingPage } from './pages/ShoppingPage.tsx';

export const NAV_ITEMS: ReadonlyArray<{ path: string; label: MessageKey }> = [
  { path: '/catalog', label: 'nav.catalog' },
  { path: '/plan', label: 'nav.plan' },
  { path: '/shopping', label: 'nav.shopping' },
  { path: '/fridge', label: 'nav.fridge' },
  { path: '/settings', label: 'nav.settings' },
];

function Layout() {
  const { t } = useI18n();
  return (
    <>
      <header>
        <p>{t('app.title')}</p>
        <nav aria-label={t('nav.label')}>
          <ul>
            {NAV_ITEMS.map((item) => (
              <li key={item.path}>
                <NavLink to={item.path}>{t(item.label)}</NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

/** `vision`: si hay servicio de visión; la versión publicada no lo tiene (D22). */
export function App({ vision = true }: { vision?: boolean }) {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/catalog" replace />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="catalog/:recipeId" element={<RecipePage />} />
        <Route path="plan" element={<PlanPage />} />
        <Route path="shopping" element={<ShoppingPage />} />
        <Route path="fridge" element={<FridgePage vision={vision} />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/catalog" replace />} />
      </Route>
    </Routes>
  );
}
