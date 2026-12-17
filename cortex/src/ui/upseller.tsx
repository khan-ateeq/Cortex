'use client';
import React, { useMemo, useState } from 'react';
import { useApp, amName, slug, svcName } from './app-context';
import { Button, Card, Chip, Dialog, Empty, Field, SectionTitle, Select, Stat, inputCls } from './kit';
import { useOpenPitch } from './dashboard';
import type { Client, Opportunity, UpsellWin } from '../core/types';
import { clientRetainer, fmtDate, inr, isoDate, uid } from '../core/util';

export function UpSellerPage() {
  const { state, cards, user, go, dispatch, toast } = useApp();
  const openPitch = useOpenPitch();
  const [svcFilter, setSvcFilter] = useState('');
  const [amFilter, setAmFilter] = useState('');
  const [winTarget, setWinTarget] = useState<{ client: Client; opp: Opportunity } | null>(null);
  const [winForm, setWinForm] = useState({ monthlyValue: '', unitsAdded: '', note: '' });

  const items = useMemo(
    () =>
      cards
        .filter((c) => c.best)
        .filter((c) => !amFilter || c.client.amId === amFilter)
        .filter((c) => !svcFilter || c.best!.serviceId === svcFilter || c.others.some((o) => o.serviceId === svcFilter)),
    [cards, amFilter, svcFilter],
  );

  const totalPotential = items.reduce((s, c) => s + (c.best?.expectedRevenueMonthly ?? 0), 0);
  const totalWeighted = items.reduce((s, c) => s + (c.best?.priority ?? 0), 0);
  const totalWins = state.clients.reduce((s, c) => s + (c.upsellWins?.length ?? 0), 0);

  const openWinModal = (client: Client, opp: Opportunity) => {
    setWinTarget({ client, opp });
    setWinForm({
      monthlyValue: String(Math.round(opp.expectedRevenueMonthly)),
      unitsAdded: String(opp.parts.units),
      note: `Closed ${svcName(state, opp.serviceId)} upsell`,
    });
  };

  const confirmWin = async () => {
    if (!winTarget) return;
    const { client, opp } = winTarget;
    const monthlyValue = Math.max(0, Number(winForm.monthlyValue) || 0);
    const unitsAdded = Math.max(0, Number(winForm.unitsAdded) || 0);
    const win: UpsellWin = {
      id: uid('uw'),
      amId: client.amId,
      serviceId: opp.serviceId,
      serviceName: svcName(state, opp.serviceId),
      monthlyValue,
      unitsAdded,
      date: isoDate(new Date()),
      note: winForm.note.trim(),
    };
    const ok = await dispatch({
      type: 'client.update',
      clientId: client.id,
      patch: { upsellWins: [win, ...(client.upsellWins ?? [])] },
    });
    if (!ok) return;
    const existingCs = state.clientServices.find((cs) => cs.clientId === client.id && cs.serviceId === opp.serviceId);
    await dispatch({
      type: 'clientService.upsert',
      cs: existingCs
        ? {
            ...existingCs,
            monthlyUnits: existingCs.monthlyUnits + unitsAdded,
            monthlyFee: (existingCs.monthlyFee ?? 0) + monthlyValue,
          }
        : {
            id: uid('cs'),
            clientId: client.id,
            serviceId: opp.serviceId,
            monthlyUnits: unitsAdded,
            deliveredMonthly: 0,
            monthlyFee: monthlyValue,
            startDate: isoDate(new Date()),
            renewalDate: null,
          },
    });
    setWinTarget(null);
    toast(`Upsell recorded for ${client.name} (+${inr(monthlyValue)}/mo) and credited to ${amName(state, client.amId)}.`);
  };

  return (
    <div className="space-y-5">
      <SectionTitle
        title="UpSeller"
        sub="Actionable upsell queue — every client paired with the exact service to pitch, why it makes sense, and direct evidence."
        right={
          <>
            <Select
              ariaLabel="Filter by service"
              value={svcFilter}
              options={[{ value: '', label: 'All services' }, ...state.services.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))]}
              onChange={setSvcFilter}
            />
            {user.role !== 'AM' && (
              <Select
                ariaLabel="Filter by AM"
                value={amFilter}
                options={[{ value: '', label: 'All AMs' }, ...state.ams.filter((a) => a.role === 'AM' || a.role === 'Lead').map((a) => ({ value: a.id, label: a.name }))]}
                onChange={setAmFilter}
              />
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Clients ready to upsell" value={items.length} sub="with verified or estimated gaps" />
        <Stat label="Potential upsell" value={inr(totalPotential)} sub="monthly recurring upside" />
        <Stat label="Weighted pipeline" value={inr(totalWeighted)} sub="revenue × chance of yes" />
        <Stat label="Upsells closed" value={totalWins} sub="credited to AM performance" />
      </div>

      {items.length === 0 ? (
        <Empty title="No upsell opportunities match this filter" body="Try clearing the filter or run research on your clients." />
      ) : (
        <div className="space-y-4">
          {items.map((card) => {
            const c = card.client;
            const opp = (svcFilter ? [card.best!, ...card.others].find((x) => x.serviceId === svcFilter) : card.best) ?? card.best!;
            const svc = state.services.find((s) => s.id === opp.serviceId);
            const currentSvcs = state.clientServices.filter((cs) => cs.clientId === c.id);
            const retainer = clientRetainer(c, state.clientServices);
            return (
              <Card key={c.id} className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip tone="blue">#{card.rank}</Chip>
                      <button className="text-[18px] font-medium text-ink hover:text-blue" onClick={() => go(`client-${slug(c.id)}`)}>{c.name}</button>
                      <Chip tone="grey">Current: {retainer > 0 ? `${inr(retainer)}/mo` : 'Retainer unset'}</Chip>
                      {c.status === 'at_risk' && <Chip tone="red">At risk</Chip>}
                    </div>
                    <p className="text-xs text-ink2 mt-1">
                      AM: {amName(state, c.amId)} · Current services: {currentSvcs.length ? currentSvcs.map((cs) => svcName(state, cs.serviceId)).join(', ') : 'None'}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-ink2">Recommended upsell</div>
                    <div className="text-[17px] font-medium text-blue">{svc?.name}</div>
                    <div className="num text-sm text-ink">
                      +{inr(opp.expectedRevenueMonthly)} / mo <span className="text-ink2 text-xs">({Math.round(opp.chanceOfYes * 100)}% chance · score {opp.opportunityScore}/100)</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 bg-surface rounded-xl p-4 border border-line">
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wide text-ink2 mb-1.5">Why upsell (reasoning & evidence)</div>
                    <ul className="space-y-1.5 text-[13px] text-ink">
                      {opp.evidence.slice(0, 4).map((e, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-blue shrink-0" />
                          <span>
                            {e.text}
                            {e.date ? <span className="text-ink2"> · {fmtDate(e.date)}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-xs font-medium uppercase tracking-wide text-ink2 mb-1.5">Suggested angle</div>
                    <p className="text-[13px] text-ink leading-relaxed">{opp.suggestedPitch}</p>
                    {opp.parts.units > 0 && (
                      <p className="text-xs text-ink2 mt-2">
                        Target addition: <strong className="text-ink">+{opp.parts.units} {svc?.unit}</strong> (+{inr(opp.expectedRevenueAnnual)}/yr)
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button kind="primary" onClick={() => openPitch(opp)}>Open full pitch</Button>
                  <Button onClick={() => openWinModal(c, opp)}>Mark upsell done</Button>
                  <Button kind="ghost" onClick={() => go(`report-${slug(c.id)}`)}>Audit report</Button>
                  <Button kind="ghost" onClick={() => go(`client-${slug(c.id)}`)}>Client page</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={!!winTarget}
        title={winTarget ? `Record upsell win · ${winTarget.client.name}` : 'Record upsell win'}
        onClose={() => setWinTarget(null)}
        footer={
          <>
            <Button kind="ghost" onClick={() => setWinTarget(null)}>Cancel</Button>
            <Button kind="primary" onClick={confirmWin}>Confirm upsell done</Button>
          </>
        }
      >
        {winTarget && (
          <>
            <p className="text-xs text-ink2">
              This will credit <strong>{amName(state, winTarget.client.amId)}</strong> on the Admin performance dashboard and add <strong>{svcName(state, winTarget.opp.serviceId)}</strong> to the client’s active services.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Monthly value added (₹)">
                <input type="number" min={0} step={1000} className={inputCls} value={winForm.monthlyValue} onChange={(e) => setWinForm({ ...winForm, monthlyValue: e.target.value })} />
              </Field>
              <Field label="Units added / month">
                <input type="number" min={0} className={inputCls} value={winForm.unitsAdded} onChange={(e) => setWinForm({ ...winForm, unitsAdded: e.target.value })} />
              </Field>
            </div>
            <Field label="What was upsold (notes)">
              <input className={inputCls} value={winForm.note} onChange={(e) => setWinForm({ ...winForm, note: e.target.value })} />
            </Field>
          </>
        )}
      </Dialog>
    </div>
  );
}
