import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Redirect, Route, Switch, useLocation } from 'wouter';
import { PRIVATE_PAGES } from '../shared/pages';
import { Layout } from './components/Layout';
import { VerifyGate } from './components/Verified';
import { OfflineNote, Refused } from './components/Offline';
import { Splash } from './components/Splash';
import { LoadError, Skeleton } from './components/ui';
import { I18nProvider, useI18n } from './i18n';
import { DataProvider } from './lib/data';
import { hasBeenHere } from './lib/early';
import { keepLanguage, useLanguage } from './lib/language';
import { SessionProvider, useSession } from './lib/session';
import { Auth } from './pages/Auth';
import { Categories } from './pages/Categories';
import { History } from './pages/History';
import { NotFound, Privacy, PublicFrame } from './pages/Info';
import { Overview } from './pages/Overview';
import { Plans } from './pages/Plans';
import { Account, Settings } from './pages/Settings';
import { Stats } from './pages/Stats';

/** Only the owner ever downloads this page. */
const Admin = lazy(() => import('./pages/Admin'));

function PageTitle() {
  const { t } = useI18n();
  const { user } = useSession();
  const [path] = useLocation();
  useEffect(() => {
    const titles: Record<string, string> = user
      ? { '/privacy': t('privacy.title'), '/': t('nav.overview'), '/income': t('nav.income'), '/expenses': t('nav.expenses'), '/categories': t('nav.categories'), '/plans': t('plans.title'), '/stats': t('nav.stats'), '/settings': t('nav.settings'), '/account': t('settings.manage'), ...(user.admin ? { '/admin': t('admin.title') } : {}) }
      : { '/privacy': t('privacy.title'), '/login': t('app.tagline'), '/register': t('auth.register'), '/recover': t('recovery.title') };
    document.title = `${titles[path] ?? t(PRIVATE_PAGES.includes(path) ? 'app.tagline' : 'notFound.title')} · ${t('app.name')}`;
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

/** Every other page. The path is given, because the settings are still drawn while they leave the screen. */
const otherAt = (path: string, admin: boolean) => (
  <Switch location={path}>
    <Route path="/categories"><Categories /></Route>
    <Route path="/plans"><Plans /></Route>
    <Route path="/settings"><Settings /></Route>
    <Route path="/account"><Account /></Route>
    <Route path="/privacy"><Privacy /></Route>
    {admin && <Route path="/admin"><Suspense fallback={<Skeleton rows={6} />}><Admin /></Suspense></Route>}
    <Route path="/login"><Redirect to="/" replace /></Route>
    <Route path="/register"><Redirect to="/" replace /></Route>
    <Route path="/recover"><Redirect to="/" replace /></Route>
    <Route><NotFound /></Route>
  </Switch>
);

function Pages() {
  const { user, error, expired, retry } = useSession();
  const [path] = useLocation();
  if (user === undefined) return error ? <LoadError code={error} onRetry={retry} /> : null;
  const entering = path === '/login' || path === '/register' || path === '/recover';
  // One window for all, so only its form changes. Over it a new account confirms its email.
  if (user?.locked || (user === null && entering)) {
    return (
      <>
        <Auth mode={path === '/register' ? 'register' : path === '/recover' ? 'recover' : 'login'} />
        {user && <VerifyGate />}
      </>
    );
  }
  if (user === null) {
    return (
      <Switch>
        <Route path="/privacy"><PublicFrame><Privacy /></PublicFrame></Route>
        <Route>{PRIVATE_PAGES.includes(path) ? <Redirect to={expired || hasBeenHere() ? '/login' : '/register'} replace /> : <PublicFrame><NotFound /></PublicFrame>}</Route>
      </Switch>
    );
  }
  return (
    // The key drops everything one person loaded before another one signs in.
    <DataProvider key={user.id}>
      <Layout pageAt={pageAt} otherAt={otherAt} />
      <Refused />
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
