import { useEffect } from 'react';
import { Link, Redirect, Route, Switch, useLocation } from 'wouter';
import { Layout } from './components/Layout';
import { LoadError } from './components/ui';
import { I18nProvider, useI18n } from './i18n';
import { DataProvider } from './lib/data';
import { SessionProvider, useSession } from './lib/session';
import { Auth } from './pages/Auth';
import { Categories } from './pages/Categories';
import { History } from './pages/History';
import { Overview } from './pages/Overview';
import { Settings } from './pages/Settings';

function NotFound() {
  const { t } = useI18n();
  return (
    <div className="empty">
      <h1>{t('notFound.title')}</h1>
      <Link href="/" className="btn btn--line">{t('notFound.back')}</Link>
    </div>
  );
}

function PageTitle() {
  const { t } = useI18n();
  const { user } = useSession();
  const [path] = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = user
      ? { '/': t('nav.overview'), '/income': t('nav.income'), '/expenses': t('nav.expenses'), '/categories': t('nav.categories'), '/settings': t('nav.settings') }
      : { '/login': t('auth.signIn'), '/register': t('auth.register') };
    document.title = `${titles[path] ?? t('app.tagline')} · ${t('app.name')}`;
  }, [path, t, user]);
  return null;
}

function Pages() {
  const { user, error, retry } = useSession();
  if (user === undefined) return error ? <LoadError code={error} onRetry={retry} /> : null;
  if (user === null) {
    return (
      <Switch>
        <Route path="/login"><Auth key="login" mode="login" /></Route>
        <Route path="/register"><Auth key="register" mode="register" /></Route>
        <Route><Redirect to="/login" replace /></Route>
      </Switch>
    );
  }
  return (
    // The key drops everything one person loaded before another one signs in.
    <DataProvider key={user.id}>
      <Layout>
        <Switch>
          <Route path="/"><Overview /></Route>
          <Route path="/income"><History key="income" type="income" /></Route>
          <Route path="/expenses"><History key="expense" type="expense" /></Route>
          <Route path="/categories"><Categories /></Route>
          <Route path="/settings"><Settings /></Route>
          <Route path="/login"><Redirect to="/" replace /></Route>
          <Route path="/register"><Redirect to="/" replace /></Route>
          <Route><NotFound /></Route>
        </Switch>
      </Layout>
    </DataProvider>
  );
}

function Localized() {
  const { user } = useSession();
  return (
    <I18nProvider locale={user?.locale ?? 'en'}>
      <PageTitle />
      <Pages />
    </I18nProvider>
  );
}

export const App = () => (
  <SessionProvider>
    <Localized />
  </SessionProvider>
);
