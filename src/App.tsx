import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Redirect, Route, Switch, useLocation } from 'wouter';
import { Layout } from './components/Layout';
import { OfflineNote, Splash } from './components/Splash';
import { LoadError, Skeleton } from './components/ui';
import { I18nProvider, useI18n } from './i18n';
import { DataProvider } from './lib/data';
import { keepLanguage, useLanguage } from './lib/language';
import { SessionProvider, useSession } from './lib/session';
import { Auth } from './pages/Auth';
import { Categories } from './pages/Categories';
import { History } from './pages/History';
import { NotFound, Privacy, PublicFrame } from './pages/Info';
import { Overview } from './pages/Overview';
import { Account, Settings } from './pages/Settings';
import { Stats } from './pages/Stats';

/** Only the owner ever downloads this page. */
const Admin = lazy(() => import('./pages/Admin'));

/** Pages of the app; without an account they lead to the sign-in, any other address does not exist. */
const PRIVATE = ['/', '/income', '/expenses', '/stats', '/categories', '/settings', '/account'];

function PageTitle() {
  const { t } = useI18n();
  const { user } = useSession();
  const [path] = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = user
      ? { '/privacy': t('privacy.title'), '/': t('nav.overview'), '/income': t('nav.income'), '/expenses': t('nav.expenses'), '/categories': t('nav.categories'), '/stats': t('nav.stats'), '/settings': t('nav.settings'), '/account': t('settings.manage'), ...(user.admin ? { '/admin': t('admin.title') } : {}) }
      : { '/privacy': t('privacy.title'), '/login': t('app.tagline'), '/register': t('auth.register'), '/recover': t('recovery.title') };
    document.title = `${titles[path] ?? t(PRIVATE.includes(path) ? 'app.tagline' : 'notFound.title')} · ${t('app.name')}`;
  }, [path, t, user]);
  return null;
}

/** A mistake in one page must not leave an empty screen. */
class Crash extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  override render() {
    return this.state.crashed ? <LoadError code="crashed" onRetry={() => window.location.reload()} /> : this.props.children;
  }
}

/** The pages of the bar. On a phone two of them are on the screen while a finger moves. */
const pageAt = (path: string) => path === '/income' ? <History key="income" type="income" />
  : path === '/expenses' ? <History key="expense" type="expense" />
  : path === '/stats' ? <Stats /> : <Overview />;

function Pages() {
  const { user, error, retry } = useSession();
  const [path] = useLocation();
  if (user === undefined) return error ? <LoadError code={error} onRetry={retry} /> : null;
  if (user === null) {
    // One window for both, so only its form changes.
    if (path === '/login' || path === '/register' || path === '/recover') return <Auth mode={path === '/login' ? 'login' : path === '/recover' ? 'recover' : 'register'} />;
    return (
      <Switch>
        <Route path="/privacy"><PublicFrame><Privacy /></PublicFrame></Route>
        <Route>{PRIVATE.includes(path) ? <Redirect to="/login" replace /> : <PublicFrame><NotFound /></PublicFrame>}</Route>
      </Switch>
    );
  }
  return (
    // The key drops everything one person loaded before another one signs in.
    <DataProvider key={user.id}>
      <Layout pageAt={pageAt}>
        <Switch>
          {/* The pages of the bar are drawn by the layout. */}
          <Route path="/categories"><Categories /></Route>
          <Route path="/settings"><Settings /></Route>
          <Route path="/account"><Account /></Route>
          <Route path="/privacy"><Privacy /></Route>
          {user.admin === 1 && <Route path="/admin"><Suspense fallback={<Skeleton rows={6} />}><Admin /></Suspense></Route>}
          <Route path="/login"><Redirect to="/" replace /></Route>
          <Route path="/register"><Redirect to="/" replace /></Route>
          <Route path="/recover"><Redirect to="/" replace /></Route>
          <Route><NotFound /></Route>
        </Switch>
      </Layout>
    </DataProvider>
  );
}

function Localized() {
  const { user, error } = useSession();
  const language = useLanguage();
  // After signing out the page stays in the language of the account.
  useEffect(() => { if (user) keepLanguage(user.locale); }, [user]);
  return (
    <I18nProvider locale={user?.locale ?? language}>
      <PageTitle />
      <Crash><Pages /></Crash>
      <OfflineNote />
      <Splash ready={user !== undefined || Boolean(error)} />
    </I18nProvider>
  );
}

export const App = () => (
  <SessionProvider>
    <Localized />
  </SessionProvider>
);
