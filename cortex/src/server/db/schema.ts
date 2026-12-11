// Postgres schema (Drizzle). Each entity keeps its key columns plus the full record as jsonb,
// so the reducer, the API and the artifact share one shape. Migrations live in /drizzle.
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

const entity = (name: string) =>
  pgTable(
    name,
    {
      id: text('id').primaryKey(),
      clientId: text('client_id'),
      payload: jsonb('payload').notNull(),
      updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (t) => [index(`${name}_client_idx`).on(t.clientId)],
  );

export const services = entity('services');
export const accountManagers = entity('account_managers');
export const clients = entity('clients');
export const clientServices = entity('client_services');
export const moms = entity('moms');
export const momInsights = entity('mom_insights');
export const competitors = entity('competitors');
export const competitorActivity = entity('competitor_activity');
export const fitJudgements = entity('fit_judgements');
export const pitchDrafts = entity('pitch_drafts');
export const userAccounts = entity('user_accounts'); // payload holds the scrypt password hash: server only
export const researchReports = entity('research_reports');

export const configVersions = pgTable('config_versions', {
  version: integer('version').primaryKey(),
  payload: jsonb('payload').notNull(),
  isLive: boolean('is_live').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const rankHistory = pgTable('rank_history', {
  month: text('month').primaryKey(),
  payload: jsonb('payload').notNull(),
});

/** Every score input + config version behind a saved ranking, so it can be reproduced. */
export const opportunitySnapshots = pgTable(
  'opportunity_snapshots',
  {
    id: text('id').primaryKey(), // month:clientId:serviceId
    month: text('month').notNull(),
    configVersion: integer('config_version').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('opp_snap_month_idx').on(t.month)],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    actor: text('actor').notNull(),
    action: text('action').notNull(),
    detail: text('detail').notNull(),
  },
  (t) => [index('audit_at_idx').on(t.at)],
);

/** Cached external responses, review snapshots and other small key-value data. */
export const kvStore = pgTable('kv_store', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
