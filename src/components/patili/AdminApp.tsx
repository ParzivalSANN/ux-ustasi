'use client';

import * as React from 'react';

import { accentBtn, btn, ghostBtn } from '@/components/patili/ui';
import type { AdminApi, Dashboard, DonationRow, MapView, ModerationItem } from '@/lib/patili/admin';
import { can, DEMO_USERS, MockAuthProvider, type AdminAction, type Session } from '@/lib/patili/auth';
import { ANIMAL_RULES, COMPONENT_BY_ID, DONATION_AMOUNTS, PLOT_COMPONENTS, PLOT_PACKAGES, type CatalogState, type ComponentId } from '@/lib/patili/config';
import { DONATION_STEPS, nextStep, type DonationStep } from '@/lib/patili/donation';
import { t } from '@/lib/patili/i18n';
import { addressCode, parseAddressCode } from '@/lib/patili/layout';
import type { AuditEntry, Revocation } from '@/lib/patili/mock-db';
import { ORG_TYPES, validateOrganization, type Organization, type OrganizationInput, type OrgType } from '@/lib/patili/organizations';
import type { ApiResult } from '@/lib/patili/service';
import { createAdminApi } from '@/lib/patili/store';

const a = t.admin;
const card = 'rounded-2xl bg-white p-4 dark:bg-[#2b241f]';
const muted = 'text-[#5b4a3a] dark:text-[#c9b8a4]';
const input = 'min-h-[44px] w-full rounded-xl border border-[#cdbba3] bg-white px-3 text-[#2b2118] dark:border-[#6b5d50] dark:bg-[#1c1714] dark:text-[#f5ede3]';
const th = 'border-b border-[#e6d9c6] px-2 py-2 text-left text-xs font-extrabold dark:border-[#4a4038]';
const td = 'border-b border-[#f0e6d8] px-2 py-2 align-top dark:border-[#3a322b]';
const money = (n: number) => t.common.currency(n);
const date = (iso: string) => new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });

const TABS = [
  ['dashboard', 'dashboard.view'],
  ['donations', 'donations.view'],
  ['orgs', 'orgs.edit'],
  ['catalog', 'catalog.edit'],
  ['map', 'map.lock'],
  ['moderation', 'moderation.decide'],
  ['audit', 'audit.view'],
] as const satisfies readonly (readonly [keyof typeof a.tabs, AdminAction])[];
type Tab = (typeof TABS)[number][0];

interface Ctx {
  api: AdminApi;
  session: Session;
  /** Sonucu bildirir (hata ya da onay mesajı); başarılıysa true */
  run: (p: Promise<ApiResult<unknown>>, okMsg?: string) => Promise<boolean>;
}
const AdminCtx = React.createContext<Ctx | null>(null);
const useAdmin = () => React.useContext(AdminCtx)!;

/** Sekme verisini yükler; `reload` işlemlerden sonra çağrılır. */
function useLoad<T>(fn: (c: Ctx) => Promise<ApiResult<T>>, deps: unknown[] = []) {
  const ctx = useAdmin();
  const [data, setData] = React.useState<T | null>(null);
  const [n, setN] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    void fn(ctx).then((r) => live && r.ok && setData(r.data));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, ...deps]);
  return [data, () => setN((x) => x + 1)] as const;
}

