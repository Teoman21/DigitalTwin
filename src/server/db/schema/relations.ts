import { relations } from "drizzle-orm"
import { actions, approvals, policies, systemState } from "./agency"
import { integrations, syncState } from "./integrations"
import { userProfile, users } from "./users"

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfile),
  systemState: one(systemState),
  integrations: many(integrations),
  policies: many(policies),
  actions: many(actions),
}))

export const userProfileRelations = relations(userProfile, ({ one }) => ({
  user: one(users, { fields: [userProfile.userId], references: [users.id] }),
}))

export const integrationsRelations = relations(integrations, ({ one, many }) => ({
  user: one(users, { fields: [integrations.userId], references: [users.id] }),
  syncState: many(syncState),
}))

export const syncStateRelations = relations(syncState, ({ one }) => ({
  integration: one(integrations, { fields: [syncState.integrationId], references: [integrations.id] }),
}))

export const policiesRelations = relations(policies, ({ one }) => ({
  user: one(users, { fields: [policies.userId], references: [users.id] }),
}))

export const actionsRelations = relations(actions, ({ one }) => ({
  user: one(users, { fields: [actions.userId], references: [users.id] }),
  approval: one(approvals),
  parent: one(actions, { fields: [actions.parentActionId], references: [actions.id] }),
}))

export const approvalsRelations = relations(approvals, ({ one }) => ({
  action: one(actions, { fields: [approvals.actionId], references: [actions.id] }),
}))

export const systemStateRelations = relations(systemState, ({ one }) => ({
  user: one(users, { fields: [systemState.userId], references: [users.id] }),
}))
