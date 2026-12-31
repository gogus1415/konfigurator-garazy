import { useCallback, useEffect, useState } from 'react';
import { api, setAdminTenant, type Me } from './lib/api';
import { useRoute } from './lib/router';
import { Login } from './views/Login';
import { Reset } from './views/Reset';
import { Home } from './views/Home';
import { InquiryList } from './views/InquiryList';
import { InquiryDetail } from './views/InquiryDetail';
import { CustomerDetail } from './views/CustomerDetail';
import { CustomerList } from './views/CustomerList';
import { DemoNotice } from './components/DemoNotice';
import { TopBar } from './components/TopBar';
import { QuoteEditor } from './views/QuoteEditor';
import { QuoteList } from './views/QuoteList';
import { Settings } from './views/Settings';
import { Leads } from './views/Leads';
import { AdminTenant, AdminTenants } from './views/Admin';

export function App() {
  const route = useRoute();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [tenant, setTenant] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const m = await api<Me>('/auth/me');
      if (m.user.role === 'admin') {
        const slug = localStorage.getItem('panel-admin-tenant') ?? m.tenants[0]?.slug ?? null;
        setAdminTenant(slug);
        setTenant(slug);
      }
      setMe(m);
    } catch {
      setMe(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const out = () => setMe(null);
    window.addEventListener('panel:logout', out);
    return () => window.removeEventListener('panel:logout', out);
  }, [refresh]);

  if (route.path[0] === 'reset' && route.path[1]) return <Reset token={route.path[1]} />;
  if (me === undefined) return <div className="boot" aria-busy="true" />;
  if (me === null) return <Login onLoggedIn={refresh} />;

  const chooseTenant = (slug: string) => {
    localStorage.setItem('panel-admin-tenant', slug);
    setAdminTenant(slug);
    setTenant(slug);
  };

  const first = route.path[0] ?? '';

  return (
    <div className="app">
      <TopBar
        me={me}
        tenant={tenant}
        section={first}
        onTenant={chooseTenant}
        onLogout={() => setMe(null)}
      />
      {me.user.role === 'demo' && me.tenant && <DemoNotice tenant={me.tenant.slug} />}
      <main className="main" key={tenant ?? ''}>
        {route.path[0] === 'admin' && me.user.role === 'admin' ? (
          route.path[1] ? (
            <AdminTenant slug={route.path[1]} />
          ) : (
            <AdminTenants />
          )
        ) : first === 'leads' && me.user.role === 'admin' ? (
          <Leads />
        ) : route.path[0] === 'inquiries' && route.path[1] ? (
          <InquiryDetail id={route.path[1]} />
        ) : first === 'inquiries' ? (
          <InquiryList query={route.query} />
        ) : first === 'quotes' && route.path[1] ? (
          <QuoteEditor key={route.path[1]} id={route.path[1]} />
        ) : first === 'quotes' ? (
          <QuoteList query={route.query} />
        ) : first === 'customers' && route.path[1] ? (
          <CustomerDetail key={route.path[1]} id={route.path[1]} />
        ) : first === 'customers' ? (
          <CustomerList query={route.query} />
        ) : first === 'settings' ? (
          <Settings demo={me.user.role === 'demo'} />
        ) : (
          <Home query={route.query} />
        )}
      </main>
    </div>
  );
}