export function AdminApp() {
  const [auth] = React.useState(() => (typeof window === 'undefined' ? null : new MockAuthProvider(window.localStorage)));
  const [api, setApi] = React.useState<AdminApi | null>(null);
  const [session, setSession] = React.useState<Session | null | undefined>(undefined);
  const [tab, setTab] = React.useState<Tab>('dashboard');
  const [flash, setFlash] = React.useState<{ ok: boolean; text: string } | null>(null);

  // Mock veri üretimi (4.000 arsa) yalnızca oturum varken: giriş ekranı hafif kalır
  React.useEffect(() => {
    void auth?.getSession().then((s) => {
      if (s) setApi(createAdminApi());
      setSession(s);
    });
  }, [auth]);

  const run = React.useCallback(async (p: Promise<ApiResult<unknown>>, okMsg?: string) => {
    const r = await p;
    setFlash(r.ok ? (okMsg ? { ok: true, text: okMsg } : null) : { ok: false, text: r.error.message });
    return r.ok;
  }, []);

  if (session === undefined || !auth) return <p className="mx-auto max-w-3xl px-4 sm:px-8">{a.loading}</p>;

  if (!session || !api) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 pb-8 sm:px-8">
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
          {DEMO_USERS.map((u) => (
            <li key={u.userId} className={`${card} flex flex-col gap-2`}>
              <b>{u.name}</b>
              <span className="text-xs font-bold text-[#8a4209] dark:text-[#ffb37a]">{a.roles[u.role]}</span>
              <span className={`flex-1 text-sm ${muted}`}>{a.roleHelp[u.role]}</span>
              <button
                type="button"
                className={accentBtn}
                onClick={async () => {
                  const r = await auth.signIn(u.userId);
                  if (!r.ok) return;
                  const next = api ?? createAdminApi();
                  await next.logAuth(r.data, 'auth.signIn');
                  setApi(next);
                  setTab('dashboard');
                  setSession(r.data);
                }}
              >
                {a.signIn}
              </button>
            </li>
          ))}
        </ul>
        <a href="/patili-arsalar" className="inline-block min-h-[44px] py-2 font-bold text-[#8a4209] dark:text-[#ffb37a]">
          {a.backToVillage}
        </a>
      </main>
    );
  }

  const tabs = TABS.filter(([, action]) => can(session, action));
  return (
    <AdminCtx.Provider value={{ api, session, run }}>
      <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-6">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="m-0 mr-auto text-xl font-bold sm:text-2xl" style={{ fontFamily: 'var(--font-fredoka)' }}>
            🐾 {a.title}
          </h1>
          <span className="text-sm">
            <b>{session.name}</b> · {a.roles[session.role]}
          </span>
          <a href="/patili-arsalar" className={`${ghostBtn} inline-flex items-center`}>
            {a.backToVillage}
          </a>
          <button
            type="button"
            className={ghostBtn}
            onClick={async () => {
              await api.logAuth(session, 'auth.signOut');
              await auth.signOut();
              setSession(null);
            }}
          >
            {a.signOut}
          </button>
        </header>
        <p className={`m-0 text-xs ${muted}`}>{a.sampleNote}</p>
        <nav aria-label={a.tabsLabel} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
          {tabs.map(([id]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              className={`${btn} ${tab === id ? 'bg-[#2b2118] text-white dark:bg-[#f5ede3] dark:text-[#2b2118]' : 'bg-white text-[#2b2118] dark:bg-[#2b241f] dark:text-[#f5ede3]'}`}
              onClick={() => {
                setFlash(null);
                setTab(id);
              }}
            >
              {a.tabs[id]}
            </button>
          ))}
        </nav>
        <p role="status" aria-live="polite" className={`m-0 min-h-0 text-sm font-bold empty:hidden ${flash?.ok ? 'text-[#2f6b1f] dark:text-[#a9d774]' : 'text-[#8a2a0a] dark:text-[#ffb08a]'}`}>
          {flash?.text ?? ''}
        </p>
        <main>
          {tab === 'dashboard' ? <DashboardTab /> : null}
          {tab === 'donations' ? <DonationsTab /> : null}
          {tab === 'orgs' ? <OrgsTab /> : null}
          {tab === 'catalog' ? <CatalogTab /> : null}
          {tab === 'map' ? <MapTab /> : null}
          {tab === 'moderation' ? <ModerationTab /> : null}
          {tab === 'audit' ? <AuditTab /> : null}
        </main>
      </div>
    </AdminCtx.Provider>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="m-0 mb-3 text-lg font-bold" style={{ fontFamily: 'var(--font-fredoka)' }}>
      {children}
    </h2>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className={card}>
      <dt className={`text-xs font-bold ${muted}`}>{label}</dt>
      <dd className="m-0 mt-1 text-2xl font-extrabold tabular-nums">{value}</dd>
      {detail ? <dd className={`m-0 text-xs tabular-nums ${muted}`}>{detail}</dd> : null}
    </div>
  );
}

