import {integer, sqliteTable, text} from 'drizzle-orm/sqlite-core'

// Immutable checkpoints. Regular keys are UTC hours. The one-time Claudia sample uses -1. Order by captured.
export const checkpoints=sqliteTable('checkpoints',{
 hour:integer('hour').primaryKey(),
 captured:integer('captured').notNull(),
 weights:text('weights').notNull(),
 samples:text('samples').notNull(),
 trained:integer('trained').notNull(),
 hits:integer('hits').notNull(),
})

import { index, primaryKey } from 'drizzle-orm/sqlite-core'

// Versioned separately from the original five-minute replay.
export const lives=sqliteTable('lives',{
 mint:text('mint').primaryKey(), state:text('state').notNull(),
 started:integer('started').notNull(), seen:integer('seen').notNull(),
 due:integer('due').notNull(), status:text('status').notNull(),
 death:integer('death'), data:text('data').notNull()
},t=>[index('due_lives').on(t.due),index('recent_lives').on(t.seen),index('first_lives').on(t.started)])
export const observations=sqliteTable('observations',{
 mint:text('mint').notNull(),slot:integer('slot').notNull(),sample:text('sample').notNull()
},t=>[primaryKey({columns:[t.mint,t.slot]})])
export const candidates=sqliteTable('candidates',{
 mint:text('mint').primaryKey(),until:integer('until').notNull(),checked:integer('checked').notNull()
},t=>[index('candidate_age').on(t.checked)])
export const sweeps=sqliteTable('sweeps',{
 slot:integer('slot').primaryKey(),started:integer('started').notNull(),finished:integer('finished'),summary:text('summary')
})
// One row per studied pool: its latest daily candles for the monthly view.
export const months=sqliteTable('months',{
 mint:text('mint').primaryKey(),
 // Last attempt, and the UTC day up to which the candles are complete.
 checked:integer('checked').notNull(),
 through:integer('through').notNull(),
 candles:text('candles').notNull()
})
// What the wallet check found. Failed checks allow training observations only.
export const vets=sqliteTable('vets',{
 mint:text('mint').primaryKey(),checked:integer('checked').notNull(),ok:integer('ok').notNull(),report:text('report').notNull()
})