function DashboardTab() {
  const [d] = useLoad<Dashboard>((c) => c.api.dashboard(c.session));
  if (!d) return <p>{a.loading}</p>;
  const max = Math.max(1, ...d.byOrg.map((o) => o.total));
  const num = (n: number) => n.toLocaleString('tr-TR');
  return (
    <div className="space-y-4">
      <dl className="m-0 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label={a.dash.total} value={money(d.totalDonation)} />
        <Tile label={a.dash.donors} value={num(d.donorCount)} />
        <Tile label={a.dash.occupancy} value={`%${(d.occupancy * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`} detail={a.dash.occupancyDetail(num(d.ownedPlots), num(d.openPlots))} />
        <Tile label={a.dash.moderation} value={num(d.moderationPending)} />
        <Tile label={a.dash.refunds} value={num(d.refundsPending)} />
      </dl>
      <section className={card}>
        <H2>{a.dash.byOrg}</H2>
        {/* tek seri: tek renk, gösterge yok; değerler metin renginde, tablo semantiği ekran okuyucu için */}
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{a.dash.byOrgCaption}</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">{a.cols.org}</th>
              <th scope="col">{a.cols.amount}</th>
            </tr>
          </thead>
          <tbody>
            {d.byOrg.map((o) => (
              <tr key={o.organizationId} title={`${o.name}: ${money(o.total)} · ${a.dash.count(o.count)}`} className="hover:bg-[#fbf4ea] dark:hover:bg-[#342b25]">
                <th scope="row" className="w-[38%] py-1 pr-3 text-left font-semibold [overflow-wrap:anywhere]">
                  {o.name}
                </th>
                <td className="py-1">
                  <div className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-3 rounded-r-[4px] bg-[#b85a10] dark:bg-[#d9782f]" style={{ width: `${Math.max(1, (o.total / max) * 70)}%` }} />
                    <span className="whitespace-nowrap tabular-nums">
                      {money(o.total)} <span className={`text-xs ${muted}`}>· {a.dash.count(o.count)}</span>
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={card}>
        <H2>{a.dash.recent}</H2>
        <DonationTable rows={d.recent} />
      </section>
    </div>
  );
}

function stepLabel(step: DonationStep | null) {
  return step ? t.timeline.steps[step] : '—';
}

function DonationTable({ rows, actions }: { rows: DonationRow[]; actions?: (r: DonationRow) => React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className={th}>{a.cols.donor}</th>
            <th scope="col" className={th}>{a.cols.org}</th>
            <th scope="col" className={`${th} text-right`}>{a.cols.amount}</th>
            <th scope="col" className={th}>{a.cols.address}</th>
            <th scope="col" className={th}>{a.cols.status}</th>
            <th scope="col" className={th}>{a.cols.date}</th>
            {actions ? <th scope="col" className={th}>{a.cols.actions}</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.gardenId}>
              <td className={`${td} [overflow-wrap:anywhere]`}>
                {r.name}
                {r.nameHidden ? <span className={`block text-xs ${muted}`}>{a.hiddenName}</span> : null}
              </td>
              <td className={td}>{r.orgName}</td>
              <td className={`${td} whitespace-nowrap text-right tabular-nums`}>{money(r.amount)}</td>
              <td className={`${td} whitespace-nowrap text-xs`}>{r.address}</td>
              <td className={td}>{stepLabel(r.step)}</td>
              <td className={`${td} whitespace-nowrap text-xs`}>{date(r.receivedAt)}</td>
              {actions ? <td className={td}>{actions(r)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DonationsTab() {
  const { api, session, run } = useAdmin();
  const [orgId, setOrgId] = React.useState('');
  const [step, setStep] = React.useState<DonationStep | ''>('');
  const [q, setQ] = React.useState('');
  const [rows, reload] = useLoad<DonationRow[]>((c) => c.api.donations(c.session, { organizationId: orgId || undefined, step: step || undefined, q: q || undefined }), [orgId, step, q]);
  const [orgs] = useLoad<Organization[]>((c) => c.api.organizations(c.session));
  const [proofFor, setProofFor] = React.useState<string | null>(null);

  const advance = async (gardenId: string) => {
    if (await run(api.advanceDonation(session, { gardenId }), a.saved)) reload();
  };
  return (
    <div className="space-y-3">
      <div className={`${card} grid gap-3 sm:grid-cols-3`}>
        <label className="text-sm font-bold">
          {a.filters.org}
          <select className={`${input} mt-1`} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
            <option value="">{a.filters.all}</option>
            {(orgs ?? []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          {a.filters.status}
          <select className={`${input} mt-1`} value={step} onChange={(e) => setStep(e.target.value as DonationStep | '')}>
            <option value="">{a.filters.all}</option>
            {DONATION_STEPS.map((s) => (
              <option key={s} value={s}>
                {t.timeline.steps[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          {a.filters.search}
          <input className={`${input} mt-1`} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      {rows ? (
        <section className={card}>
          <p className={`m-0 mb-2 text-xs ${muted}`} aria-live="polite">
            {a.filters.count(rows.length)}
          </p>
          <DonationTable
            rows={rows.slice(0, 200)}
            actions={(r) => {
              const next = nextStep(r.timeline);
              if (!next) return <span className={`text-xs ${muted}`}>{a.done}</span>;
              if (!can(session, 'donations.advance', { organizationId: r.organizationId })) return <span className={`text-xs ${muted}`}>{a.noPermission}</span>;
              if (next === 'proof')
                return proofFor === r.gardenId ? (
                  <ProofForm
                    gardenId={r.gardenId}
                    onDone={() => {
                      setProofFor(null);
                      reload();
                    }}
                  />
                ) : (
                  <button type="button" className={`${ghostBtn} text-sm`} onClick={() => setProofFor(r.gardenId)}>
                    {a.advance.proof}
                  </button>
                );
              return (
                <button type="button" className={`${ghostBtn} text-sm`} onClick={() => void advance(r.gardenId)}>
                  {next === 'transferred' ? a.advance.transferred : a.advance.spent}
                </button>
              );
            }}
          />
        </section>
      ) : (
        <p>{a.loading}</p>
      )}
    </div>
  );
}

/** Görseli tarayıcıda küçültür (en uzun kenar 1024px, JPEG): kanıt 400 KB sınırına sığsın. */
async function downscale(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

function ProofForm({ gardenId, onDone }: { gardenId: string; onDone: () => void }) {
  const { api, session, run } = useAdmin();
  const [kind, setKind] = React.useState<'photo' | 'invoice'>('photo');
  const [url, setUrl] = React.useState<string | null>(null);
  const [caption, setCaption] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const id = React.useId();
  return (
    <form
      className="w-64 space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!url) return setErr(a.proof.needFile);
        if (await run(api.advanceDonation(session, { gardenId, proof: { kind, url, caption } }), a.saved)) onDone();
      }}
    >
      <label className="block text-xs font-bold">
        {a.proof.kind}
        <select className={`${input} mt-1`} value={kind} onChange={(e) => setKind(e.target.value as 'photo' | 'invoice')}>
          <option value="photo">{a.proof.kinds.photo}</option>
          <option value="invoice">{a.proof.kinds.invoice}</option>
        </select>
      </label>
      <label className="block text-xs font-bold">
        {a.proof.file}
        <input
          className="mt-1 block w-full text-xs"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            setErr(null);
            if (!f) return setUrl(null);
            try {
              const data = await downscale(f);
              if (data.length * 0.75 > 400 * 1024) return setErr(a.proof.tooBig);
              setUrl(data);
            } catch {
              setErr(a.proof.readFailed);
            }
          }}
        />
      </label>
      {url ? <img src={url} alt="" className="max-h-24 rounded-lg" /> : null}
      <label className="block text-xs font-bold" htmlFor={id}>
        {a.proof.caption}
      </label>
      <input id={id} className={input} maxLength={80} placeholder={a.proof.captionPlaceholder} value={caption} onChange={(e) => setCaption(e.target.value)} />
      {err ? (
        <p role="alert" className="m-0 text-xs font-bold text-[#8a2a0a] dark:text-[#ffb08a]">
          {err}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button type="submit" className={`${accentBtn} text-sm`}>
          {a.proof.submit}
        </button>
        <button type="button" className={`${ghostBtn} text-sm`} onClick={onDone}>
          {a.proof.cancel}
        </button>
      </div>
    </form>
  );
}

const EMPTY_ORG: OrganizationInput = { name: '', city: '', type: 'barinak', description: '', logo: { initials: '', color: '#4f9c3a' }, needs: [] };

function OrgsTab() {
  const { api, session, run } = useAdmin();
  const [orgs, reload] = useLoad<Organization[]>((c) => c.api.organizations(c.session));
  const [editing, setEditing] = React.useState<(OrganizationInput & { id?: string }) | null>(null);
  if (!orgs) return <p>{a.loading}</p>;
  return (
    <div className="space-y-3">
      <button type="button" className={accentBtn} onClick={() => setEditing({ ...EMPTY_ORG, logo: { ...EMPTY_ORG.logo }, needs: [] })}>
        {a.orgs.add}
      </button>
      {editing ? (
        <OrgForm
          value={editing}
          onCancel={() => setEditing(null)}
          onSave={async (v) => {
            if (await run(api.saveOrganization(session, v), a.saved)) {
              setEditing(null);
              reload();
            }
          }}
        />
      ) : null}
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
        {orgs.map((o) => (
          <li key={o.id} className={`${card} space-y-2`}>
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full font-bold text-white" style={{ background: o.logo.color }}>
                {o.logo.initials}
              </span>
              <div className="min-w-0">
                <b className="block [overflow-wrap:anywhere]">{o.name}</b>
                <span className={`text-xs ${muted}`}>
                  {o.city} · {t.org.types[o.type]} · {o.verified ? t.org.verified : t.org.unverified}
                </span>
              </div>
            </div>
            <p className={`m-0 text-sm ${muted}`}>{o.description}</p>
            <p className="m-0 text-xs">
              <b>{a.orgs.needs}:</b> {o.needs.map((n) => COMPONENT_BY_ID[n].name).join(', ')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${ghostBtn} text-sm`} onClick={() => setEditing({ id: o.id, name: o.name, city: o.city, type: o.type, description: o.description, logo: { ...o.logo }, needs: [...o.needs] })}>
                {a.orgs.edit}
              </button>
              <button
                type="button"
                className={`${ghostBtn} text-sm`}
                onClick={async () => {
                  if (await run(api.setOrganizationVerified(session, o.id, !o.verified), a.saved)) reload();
                }}
              >
                {o.verified ? a.orgs.unverify : a.orgs.verify}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrgForm({ value, onSave, onCancel }: { value: OrganizationInput & { id?: string }; onSave: (v: OrganizationInput & { id?: string }) => void; onCancel: () => void }) {
  const [v, setV] = React.useState(value);
  const problems = validateOrganization(v);
  const [tried, setTried] = React.useState(false);
  const set = (p: Partial<OrganizationInput>) => setV((o) => ({ ...o, ...p }));
  return (
    <form
      className={`${card} grid gap-3 sm:grid-cols-2`}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (problems.length === 0) onSave(v);
      }}
    >
      <H2>{v.id ? a.orgs.formEdit : a.orgs.formAdd}</H2>
      <span />
      <label className="text-sm font-bold">
        {a.orgs.name}
        <input className={`${input} mt-1`} value={v.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="text-sm font-bold">
        {a.orgs.city}
        <input className={`${input} mt-1`} value={v.city} maxLength={30} onChange={(e) => set({ city: e.target.value })} />
      </label>
      <label className="text-sm font-bold">
        {a.orgs.type}
        <select className={`${input} mt-1`} value={v.type} onChange={(e) => set({ type: e.target.value as OrgType })}>
          {ORG_TYPES.map((x) => (
            <option key={x} value={x}>
              {t.org.types[x]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-bold">
          {a.orgs.initials}
          <input className={`${input} mt-1`} value={v.logo.initials} maxLength={3} onChange={(e) => set({ logo: { ...v.logo, initials: e.target.value } })} />
        </label>
        <label className="text-sm font-bold">
          {a.orgs.color}
          <input className={`${input} mt-1 p-1`} type="color" value={v.logo.color} onChange={(e) => set({ logo: { ...v.logo, color: e.target.value } })} />
        </label>
      </div>
      <label className="text-sm font-bold sm:col-span-2">
        {a.orgs.description}
        <textarea className={`${input} mt-1 py-2`} rows={2} maxLength={160} value={v.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <fieldset className="m-0 border-0 p-0 sm:col-span-2">
        <legend className="text-sm font-bold">{a.orgs.needs}</legend>
        <div className="mt-1 flex flex-wrap gap-x-4">
          {PLOT_COMPONENTS.map((c) => (
            <label key={c.id} className="inline-flex min-h-[44px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={v.needs.includes(c.id)}
                onChange={(e) => set({ needs: e.target.checked ? [...v.needs, c.id] : v.needs.filter((n) => n !== c.id) })}
              />
              {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      {tried && problems.length ? (
        <ul role="alert" className="m-0 list-disc pl-5 text-sm font-bold text-[#8a2a0a] dark:text-[#ffb08a] sm:col-span-2">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={accentBtn}>
          {a.orgs.save}
        </button>
        <button type="button" className={ghostBtn} onClick={onCancel}>
          {a.orgs.cancel}
        </button>
      </div>
    </form>
  );
}

function CatalogTab() {
  const { api, session, run } = useAdmin();
  const [saved, reload] = useLoad<CatalogState>((c) => c.api.catalog(c.session));
  const [draft, setDraft] = React.useState<CatalogState | null>(null);
  React.useEffect(() => setDraft(saved && structuredClone(saved)), [saved]);
  if (!draft) return <p>{a.loading}</p>;
  const edit = (fn: (c: CatalogState) => void) =>
    setDraft((d) => {
      const n = structuredClone(d!);
      fn(n);
      return n;
    });
  const check = (label: string, checked: boolean, on: (v: boolean) => void) => (
    <input type="checkbox" aria-label={`${label}: ${a.catalog.active}`} className="h-5 w-5" checked={checked} onChange={(e) => on(e.target.checked)} />
  );
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await run(api.updateCatalog(session, draft), a.saved)) reload();
      }}
    >
      <p className={`m-0 text-sm ${muted}`}>{a.catalog.note}</p>
      <section className={`${card} overflow-x-auto`}>
        <H2>{a.catalog.components}</H2>
        <table className="w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={th}>{a.cols.name}</th>
              <th scope="col" className={th}>{a.catalog.price}</th>
              <th scope="col" className={th}>{a.catalog.impact}</th>
              <th scope="col" className={th}>{a.catalog.active}</th>
            </tr>
          </thead>
          <tbody>
            {PLOT_COMPONENTS.map((c) => {
              const row = draft.components[c.id]!;
              return (
                <tr key={c.id}>
                  <th scope="row" className={`${td} text-left`}>{c.name}</th>
                  <td className={`${td} w-28`}>
                    <input aria-label={`${c.name}: ${a.catalog.price}`} className={input} type="number" min={1} max={10000} step={1} value={row.price} onChange={(e) => edit((d) => (d.components[c.id]!.price = Number(e.target.value)))} />
                  </td>
                  <td className={td}>
                    <input aria-label={`${c.name}: ${a.catalog.impact}`} className={input} maxLength={60} value={row.impact} onChange={(e) => edit((d) => (d.components[c.id]!.impact = e.target.value))} />
                  </td>
                  <td className={td}>{check(c.name, row.active, (v) => edit((d) => (d.components[c.id]!.active = v)))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className={`${card} overflow-x-auto`}>
          <H2>{a.catalog.packages}</H2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={th}>{a.cols.name}</th>
                <th scope="col" className={th}>{a.catalog.size}</th>
                <th scope="col" className={th}>{a.catalog.minDonation}</th>
                <th scope="col" className={th}>{a.catalog.active}</th>
              </tr>
            </thead>
            <tbody>
              {PLOT_PACKAGES.map((p) => {
                const row = draft.packages[p.id]!;
                return (
                  <tr key={p.id}>
                    <th scope="row" className={`${td} text-left`}>{p.name}</th>
                    <td className={`${td} whitespace-nowrap`}>{t.packages.size(p.w, p.h)}</td>
                    <td className={td}>
                      <select aria-label={`${p.name}: ${a.catalog.minDonation}`} className={input} value={row.minDonation} onChange={(e) => edit((d) => (d.packages[p.id]!.minDonation = Number(e.target.value)))}>
                        {DONATION_AMOUNTS.map((n) => (
                          <option key={n} value={n}>
                            {money(n)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className={td}>{check(p.name, row.active, (v) => edit((d) => (d.packages[p.id]!.active = v)))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        <section className={`${card} overflow-x-auto`}>
          <H2>{a.catalog.animals}</H2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={th}>{a.cols.name}</th>
                <th scope="col" className={th}>{a.catalog.rule}</th>
                <th scope="col" className={th}>{a.catalog.active}</th>
              </tr>
            </thead>
            <tbody>
              {ANIMAL_RULES.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className={`${td} whitespace-nowrap text-left`}>
                    <span aria-hidden="true">{r.emoji}</span> {r.name}
                  </th>
                  <td className={`${td} text-xs`}>{r.requires.map((g) => g.map((c) => COMPONENT_BY_ID[c as ComponentId].name).join(t.rules.or)).join(t.rules.and)}</td>
                  <td className={td}>{check(r.name, draft.animals[r.id]!.active, (v) => edit((d) => (d.animals[r.id]!.active = v)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      <div className="flex gap-2">
        <button type="submit" className={accentBtn}>
          {a.catalog.save}
        </button>
        <button type="button" className={ghostBtn} onClick={() => setDraft(structuredClone(saved!))}>
          {a.catalog.reset}
        </button>
      </div>
    </form>
  );
}

const MAP_COLORS = { '.': '#cfe5b0', o: '#5f8f3e', L: '#7a6e60' } as const;

function MapTab() {
  const { api, session, run } = useAdmin();
  const [map, reloadMap] = useLoad<MapView>((c) => c.api.map(c.session));
  const [revs, reloadRevs] = useLoad<Revocation[]>((c) => c.api.revocations(c.session));
  const [sel, setSel] = React.useState<number | null>(null);
  const [code, setCode] = React.useState('');
  const [codeErr, setCodeErr] = React.useState(false);
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const cell = map ? Math.max(3, Math.floor(800 / map.cols)) : 8;

  React.useEffect(() => {
    const c = canvas.current;
    if (!map || !c) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < map.cells.length; i += 1) {
      g.fillStyle = MAP_COLORS[map.cells[i] as keyof typeof MAP_COLORS];
      g.fillRect((i % map.cols) * cell, Math.floor(i / map.cols) * cell, cell - 1, cell - 1);
    }
    if (sel !== null) {
      // seçili arsa ya da bahçesinin tamamı
      const gid = map.owners[sel];
      g.strokeStyle = '#d4380d';
      g.lineWidth = 2;
      for (let i = 0; i < map.cells.length; i += 1)
        if (i === sel || (gid && map.owners[i] === gid)) g.strokeRect((i % map.cols) * cell + 1, Math.floor(i / map.cols) * cell + 1, cell - 3, cell - 3);
    }
  }, [map, sel, cell]);

  const reload = () => {
    reloadMap();
    reloadRevs();
  };
  if (!map) return <p>{a.loading}</p>;
  const gardenId = sel !== null ? map.owners[sel] : undefined;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className={card}>
          <H2>{a.map.title}</H2>
          <p className={`m-0 mb-2 text-sm ${muted}`}>{a.map.hint}</p>
          <form
            className="mb-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const at = parseAddressCode(code);
              setCodeErr(!at || at.x >= map.cols || at.y >= map.rows);
              if (at && at.x < map.cols && at.y < map.rows) setSel(at.y * map.cols + at.x);
            }}
          >
            <label className="sr-only" htmlFor="map-code">
              {a.map.codeLabel}
            </label>
            <input id="map-code" className={input} placeholder="C4-7-3" value={code} aria-invalid={codeErr} onChange={(e) => setCode(e.target.value)} />
            <button type="submit" className={ghostBtn}>
              {a.map.go}
            </button>
          </form>
          {codeErr ? (
            <p role="alert" className="m-0 mb-2 text-sm font-bold text-[#8a2a0a] dark:text-[#ffb08a]">
              {a.map.badCode}
            </p>
          ) : null}
          <canvas
            ref={canvas}
            width={map.cols * cell}
            height={map.rows * cell}
            role="img"
            aria-label={a.map.canvasLabel(map.cols, map.rows)}
            className="h-auto w-full cursor-pointer rounded-lg [image-rendering:pixelated]"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const x = Math.floor(((e.clientX - r.left) / r.width) * map.cols);
              const y = Math.floor(((e.clientY - r.top) / r.height) * map.rows);
              if (x >= 0 && y >= 0 && x < map.cols && y < map.rows) setSel(y * map.cols + x);
            }}
          />
          <ul className={`m-0 mt-2 flex list-none flex-wrap gap-4 p-0 text-xs ${muted}`}>
            {(
              [
                ['.', a.map.legend.free],
                ['o', a.map.legend.owned],
                ['L', a.map.legend.locked],
              ] as const
            ).map(([k, label]) => (
              <li key={k} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ background: MAP_COLORS[k] }} />
                {label}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-3 rounded-sm border-2 border-[#d4380d]" />
              {a.map.legend.selected}
            </li>
          </ul>
        </section>
        <section className={card} aria-live="polite">
          {sel === null ? (
            <p className={`m-0 text-sm ${muted}`}>{a.map.hint}</p>
          ) : gardenId ? (
            <GardenActions key={gardenId} gardenId={gardenId} onChanged={() => {
              reload();
            }} onRevoked={() => {
              setSel(null);
              reload();
            }} />
          ) : (
            <div className="space-y-3">
              <h3 className="m-0 font-bold">
                {map.cells[sel] === 'L' ? a.map.locked : a.map.free} · {addressCode({ x: sel % map.cols, y: Math.floor(sel / map.cols), w: 1, h: 1 })}
              </h3>
              <button
                type="button"
                className={ghostBtn}
                disabled={!can(session, 'map.lock')}
                onClick={async () => {
                  if (await run(api.setPlotLocked(session, sel, map.cells[sel] !== 'L'), a.saved)) reloadMap();
                }}
              >
                {map.cells[sel] === 'L' ? a.map.unlock : a.map.lock}
              </button>
            </div>
          )}
        </section>
      </div>
      <section className={card}>
        <H2>{a.map.revocations}</H2>
        {!revs?.length ? (
          <p className={`m-0 text-sm ${muted}`}>{a.map.noRevocations}</p>
        ) : (
          <ul className="m-0 list-none space-y-2 p-0">
            {revs.map((r) => (
              <li key={r.donorId} className="flex flex-wrap items-center gap-2 border-b border-[#f0e6d8] pb-2 text-sm dark:border-[#3a322b]">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <b>{r.name}</b> · {money(r.amount)} · {date(r.at)} — {r.reason}
                </span>
                <span className="font-bold">{r.refund === 'refunded' ? a.map.refundDone : a.map.refundPending}</span>
                {r.refund === 'pending' && can(session, 'refund.complete') ? (
                  <button
                    type="button"
                    className={`${ghostBtn} text-sm`}
                    onClick={async () => {
                      if (await run(api.completeRefund(session, r.donorId), a.saved)) reloadRevs();
                    }}
                  >
                    {a.map.completeRefund}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function GardenActions({ gardenId, onChanged, onRevoked }: { gardenId: string; onChanged: () => void; onRevoked: () => void }) {
  const { api, session, run } = useAdmin();
  const [row, reload] = useLoad<DonationRow>((c) => c.api.garden(c.session, gardenId), [gardenId]);
  const [reason, setReason] = React.useState('');
  if (!row) return <p>{a.loading}</p>;
  return (
    <div className="space-y-3">
      <h3 className="m-0 font-bold [overflow-wrap:anywhere]">{row.name}</h3>
      <p className={`m-0 text-sm ${muted}`}>
        {row.orgName} · {money(row.amount)} · {row.address}
        <br />
        {stepLabel(row.step)}
        {row.nameHidden ? ` · ${a.hiddenName}` : ''}
      </p>
      {can(session, 'garden.hideName') ? (
        <button
          type="button"
          className={ghostBtn}
          onClick={async () => {
            if (await run(api.setNameHidden(session, gardenId, !row.nameHidden), a.saved)) {
              reload();
              onChanged();
            }
          }}
        >
          {row.nameHidden ? a.map.showName : a.map.hideName}
        </button>
      ) : null}
      {can(session, 'garden.revoke') ? (
        <form
          className="space-y-2 border-t border-[#f0e6d8] pt-3 dark:border-[#3a322b]"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(api.revokeGarden(session, gardenId, reason), a.saved)) onRevoked();
          }}
        >
          <label className="block text-sm font-bold" htmlFor="revoke-reason">
            {a.map.revokeReason}
          </label>
          <input id="revoke-reason" className={input} maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className={`m-0 text-xs ${muted}`}>{a.map.revokeNote}</p>
          <button type="submit" className={`${btn} bg-[#a8320f] text-white hover:bg-[#8f2a0c]`} disabled={!reason.trim()}>
            {a.map.revokeConfirm}
          </button>
        </form>
      ) : null}
    </div>
  );
}

function ModerationTab() {
  const { api, session, run } = useAdmin();
  const [items, reload] = useLoad<ModerationItem[]>((c) => c.api.moderationQueue(c.session));
  if (!items) return <p>{a.loading}</p>;
  const decide = async (id: string, d: 'approve' | 'hide') => {
    if (await run(api.moderate(session, id, d), a.saved)) reload();
  };
  return (
    <section className={card}>
      <H2>{a.moderation.title}</H2>
      <p className={`m-0 mb-3 text-sm ${muted}`}>{a.moderation.intro}</p>
      {items.length === 0 ? (
        <p className="m-0">{a.moderation.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={th}>{a.cols.name}</th>
                <th scope="col" className={th}>{a.cols.match}</th>
                <th scope="col" className={th}>{a.cols.address}</th>
                <th scope="col" className={th}>{a.cols.actions}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.gardenId}>
                  <td className={`${td} font-bold`}>{m.name}</td>
                  <td className={td}>{m.match}</td>
                  <td className={`${td} whitespace-nowrap text-xs`}>{m.address}</td>
                  <td className={`${td} whitespace-nowrap`}>
                    <button type="button" className={`${ghostBtn} mr-2 text-sm`} onClick={() => void decide(m.gardenId, 'approve')}>
                      {a.moderation.approve}
                    </button>
                    <button type="button" className={`${ghostBtn} text-sm`} onClick={() => void decide(m.gardenId, 'hide')}>
                      {a.moderation.hide}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AuditTab() {
  const [log] = useLoad<AuditEntry[]>((c) => c.api.auditLog(c.session));
  if (!log) return <p>{a.loading}</p>;
  return (
    <section className={card}>
      <H2>{a.audit.title}</H2>
      <p className={`m-0 mb-3 text-sm ${muted}`}>{a.audit.intro}</p>
      {log.length === 0 ? (
        <p className="m-0">{a.audit.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={th}>{a.cols.time}</th>
                <th scope="col" className={th}>{a.cols.actor}</th>
                <th scope="col" className={th}>{a.cols.action}</th>
                <th scope="col" className={th}>{a.cols.target}</th>
                <th scope="col" className={th}>{a.cols.detail}</th>
              </tr>
            </thead>
            <tbody>
              {log.map((e) => (
                <tr key={e.id}>
                  <td className={`${td} whitespace-nowrap text-xs`}>{date(e.at)}</td>
                  <td className={td}>
                    {e.actor.name}
                    <span className={`block text-xs ${muted}`}>{a.roles[e.actor.role]}</span>
                  </td>
                  <td className={`${td} ${e.action === 'auth.denied' ? 'font-bold text-[#8a2a0a] dark:text-[#ffb08a]' : ''}`}>{a.audit.actions[e.action]}</td>
                  <td className={`${td} text-xs [overflow-wrap:anywhere]`}>{e.target}</td>
                  <td className={`${td} text-xs [overflow-wrap:anywhere]`}>{e.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
