import {normalizeOutboundImport,importOutboundProspects,outboundImportStatus} from './outbound-prospect-import.ts';
import {canRemoveProjectTask} from '../src/lib/projectAuthority.ts';
import {recordedProjectHealth,hasRecordedProjectRisk} from '../src/lib/projectHealth.ts';
import {explicitTaxPercent} from '../src/lib/commercialTax.ts';
import {settingsEffectivePolicy} from './settings-effective-policy.ts';
import {validTaskPriority} from './project-execution-workflow.ts';
import {getOwnProfile,saveOwnProfile,listAssigneeAvatarUrls,readProfileAvatar,ProfileError} from './postgres-own-profile.ts';
import {listOwnSessions,revokeOtherOwnSession} from './postgres-own-sessions.ts';
import {mandiriReadiness} from './kopra/mandiri-config.ts';
import {openLiveWorkspace,endRevokedLiveSession} from './postgres-live-workspace.ts';
import {personalOverview} from './postgres-personal-overview.ts';
import {FINANCE_REVIEW_KINDS,listFinanceReviewCenter,returnFinanceReview,FinanceReviewConflict,type ReviewKind} from './postgres-finance-review-center.ts';
import {listFinanceInputDrafts,saveFinanceInputDraft,loadFinanceInputSubmission,type FinanceInputBinding} from './postgres-finance-input-drafts.ts';
import {listCommercialDrafts,saveCommercialDraft,submitCommercialDraft} from './postgres-commercial-draft-repository.ts';
import {listDeferredTaskTime,resolveDeferredTaskTime} from './postgres-task-time-handoff.ts';
import {saveProjectCreationDraft,listProjectCreationDrafts} from './postgres-project-draft-repository.ts';
import {listSalesTargets,saveSalesTarget} from './postgres-sales-target-repository.ts';
import {salesWorkspace} from './postgres-sales-workspace.ts';
import {assignedSalesOwnerSQL, hasAssignedSales, isFinanceSalesEligible} from './scoped-sales-access.ts';
import {isFinanceApprovalOwner,mayRecordFinance} from './finance-owner-authority.ts';
import {accessProfile, type BusinessRole} from '../src/lib/amsAccessPolicy.ts';
import {postgresGlobalSearch,SEARCH_QUERY_LIMIT} from './postgres-global-search.ts';
import {integrationDiagnostics,externalProviderEnabled,type LocalIntegrationEvidence} from './integration-diagnostics.ts';
import {postgresClientServiceRepository} from './postgres-client-service-repository.ts';
import {postgresProjectDeliveryRepository} from './postgres-project-delivery-repository.ts';
import {postgresContractHandoffRepository} from './postgres-contract-handoff-repository.ts';
import {postgresQualificationRepository} from './postgres-qualification-repository.ts';
import {postgresFollowUpRepository,followUpView} from './postgres-follow-up-repository.ts';
import {submissionFingerprint,sameSubmission,validateLeadPatch,businessLeadStatuses,chooseClientIdentity,normalizeIdentity,sourceHistory} from './inquiry-controls.ts';
import {postgresMfaEvidence} from './postgres-mfa-evidence.ts';
import {encryptPrivateDocument,decryptPrivateDocument} from './private-document-crypto.ts';
import {getDocumentVaultHealth} from './document-vault-health.ts';
import {inspectSchemaIsolation} from './postgres-schema-isolation.ts';
import {hasReviewedMigrationVariant,migrationReviewBinding,migrationReleaseFingerprint} from './migration-review-evidence.ts';
import {readReviewedReference,storeReviewedReference} from './postgres-display-reference.ts';
import {UNAVAILABLE_REFERENCE,referenceRateStatus} from '../src/lib/displayExchangeRates.ts';
import {providerEncryptionEvidence} from './provider-encryption-evidence.ts';
import {safeErrorDiagnostic} from './safe-error.ts';
import {isIssuedInvoice,isRecordedExpense,nativeInvoiceAmounts,jakartaDate} from '../src/lib/issuedInvoiceMetrics.ts';
import {drainInternalNotifications,notificationDeliveryHistory,reviewNotificationDelivery} from './postgres-notification-outbox.ts';
import {completeReconciliationChecks,validReconciliationTime} from './reconciliation-evidence.ts';
import {readNativeReconciliationEvidence} from './native-reconciliation-evidence.ts';
import {canManageProjectPortfolio,projectRecordScope,isProjectMember,isTaskAssignedToScope,canReadProjectRecord,scopedProjectRecord,scopedTaskRecord,filterProjectRecords,filterTaskRecords,filterTimeLogRecords,assertContributorProjectPatch} from './project-record-access.ts';
import {canManageApplicants,isCareerLead,isClientInquiry,isRecruitmentDocument,isPublicLeadUpload} from './applicant-access.ts';
import {getWorkspaceDateOnly,isTaskCalendarOverdue} from '../src/lib/projectDeadlineFilters.ts';
import express, { Router, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { 
  getDatabase,
  saveDatabase,
  createDatabaseBackup,
  listDatabaseBackups,
  verifyDatabaseBackupIntegrity,
  recordAuditLog,
  hashSessionToken,
  StoredUser,
  verifyAuditLogChain,
  isDataEncryptionEnabled
} from './db';
import { 
  authenticate,
  validateCsrf,
  setCsrfCookie,
  clearCsrfCookie,
  requireAuth,
  requirePermission,
  requireFinanceApprovalOwner,
  createSession,
  revokeSession,
  revokeAllUserSessions,
  verifyPasswordForUser,
  preparePassword,
  checkLockout,
  recordFailedLogin,
  clearLockout,
  AuthenticatedRequest,
  rateLimitPublic,
  rateLimitAuthenticated,
  requireAnyPermission,
  isAllowedLoginOrigin,
  requireMaster,
  isMasterAdministrator,
  generateMfaSecret,
  buildMfaOtpUri,
  verifyTotpCode,
  generateMfaRecoveryCodes,
  hashMfaRecoveryCode,
  verifyMfaRecoveryCode,
  issueMfaChallenge,
  completeMfaLogin,
  setMfaChallengeCookie,
  clearMfaChallengeCookie,
  verifyMfaTrustToken,
  createMfaTrustToken,
  setMfaTrustCookie
} from './auth';
import { getDataSourceMode } from './data-source.ts';
import { isProductionRuntime } from './runtime.ts';
import { createClientSlug } from '../src/lib/clientStore.ts';
import { loadApplicationDatabase } from './application-data-repository.ts';
import { postgresAuthRepository } from './postgres-repository.ts';
import { postgresClientRepository } from './postgres-client-repository.ts';
import { postgresClientInteractionRepository, type ClientInteractionType } from './postgres-client-interaction-repository.ts';
import { postgresProjectRepository, ProjectConcurrencyError } from './postgres-project-repository.ts';
import { postgresVendorRepository } from './postgres-vendor-repository.ts';
import { postgresFinanceWorkbookRepository, FinanceWorkbookConflictError, FinanceWorkbookNotFoundError, FinanceWorkbookPeriodClosedError, FinanceWorkbookValidationError } from './postgres-finance-workbook-repository.ts';
import { postgresLeadRepository } from './postgres-lead-repository.ts';
import { postgresCrmDealRepository } from './postgres-crm-deal-repository.ts';
import { postgresProposalRepository } from './postgres-proposal-repository.ts';
import { postgresTaskRepository } from './postgres-task-repository.ts';
import { postgresTimeLogRepository } from './postgres-time-log-repository.ts';
import { postgresInvoiceRepository } from './postgres-invoice-repository.ts';
import { postgresExpenseRepository, ExpenseImmutableError, ExpenseNotFoundError, ExpenseVersionConflictError, ExpenseProjectNotFoundError } from './postgres-expense-repository.ts';
import { buildFinanceSourceJournalDrafts,financeSourceAccountingSnapshot,financeReconciliationExceptions, getInvoiceCollected, getInvoiceOutstanding } from '../src/lib/financeWorkbook.ts';
import { postgresApprovalRepository } from './postgres-approval-repository.ts';
import { postgresNotificationRepository } from './postgres-notification-repository.ts';
import { canViewNotification, getHiddenNotificationTypes,getRecipientOnlyNotificationTypes } from './notification-access.ts';
import { postgresDocumentRepository } from './postgres-document-repository.ts';
import { postgresContractRepository } from './postgres-contract-repository.ts';
import { postgresAuditLogRepository } from './postgres-audit-log-repository.ts';
import { postgresCmsRepository } from './postgres-cms-repository.ts';
import { postgresNotificationSettingsRepository } from './postgres-notification-settings-repository.ts';
import { getDocumentStorage } from './document-storage.ts';
import { getPostgresBackupHealth } from './postgres-backup-health.ts';
import { checkPostgresConnection, getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { loadPostgresMigrations } from './postgres-migrations.ts';
import { isFirebaseAuthEnabled, verifyFirebaseIdToken } from './firebase-token.ts';
import { registerInsightRoutes } from './insight-routes.ts';
import { installRouterErrorForwarding } from './async-route-errors.ts';
import { normalizeCareerPosition, slugifyCareerPosition, type CareerPosition } from './career-content.ts';
import {resolveActorUsernames,withHistoryUsernames,withCreatorUsernames} from './actor-usernames.ts';
import {postgresCmsEditorial,editorialKinds,EditorialConflict,adminEditorialStages,mayCeoSelfApproveCms,type EditorialKind} from './postgres-cms-editorial.ts';
import {postgresPeopleOperations,peopleKinds,PeopleConflict,type PeopleKind} from './postgres-people-operations.ts';
import {postgresPeopleDevelopment,developmentKinds,type DevelopmentKind} from './postgres-people-development.ts';
import {postgresTimesheetRepository,TimesheetConflict} from './postgres-timesheet-repository.ts';
import {postgresResourceCapacity,CapacityConflict} from './postgres-resource-capacity.ts';
import {postgresVendorEngagements,VendorAgreementConflict} from './postgres-vendor-engagements.ts';
import {minorUnits,validFinanceDay,financeToday} from './finance-minor-units.ts';
import {applicantDecisionPatch} from '../src/lib/applicantWorkflow.ts';


const MAX_PUBLIC_TEXT = 4000;
const MAX_INTERNAL_TEXT = 5000;
const CRM_STAGES = ['new', 'contacted', 'proposal', 'negotiation', 'won', 'lost'] as const;
const DEAL_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
function makeAuditEntry(req: AuthenticatedRequest, action: string, details: string, severity: 'info' | 'warning' | 'critical' = 'info') {
  return { action, actor: req.user!.username, actorRole: req.user!.role, actorUserId: req.user!.id, ip: req.ip, userAgent: req.headers['user-agent'] as string, details, severity };
}

async function writeAuditLog(entry: Parameters<typeof recordAuditLog>[0]): Promise<void> {
  if (getDataSourceMode() === 'postgres') {
    try {
      await postgresAuditLogRepository.append({
        ...entry,
        actor: String(entry.actor || 'system'),
        actorRole: String(entry.actorRole || 'system'),
        ip: String(entry.ip || ''),
        userAgent: String(entry.userAgent || ''),
        details: String(entry.details || ''),
        severity: entry.severity || 'info'
      });
    } catch (error) {
      console.error('[Audit] PostgreSQL audit append failed:', safeErrorDiagnostic(error));
    }
    return;
  }
  recordAuditLog(entry);
}


function cleanText(value: unknown, max = MAX_INTERNAL_TEXT): string {
  return String(value ?? '').trim().slice(0, max);
}

function isAllowedPublicOrigin(origin: string): boolean {
  const configured = String(process.env.PUBLIC_SITE_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const candidates = ['https://kapitech.id', 'https://www.kapitech.id', 'https://ams.kapitech.id', ...configured];
  const allowedOrigins = new Set<string>();

  for (const candidate of candidates) {
    try {
      allowedOrigins.add(new URL(candidate).origin);
    } catch {
      // Ignore malformed origin configuration.
    }
  }

  try {
    return allowedOrigins.has(new URL(origin).origin);
  } catch {
    return false;
  }
}

function cleanOptionalUrl(value: unknown): string {
  const candidate = cleanText(value, 2000);
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function cleanInternalDocumentUrl(value: unknown): string {
  const candidate = cleanText(value, 500);
  return /^\/api\/documents\/[^/]+\/content$/i.test(candidate) ? candidate : '';
}

function pickFields<T extends Record<string, unknown>>(source: Record<string, unknown>, fields: readonly string[]): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(source, field)) result[field] = source[field];
  }
  return result as Partial<T>;
}

function normalizeProbability(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(1, Math.max(0, numeric > 1 ? numeric / 100 : numeric));
}

const MAX_MONEY = 100_000_000_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidEmail(value: unknown): boolean {
  const email = String(value ?? '').trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

function isValidDate(value: unknown): boolean {
  if (!ISO_DATE_PATTERN.test(String(value ?? ''))) return false;
  const parsed = new Date(String(value) + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === String(value);
}

function normalizeNumber(value: unknown, min: number, max: number, fallback?: number): number | null {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) return fallback ?? null;
  return Math.round(numeric * 100) / 100;
}

function normalizeStringArray(value: unknown, maxItems = 50, maxLength = 160): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxItems).map(item => cleanText(item, maxLength)).filter(Boolean);
}

function slugifyCmsProject(value: unknown): string {
  return cleanText(value, 160)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function normalizeCmsProjectPatch(source: Record<string, unknown>): Record<string, unknown> {
  const patch = pickFields(source, [
    'slug', 'title', 'client', 'industry', 'pillar', 'service', 'featured', 'image', 'gallery',
    'desc', 'descId', 'challenge', 'challengeId', 'solution', 'solutionId',
    'execution', 'executionId', 'outcome', 'outcomeId',
    'deliverables', 'technologies', 'impact', 'year', 'isPublished'
  ]);

  for (const key of ['title', 'client', 'industry', 'service', 'desc', 'descId', 'challenge', 'challengeId', 'solution', 'solutionId', 'execution', 'executionId', 'outcome', 'outcomeId'] as const) {
    if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'title' ? 240 : 5000);
  }

  if (patch.slug !== undefined) patch.slug = slugifyCmsProject(patch.slug);
  if (patch.image !== undefined) patch.image = cleanText(patch.image, 500_000);
  if (patch.year !== undefined) {
    const year = cleanText(patch.year, 4);
    patch.year = /^\d{4}$/.test(year) ? year : '';
  }

  if (patch.pillar !== undefined) {
    const pillar = cleanText(patch.pillar, 80);
    if (!['Visual Experience', 'Innovation Development'].includes(pillar)) throw new Error('Invalid CMS project pillar.');
    patch.pillar = pillar;
  }

  if (patch.featured !== undefined) patch.featured = Boolean(patch.featured);
  if (patch.gallery !== undefined) patch.gallery = normalizeStringArray(patch.gallery, 20, 2000).filter((url) => /^https?:\/\//i.test(url));

  if (patch.isPublished !== undefined) patch.isPublished = Boolean(patch.isPublished);
  if (patch.deliverables !== undefined) patch.deliverables = normalizeStringArray(patch.deliverables, 24, 240);
  if (patch.technologies !== undefined) patch.technologies = normalizeStringArray(patch.technologies, 32, 120);
  if (patch.impact !== undefined) {
    patch.impact = Array.isArray(patch.impact)
      ? patch.impact.slice(0, 8).map((metric: any) => ({
          label: cleanText(metric?.label, 120),
          value: cleanText(metric?.value, 120)
        })).filter((metric: any) => metric.label && metric.value)
      : [];
  }

  return patch;
}

async function resolveCmsProjectSlug(candidateInput: unknown, fallbackTitle: unknown, currentId?: string): Promise<string> {
  const base = slugifyCmsProject(candidateInput) || slugifyCmsProject(fallbackTitle);
  if (!base) return '';

  const projects = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.list('project')
    : getDatabase().cmsProjects;

  const used = new Set(
    projects
      .filter((item: any) => String(item?.id || '') !== String(currentId || ''))
      .map((item: any) => slugifyCmsProject(item?.slug))
      .filter(Boolean)
  );

  let slug = base;
  let suffix = 2;
  while (used.has(slug)) {
    const suffixText = '-' + suffix;
    slug = (base.slice(0, Math.max(1, 120 - suffixText.length)) + suffixText).replace(/-+/g, '-');
    suffix += 1;
  }

  return slug;
}

async function resolveCmsServiceSlug(candidateInput: unknown, fallbackTitle: unknown, currentId?: string): Promise<string> {
  const base = slugifyCmsProject(candidateInput) || slugifyCmsProject(fallbackTitle);
  if (!base) return '';
  const services = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.list('service')
    : getDatabase().cmsServices;
  const used = new Set(
    services
      .filter((item: any) => String(item?.id || '') !== String(currentId || ''))
      .map((item: any) => slugifyCmsProject(item?.slug))
      .filter(Boolean)
  );
  let slug = base;
  let suffix = 2;
  while (used.has(slug)) {
    const suffixText = '-' + suffix;
    slug = (base.slice(0, Math.max(1, 120 - suffixText.length)) + suffixText).replace(/-+/g, '-');
    suffix += 1;
  }
  return slug;
}

function getInvoicePaidAmount(invoice: any): number {
  const payments = Array.isArray(invoice?.payments) ? invoice.payments : [];
  if (payments.length > 0) {
    return payments.reduce((sum: number, payment: any) => sum + (Number(payment?.amount) || 0), 0);
  }
  return Math.max(0, Number(invoice?.amountPaid) || 0);
}

function getInvoiceBalanceDue(invoice: any): number {
  const total = Math.max(0, Number(invoice?.total) || 0);
  return Math.max(0, total - getInvoicePaidAmount(invoice));
}

const LEAD_ATTRIBUTION_KEYS = [
  'anonymousId',
  'landing_path',
  'referrer_host',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'gclid',
  'fbclid',
  'li_fat_id',
  'language',
] as const;

function sanitizeLeadAttribution(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object') return {};

  const source = input as Record<string, unknown>;
  const sanitizeRecord = (value: unknown): Record<string, string> => {
    if (!value || typeof value !== 'object') return {};

    const record = value as Record<string, unknown>;
    const result: Record<string, string> = {};

    for (const key of LEAD_ATTRIBUTION_KEYS) {
      const raw = record[key];
      if (typeof raw !== 'string') continue;
      const clean = cleanText(raw, 500);
      if (clean) result[key] = clean;
    }

    return result;
  };

  const single = sanitizeRecord(source);
  const firstTouch = sanitizeRecord(source.firstTouch);
  const lastTouch = sanitizeRecord(source.lastTouch);
  const anonymousId = typeof source.anonymousId === 'string' ? cleanText(source.anonymousId, 100) : '';

  return {
    ...(anonymousId ? { anonymousId } : {}),
    ...(Object.keys(firstTouch).length > 0 ? { firstTouch } : {}),
    ...(Object.keys(lastTouch).length > 0 ? { lastTouch } : {}),
    ...(Object.keys(single).length > 0 ? { current: single } : {}),
  };
}

async function dispatchLeadTelegramNotification(
  lead: {
    fullName: string;
    company: string;
    email: string;
    phone: string;
    services: string[];
    budget: string;
    message: string;
    type?: string;
    positionTitle?: string;
    experienceYears?: string;
    specialty?: string;
    tools?: string;
    location?: string;
  },
  settings: {
    isTelegramActive: boolean;
    telegramChatId: string;
    telegramBotToken?: string;
  }
): Promise<void> {
  const botToken = (process.env.KAPITECH_TELEGRAM_BOT_TOKEN || settings.telegramBotToken || '').trim();
  const chatId = (process.env.KAPITECH_TELEGRAM_CHAT_ID || settings.telegramChatId || '').trim();

  if (!externalProviderEnabled('telegram') || !settings.isTelegramActive || !botToken || !chatId) return;

  const isCareer = lead.type === 'career';
  const telegramText = isCareer
    ? `🔔 *New Kapitech Job Application*\\n\\n` +
      `👤 *Candidate:* ${lead.fullName}\\n` +
      `💼 *Position:* ${lead.positionTitle || lead.specialty || '-'}\\n` +
      `✉️ *Email:* ${lead.email}\\n` +
      `📞 *Phone:* ${lead.phone || '-'}\\n` +
      `📍 *Location:* ${lead.location || '-'}\\n` +
      `⏱️ *Experience:* ${lead.experienceYears || '-'}\\n` +
      `🛠️ *Tools:* ${lead.tools || '-'}\\n\\n` +
      `💬 *Message:*\\n_${lead.message.slice(0, 300)}_`
    : `🔔 *New Kapitech Lead Received*\\n\\n` +
      `👤 *Name:* ${lead.fullName}\\n` +
      `🏢 *Company:* ${lead.company || '-'}\\n` +
      `✉️ *Email:* ${lead.email}\\n` +
      `📞 *Phone:* ${lead.phone || '-'}\\n` +
      `🛠️ *Services:* ${lead.services.join(', ') || '-'}\\n` +
      `💰 *Budget:* ${lead.budget || '-'}\\n\\n` +
      `💬 *Message:*\\n_${lead.message.slice(0, 300)}_`;

  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: telegramText }),
      redirect:'error',signal:AbortSignal.timeout(10000)
    });
  } catch (error) {
    console.debug('[Notifications] Telegram lead notification failed:', safeErrorDiagnostic(error));
  }
}

function pushNotification(
  db: ReturnType<typeof getDatabase> | undefined,
  input: {
    title: string;
    message: string;
    type: 'lead' | 'finance' | 'approval' | 'project' | 'system';
    severity?: 'info' | 'warning' | 'danger' | 'critical';
    linkUrl?: string;
    recipientUserId?: string;
  }
): void {
  const notification = {
    id: `notif_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    title: cleanText(input.title, 180),
    message: cleanText(input.message, 1000),
    type: input.type,
    severity: input.severity || 'info',
    read: false,
    readBy: [],
    recipientUserId: input.recipientUserId || undefined,
    linkUrl: input.linkUrl || '/admin/dashboard',
    timestamp: new Date().toISOString()
  };

  if(!db)throw Error('JSON notification source required.');
  if (!Array.isArray(db.notifications)) db.notifications = [];
  db.notifications.unshift(notification);
  db.notifications = db.notifications.slice(0, 500);
}

export const apiRouter = Router();
// Express 4 does not automatically forward rejected handler Promises to next(error).
installRouterErrorForwarding(apiRouter);

// Apply auth header checking on all API requests
apiRouter.use(authenticate);
apiRouter.use(validateCsrf);

// These endpoints enforce their own stricter rate limits below. Do not let a valid
// but stale session cookie consume the general authenticated budget before login
// can reach its dedicated IP-based limiter.
const AUTH_ENDPOINTS_WITH_DEDICATED_LIMIT = new Set([
  '/auth/login',
  '/auth/firebase-login',
  '/auth/mfa/verify',
  '/auth/me',
  '/auth/logout'
]);

apiRouter.use((req: AuthenticatedRequest, res: Response, next) => {
  if (!req.user || AUTH_ENDPOINTS_WITH_DEDICATED_LIMIT.has(req.path)) return next();
  return rateLimitAuthenticated(300, 60 * 1000)(req, res, next);
});

// ----------------------------------------------------
// 1. AUTHENTICATION & SESSION MANAGEMENT
// ----------------------------------------------------

function isAllowedAuthOrigin(req: Request): boolean {
  const origin = req.get('origin');
  if (!origin) return true;

  const configuredAppUrl = String(process.env.APP_URL || '').trim();
  const requestOrigin = req.protocol + '://' + (req.get('host') || '');
  return isAllowedLoginOrigin(origin, configuredAppUrl, requestOrigin);
}

apiRouter.post('/auth/login', rateLimitPublic(10, 15 * 60 * 1000), async (req: Request, res: Response): Promise<void> => {
  if (!isAllowedAuthOrigin(req)) {
    res.status(403).json({ success: false, error: 'Security validation failed.' });
    return;
  }

  const { identifier, password, rememberMe } = req.body;
  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'unknown';

  if (!identifier || !password) {
    res.status(400).json({ success: false, error: 'Username/email and password are required.' });
    return;
  }

  const cleanIdentifier = String(identifier).trim().toLowerCase();
  let lockout;
  try {
    lockout = await checkLockout(cleanIdentifier, ip);
  } catch (error) {
    console.error('[Auth] Login lockout check failed:', safeErrorDiagnostic(error));
    res.status(503).json({ success: false, error: 'Authentication security controls are temporarily unavailable.' });
    return;
  }
  if (lockout.isLocked) {
    res.status(429).json({
      success: false,
      error: `Security Lockout: Too many failed login attempts. Please try again in ${lockout.remainingSeconds}s.`
    });
    return;
  }

  let db;
  let user: StoredUser | null;
  try {
    if (getDataSourceMode() === 'postgres') {
      user = await postgresAuthRepository.findUserByIdentifier(cleanIdentifier);
    } else {
      db = getDatabase();
      user = db.users.find(u => u.username.toLowerCase() === cleanIdentifier || u.email.toLowerCase() === cleanIdentifier) || null;
    }
  } catch (error) {
    console.error('[Auth] Failed to initialize authentication database:', safeErrorDiagnostic(error));
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('ADMIN_INITIAL_PASSWORD')) {
      res.status(503).json({
        success: false,
        error: 'Authentication is not initialized. Configure ADMIN_INITIAL_PASSWORD in the hosting environment, then restart the application.'
      });
      return;
    }
    res.status(503).json({
      success: false,
      error: 'Authentication service is temporarily unavailable. Check the server runtime logs.'
    });
    return;
  }

  if (!user || user.status === 'suspended') {
    let lockoutState;
    try {
      lockoutState = await recordFailedLogin(cleanIdentifier, ip);
    } catch (error) {
      console.error('[Auth] Failed-login security control failed:', safeErrorDiagnostic(error));
      res.status(503).json({ success: false, error: 'Authentication security controls are temporarily unavailable.' });
      return;
    }
    await writeAuditLog({
      action: 'LOGIN_FAILED',
      actor: cleanIdentifier,
      actorRole: 'anonymous',
      ip,
      userAgent,
      details: 'Failed login attempt: Account not found or suspended.',
      severity: 'warning'
    });
    if (lockoutState.isLocked) {
      res.status(429).json({
        success: false,
        error: `Security Lockout: Too many failed login attempts. Please try again in ${lockoutState.remainingSeconds}s.`,
        remainingSeconds: lockoutState.remainingSeconds
      });
      return;
    }
    res.status(401).json({ success: false, error: 'Invalid username/email or password.' });
    return;
  }

  if (!verifyPasswordForUser(password, user)) {
    let lockoutState;
    try {
      lockoutState = await recordFailedLogin(cleanIdentifier, ip);
    } catch (error) {
      console.error('[Auth] Failed-login security control failed:', safeErrorDiagnostic(error));
      res.status(503).json({ success: false, error: 'Authentication security controls are temporarily unavailable.' });
      return;
    }
    await writeAuditLog({
      action: 'LOGIN_FAILED',
      actor: user.username,
      actorRole: user.role,
      ip,
      userAgent,
      details: 'Failed login attempt: Incorrect password.',
      severity: 'warning'
    });
    if (lockoutState.isLocked) {
      res.status(429).json({
        success: false,
        error: `Security Lockout: Too many failed login attempts. Please try again in ${lockoutState.remainingSeconds}s.`,
        remainingSeconds: lockoutState.remainingSeconds
      });
      return;
    }
    res.status(401).json({ success: false, error: 'Invalid username/email or password.' });
    return;
  }

  // Password verified. Complete legacy hash migration before deciding whether a second factor is required.
  try {
    await clearLockout(cleanIdentifier, ip);

    if ((user.passwordAlgorithm || 'pbkdf2-sha512') !== 'scrypt-v1') {
      const prepared = preparePassword(password);
      if (getDataSourceMode() === 'postgres') {
        const migrated=await postgresAuthRepository.updateUserPassword(user.id,prepared.passwordHash,prepared.salt,prepared.passwordAlgorithm,{expected:user});
        if(!migrated){res.status(401).json({success:false,error:'Credentials changed. Please sign in again.'});return;}
      }
      user.salt = prepared.salt;
      user.passwordHash = prepared.passwordHash;
      user.passwordAlgorithm = prepared.passwordAlgorithm;
      if(getDataSourceMode()==='json')saveDatabase(db);
    }

    const trustedMfaDevice = user.mfaEnabled && verifyMfaTrustToken(
      req.headers.cookie
        ?.split(';')
        .map(part => part.trim())
        .find(part => part.startsWith('kapi_mfa_trust='))
        ?.slice('kapi_mfa_trust='.length) || '',
      user,
      userAgent
    );

    if (user.mfaEnabled && !trustedMfaDevice) {
      if (!user.mfaSecret) {
        res.status(503).json({
          success: false,
          error: 'MFA is enabled but not configured correctly. Contact a Master administrator.'
        });
        return;
      }

      const challenge = await issueMfaChallenge(user.id, Boolean(rememberMe),user);
      setMfaChallengeCookie(res, challenge);
      setCsrfCookie(res);

      await writeAuditLog({
        action: 'LOGIN_MFA_CHALLENGE',
        actor: user.username,
        actorRole: user.role,
        ip,
        userAgent,
        details: 'Password accepted; TOTP second factor is configured and required to complete sign-in.',
        severity: 'info'
      });

      res.json({
        success: true,
        requiresMfa: true,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          mfaEnabled: true
        }
      });
      return;
    }

    const nowIso = new Date().toISOString();
    user.lastLogin = nowIso;
    if (getDataSourceMode() === 'postgres') await postgresAuthRepository.touchUserLastLogin(user.id, nowIso);
    else saveDatabase(db);
    const session = await createSession(user, ip, userAgent, Boolean(rememberMe));

    await writeAuditLog({
      action: 'LOGIN_SUCCESS',
      actor: user.username,
      actorRole: user.role,
      ip,
      userAgent,
      details: `User ${user.username} authenticated successfully.`,
      severity: 'info'
    });

    const cookieMaxAge = rememberMe ? 24 * 3600 : 12 * 3600;
    const secureCookie = isProductionRuntime() ? ' Secure;' : '';
    res.append('Set-Cookie', `kapi_session=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookieMaxAge};${secureCookie}`);
    setCsrfCookie(res);

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        accessLevel: user.accessLevel, businessRole: user.businessRole,
        financeApprovalOwner:isFinanceApprovalOwner(user), financeRecorder:mayRecordFinance(user),
        stakeholderType: user.stakeholderType,
        permissions: user.permissions,
        division: user.division,
        mfaEnabled: user.mfaEnabled,
        lastLogin: user.lastLogin
      }
    });
  } catch (error) {
    console.error('[Auth] Failed to create authenticated session:', safeErrorDiagnostic(error));
    res.status(503).json({
      success: false,
      error: 'Login could not be completed because the server session store is unavailable. Check the server runtime logs.'
    });
  }
});

apiRouter.post('/auth/firebase-login', rateLimitPublic(10, 15 * 60 * 1000), async (req: Request, res: Response): Promise<void> => {
  if (!isAllowedAuthOrigin(req)) {
    res.status(403).json({ success: false, error: 'Security validation failed.' });
    return;
  }

  if (!isFirebaseAuthEnabled()) {
    res.status(404).json({ success: false, error: 'Firebase authentication is not enabled.' });
    return;
  }

  if (getDataSourceMode() !== 'postgres') {
    res.status(503).json({ success: false, error: 'Firebase authentication requires the PostgreSQL datasource.' });
    return;
  }

  const idToken = String(req.body?.idToken || '').trim();
  const rememberMe = Boolean(req.body?.rememberMe);
  if (!idToken || idToken.length > 5000) {
    res.status(400).json({ success: false, error: 'A valid Firebase ID token is required.' });
    return;
  }

  const ip = req.ip || req.socket.remoteAddress || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'unknown';

  try {
    const firebaseUser = await verifyFirebaseIdToken(idToken);
    let user = await postgresAuthRepository.findUserByFirebaseUid(firebaseUser.uid);

    if (!user) {
      user = await postgresAuthRepository.findUserByIdentifier(firebaseUser.email);
      if (!user || user.status === 'suspended') {
        await writeAuditLog({
          action: 'LOGIN_FAILED_FIREBASE',
          actor: firebaseUser.email,
          actorRole: 'anonymous',
          ip,
          userAgent,
          details: 'Firebase identity verified, but no active PostgreSQL AMS account is mapped to the verified email address.',
          severity: 'warning'
        });
        res.status(401).json({ success: false, error: 'No active AMS account is mapped to this Firebase email address.' });
        return;
      }

      const linked = await postgresAuthRepository.linkFirebaseUid(user.id, firebaseUser.uid);
      if (!linked) {
        const existingFirebaseUser = await postgresAuthRepository.findUserByFirebaseUid(firebaseUser.uid);
        if (!existingFirebaseUser || existingFirebaseUser.id !== user.id) {
          res.status(409).json({ success: false, error: 'This Firebase identity is already linked to another AMS account.' });
          return;
        }
      }
    }

    if (!user || user.status === 'suspended') {
      await writeAuditLog({
        action: 'LOGIN_FAILED_FIREBASE',
        actor: firebaseUser.email,
        actorRole: 'anonymous',
        ip,
        userAgent,
        details: 'Firebase identity verified, but no active PostgreSQL AMS account is mapped to the verified email address.',
        severity: 'warning'
      });
      res.status(401).json({ success: false, error: 'No active AMS account is mapped to this Firebase email address.' });
      return;
    }

    const trustedMfaDevice = user.mfaEnabled && verifyMfaTrustToken(
      req.headers.cookie
        ?.split(';')
        .map(part => part.trim())
        .find(part => part.startsWith('kapi_mfa_trust='))
        ?.slice('kapi_mfa_trust='.length) || '',
      user,
      userAgent
    );

    if (user.mfaEnabled && !trustedMfaDevice) {
      if (!user.mfaSecret) {
        res.status(503).json({ success: false, error: 'MFA is enabled but not configured correctly. Contact a Master administrator.' });
        return;
      }

      const challenge = await issueMfaChallenge(user.id, rememberMe,user);
      setMfaChallengeCookie(res, challenge);
      setCsrfCookie(res);

      await writeAuditLog({
        action: 'LOGIN_MFA_CHALLENGE_FIREBASE',
        actor: user.username,
        actorRole: user.role,
        ip,
        userAgent,
        details: 'Firebase identity accepted; TOTP second factor is required to complete the server session.',
        severity: 'info'
      });

      res.json({
        success: true,
        requiresMfa: true,
        provider: 'firebase',
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          mfaEnabled: true
        }
      });
      return;
    }

    const nowIso = new Date().toISOString();
    user.lastLogin = nowIso;
    await postgresAuthRepository.touchUserLastLogin(user.id, nowIso);
    const session = await createSession(user, ip, userAgent, rememberMe);

    await writeAuditLog({
      action: 'LOGIN_SUCCESS_FIREBASE',
      actor: user.username,
      actorRole: user.role,
      ip,
      userAgent,
      details: `User ${user.username} authenticated through Firebase and mapped to the PostgreSQL AMS account.`,
      severity: 'info'
    });

    const cookieMaxAge = rememberMe ? 24 * 3600 : 12 * 3600;
    const secureCookie = isProductionRuntime() ? ' Secure;' : '';
    res.append('Set-Cookie', `kapi_session=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookieMaxAge};${secureCookie}`);
    setCsrfCookie(res);

    res.json({
      success: true,
      provider: 'firebase',
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        email: user.email,
        role: user.role,
        accessLevel: user.accessLevel, businessRole: user.businessRole,
        financeApprovalOwner:isFinanceApprovalOwner(user), financeRecorder:mayRecordFinance(user),
        stakeholderType: user.stakeholderType,
        permissions: user.permissions,
        division: user.division,
        mfaEnabled: user.mfaEnabled,
        lastLogin: user.lastLogin
      }
    });
  } catch (error) {
    console.error('[Auth] Firebase login failed:', safeErrorDiagnostic(error));
    await writeAuditLog({
      action: 'LOGIN_FAILED_FIREBASE',
      actor: 'firebase',
      actorRole: 'anonymous',
      ip,
      userAgent,
      details: 'Firebase ID token verification or PostgreSQL account mapping failed.',
      severity: 'warning'
    });
    res.status(401).json({ success: false, error: 'Firebase authentication could not be verified.' });
  }
});

apiRouter.post('/auth/mfa/verify', rateLimitPublic(10, 5 * 60 * 1000), async (req: Request, res: Response): Promise<void> => {
  if (!isAllowedAuthOrigin(req)) {
    res.status(403).json({ success: false, error: 'Security validation failed.' });
    return;
  }

  const challengeToken = req.headers.cookie
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith('kapi_mfa_challenge='))
    ?.slice('kapi_mfa_challenge='.length) || '';
  let token:string;
  try { token=decodeURIComponent(challengeToken); } catch {token='';}
  const code=String(req.body?.code||'').trim(),trustDevice=Boolean(req.body?.trustDevice);
  let completion;
  try{
    completion=await completeMfaLogin(token,code,req.ip||'unknown',req.headers['user-agent']||'unknown',user=>({
      action: 'LOGIN_SUCCESS',actor:user.username,actorRole:user.role,actorUserId:user.id,
      ip:req.ip,userAgent:req.headers['user-agent'] as string,
      details:`User ${user.username} authenticated successfully with MFA.`,severity:'info'
    }));
  }catch{
    res.status(503).json({success:false,error:'MFA verification could not be completed. Please sign in again.'});return;
  }
  if(completion.status==='expired'){clearMfaChallengeCookie(res);res.status(401).json({success:false,error:'MFA challenge expired. Please sign in again.'});return;}
  if(completion.status==='invalid'){
    if(completion.failedAttempts>=5)clearMfaChallengeCookie(res);
    await writeAuditLog({action: 'MFA_VERIFY_FAILED',actor:completion.user.username,actorRole:completion.user.role,ip:req.ip,userAgent:req.headers['user-agent'] as string,details:'Invalid or unavailable MFA verification code during sign-in.',severity:'warning'});
    res.status(401).json({success:false,error:'Invalid verification code.'});return;
  }
  const {user,session}=completion;
  const cookieMaxAge = session.rememberMe ? 24 * 3600 : 12 * 3600;
  const secureCookie = isProductionRuntime() ? ' Secure;' : '';
  res.append('Set-Cookie', `kapi_session=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${cookieMaxAge};${secureCookie}`);
  clearMfaChallengeCookie(res);
  if (trustDevice) {
    const trustToken = createMfaTrustToken(user, req.headers['user-agent'] || 'unknown');
    if (trustToken) setMfaTrustCookie(res, trustToken);
  }
  setCsrfCookie(res);

  res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
        accessLevel: user.accessLevel, businessRole: user.businessRole,
        financeApprovalOwner:isFinanceApprovalOwner(user), financeRecorder:mayRecordFinance(user),
      stakeholderType: user.stakeholderType,
      permissions: user.permissions,
      division: user.division,
      mfaEnabled: user.mfaEnabled,
      lastLogin: user.lastLogin
    }
  });
});

apiRouter.post('/auth/mfa/setup/start', requireAuth, rateLimitAuthenticated(5, 15 * 60 * 1000), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  if (user.mfaEnabled) {
    res.status(409).json({ success: false, error: 'MFA is already enabled.' });
    return;
  }

  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const current = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.findUserById(user.id) : db!.users.find(item => item.id === user.id) || null;
  if (!current) {
    res.status(404).json({ success: false, error: 'Account not found.' });
    return;
  }

  if(current.mfaEnabled){res.status(409).json({success:false,error:'MFA is already enabled.'});return;}
  const expectedPending=current.mfaPendingSecret,expectedPendingAt=current.mfaPendingSecretCreatedAt;
  const secret = generateMfaSecret();
  current.mfaPendingSecret = secret;
  current.mfaPendingSecretCreatedAt = new Date().toISOString();
  if (getDataSourceMode() === 'postgres') {
    const updated=await postgresAuthRepository.updateUserMfa(current.id, { mfaEnabled: false, mfaSecret: null, mfaPendingSecret: secret, mfaPendingSecretCreatedAt: current.mfaPendingSecretCreatedAt, mfaRecoveryCodeHashes: [] },{requireActiveSessionHash:req.sessionToken?hashSessionToken(req.sessionToken):undefined,verifyCurrent:locked=>!locked.mfaEnabled&&locked.mfaPendingSecret===expectedPending&&locked.mfaPendingSecretCreatedAt===expectedPendingAt});
    if(!updated){res.status(409).json({success:false,error:'MFA setup changed. Refresh before continuing.'});return;}
  }
  else saveDatabase(db!);

  res.json({
    success: true,
    secret,
    otpAuthUri: buildMfaOtpUri(current, secret)
  });
});

apiRouter.post('/auth/mfa/setup/verify', requireAuth, rateLimitAuthenticated(10, 15 * 60 * 1000), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const code = String(req.body?.code || '').trim();
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const user = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.findUserById(req.user!.id) : db!.users.find(item => item.id === req.user!.id) || null;
  if (!user?.mfaPendingSecret||user.mfaEnabled) {
    res.status(409).json({ success: false, error: 'MFA setup has not been started.' });
    return;
  }

  const expectedPending=user.mfaPendingSecret,expectedPendingAt=user.mfaPendingSecretCreatedAt;
  const pendingCreatedAt = new Date(user.mfaPendingSecretCreatedAt || 0).getTime();
  if (!Number.isFinite(pendingCreatedAt) || pendingCreatedAt <= 0 || Date.now() - pendingCreatedAt > 10 * 60 * 1000) {
    user.mfaPendingSecret = undefined;
    user.mfaPendingSecretCreatedAt = undefined;
    if (getDataSourceMode() === 'postgres') await postgresAuthRepository.updateUserMfa(user.id, { mfaEnabled: false, mfaSecret: null, mfaPendingSecret: null, mfaPendingSecretCreatedAt: null, mfaRecoveryCodeHashes: [] },{requireActiveSessionHash:req.sessionToken?hashSessionToken(req.sessionToken):undefined,verifyCurrent:locked=>!locked.mfaEnabled&&locked.mfaPendingSecret===expectedPending&&locked.mfaPendingSecretCreatedAt===expectedPendingAt});
    else saveDatabase(db!);
    res.status(410).json({ success: false, error: 'MFA setup expired. Start the setup again.' });
    return;
  }

  if (!verifyTotpCode(user.mfaPendingSecret, code)) {
    res.status(401).json({ success: false, error: 'Invalid verification code.' });
    return;
  }

  user.mfaSecret = user.mfaPendingSecret;
  user.mfaPendingSecret = undefined;
  user.mfaPendingSecretCreatedAt = undefined;
  user.mfaEnabled = true;
  const recoveryCodes = generateMfaRecoveryCodes(8);
  user.mfaRecoveryCodeHashes = recoveryCodes.map(hashMfaRecoveryCode);
  if (getDataSourceMode() === 'postgres') {
    const enabled=await postgresAuthRepository.updateUserMfa(
      user.id,
      { mfaEnabled: true, mfaSecret: user.mfaSecret || null, mfaPendingSecret: null, mfaPendingSecretCreatedAt: null, mfaRecoveryCodeHashes: user.mfaRecoveryCodeHashes },
      {
        revokeAllSessions: true,
        exceptTokenHash: req.sessionToken ? hashSessionToken(req.sessionToken) : undefined,
        requireActiveSessionHash:req.sessionToken?hashSessionToken(req.sessionToken):undefined,
        verifyCurrent:locked=>!locked.mfaEnabled&&locked.mfaPendingSecret===expectedPending&&locked.mfaPendingSecretCreatedAt===expectedPendingAt&&Date.now()-pendingCreatedAt<=10*60*1000&&Boolean(locked.mfaPendingSecret&&verifyTotpCode(locked.mfaPendingSecret,code)),
        audit: makeAuditEntry(req, 'MFA_ENABLED', 'TOTP multi-factor authentication enabled for the account.', 'info')
      }
    );
    if(!enabled){res.status(409).json({success:false,error:'MFA setup changed. Start again.'});return;}
  } else saveDatabase(db!);
  if (getDataSourceMode() === 'json') await revokeAllUserSessions(user.id, req.sessionToken ? hashSessionToken(req.sessionToken) : undefined);

  if (getDataSourceMode() === 'json') recordAuditLog({
    action: 'MFA_ENABLED',
    actor: user.username,
    actorRole: user.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: 'TOTP multi-factor authentication enabled for the account.',
    severity: 'info'
  });

  res.json({ success: true, mfaEnabled: true, mfaRecoveryCodes: recoveryCodes, message: 'MFA enabled successfully. Store the recovery codes securely; each code can be used once.' });
});

apiRouter.post('/auth/mfa/disable', requireAuth, rateLimitAuthenticated(5, 15 * 60 * 1000), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const currentPassword = String(req.body?.currentPassword || '');
  const code = String(req.body?.code || '').trim();
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const user = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.findUserById(req.user!.id) : db!.users.find(item => item.id === req.user!.id) || null;
  if (!user?.mfaEnabled || !user.mfaSecret) {
    res.status(409).json({ success: false, error: 'MFA is not enabled.' });
    return;
  }
  const validPassword=verifyPasswordForUser(currentPassword,user);
  const validSecondFactor = validPassword && (verifyTotpCode(user.mfaSecret, code) || verifyMfaRecoveryCode(user, code));
  if (!validSecondFactor) {
    res.status(401).json({ success: false, error: 'Current password and a valid TOTP or recovery code are required.' });
    return;
  }

  user.mfaEnabled = false;
  user.mfaSecret = undefined;
  user.mfaPendingSecret = undefined;
  user.mfaRecoveryCodeHashes = [];
  if (getDataSourceMode() === 'postgres') {
    const disabled=await postgresAuthRepository.updateUserMfa(
      user.id,
      { mfaEnabled: false, mfaSecret: null, mfaPendingSecret: null, mfaPendingSecretCreatedAt: null, mfaRecoveryCodeHashes: [] },
      {
        revokeAllSessions: true,
        requireActiveSessionHash:req.sessionToken?hashSessionToken(req.sessionToken):undefined,
        verifyCurrent:locked=>Boolean(locked.mfaEnabled&&locked.mfaSecret&&verifyPasswordForUser(currentPassword,locked)&&(verifyTotpCode(locked.mfaSecret,code)||verifyMfaRecoveryCode(locked,code))),
        audit: makeAuditEntry(req, 'MFA_DISABLED', 'TOTP multi-factor authentication disabled for the account.', 'warning')
      }
    );
    if(!disabled){res.status(401).json({success:false,error:'Current password and a valid TOTP or recovery code are required.'});return;}
  } else saveDatabase(db!);
  if (getDataSourceMode() === 'json') await revokeAllUserSessions(user.id);

  if (getDataSourceMode() === 'json') recordAuditLog({
    action: 'MFA_DISABLED',
    actor: user.username,
    actorRole: user.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: 'TOTP multi-factor authentication disabled for the account.',
    severity: 'warning'
  });

  const secureCookie = isProductionRuntime() ? ' Secure;' : '';
  res.append('Set-Cookie', `kapi_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0;${secureCookie}`);
  clearCsrfCookie(res);
  res.json({ success: true, mfaEnabled: false });
});

apiRouter.post('/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (req.sessionToken) {
    await revokeSession(req.sessionToken);
  }
  if (req.user) {
    await writeAuditLog({
      action: 'LOGOUT',
      actor: req.user.username,
      actorRole: req.user.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `User ${req.user.username} logged out.`,
      severity: 'info'
    });
  }
  const secureCookie = isProductionRuntime() ? ' Secure;' : '';
  res.append('Set-Cookie', `kapi_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0;${secureCookie}`);
  clearCsrfCookie(res);
  res.json({ success: true, message: 'Logged out successfully.' });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response): void => {
  const user = req.user!;
  res.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
        accessLevel: user.accessLevel, businessRole: user.businessRole,
        financeApprovalOwner:isFinanceApprovalOwner(user), financeRecorder:mayRecordFinance(user),
      stakeholderType: user.stakeholderType,
      permissions: user.permissions,
      division: user.division,
      mfaEnabled: user.mfaEnabled,
      lastLogin: user.lastLogin
    }
  });
});

// Account-scoped active sessions. An opaque alias is never a session credential.
// Private self-profile; it never updates role, status, username or access grants.
apiRouter.get('/auth/profile',requireAuth,rateLimitAuthenticated(40,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
 res.set('Cache-Control','no-store');
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Profile source unavailable.'});return;}
 try{res.json({success:true,profile:await getOwnProfile(req.user!.id,hashSessionToken(req.sessionToken!))});}
 catch(error){if(error instanceof ProfileError){res.status(error.status).json({success:false,error:error.message});return;}throw error;}
});
apiRouter.put('/auth/profile',requireAuth,rateLimitAuthenticated(12,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
 res.set('Cache-Control','no-store');
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Profile source unavailable.'});return;}
 try{res.json({success:true,profile:await saveOwnProfile(req.user!.id,hashSessionToken(req.sessionToken!),req.body,makeAuditEntry(req,'OWN_PROFILE_UPDATED','Updated own private profile settings.'))});}
 catch(error){if(error instanceof ProfileError){res.status(error.status).json({success:false,error:error.message});return;}throw error;}
});
apiRouter.get('/auth/profile/avatar/:id',requireAuth,rateLimitAuthenticated(120,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
 res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
 if(getDataSourceMode()!=='postgres'){res.status(503).end();return;}
 // Same existing identity directory scope as task-assignees. Other users must opt in.
 const viewer=req.user!,canCoordinate=isPeopleOfficer(viewer)||canManageProjectPortfolio(viewer);
 try{const bytes=await readProfileAvatar(viewer.id,hashSessionToken(req.sessionToken!),req.params.id,canCoordinate);
 if(!bytes){res.status(404).end();return;}res.type('image/png').send(bytes);}
 catch(error){if(error instanceof ProfileError){res.status(error.status).end();return;}throw error;}
});
apiRouter.get('/auth/sessions',requireAuth,rateLimitAuthenticated(30,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
  res.set('Cache-Control','no-store');
  if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Session inventory is unavailable in this data source.'});return;}
  const result=await listOwnSessions(req.user!.id,hashSessionToken(req.sessionToken!));
  if(result.status!=='ok'){res.status(401).json({success:false,error:'Session is no longer active.'});return;}
  res.json({success:true,sessions:result.sessions});
});
apiRouter.post('/auth/sessions/revoke',requireAuth,rateLimitAuthenticated(12,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
  res.set('Cache-Control','no-store');
  if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Session inventory is unavailable in this data source.'});return;}
  const id=req.body?.id;
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)){res.status(400).json({success:false,error:'Invalid session reference.'});return;}
  const result=await revokeOtherOwnSession(req.user!.id,hashSessionToken(req.sessionToken!),id,makeAuditEntry(req,'OTHER_SESSION_REVOKED','Ended another active session of the authenticated account.','warning'));
  if(result.status==='unauthorized'){res.status(401).json({success:false,error:'Session is no longer active.'});return;}
  if(result.status==='not_found'){res.status(404).json({success:false,error:'Session no longer active. Your other sessions have not changed.'});return;}
  if(result.status!=='ok'){res.status(409).json({success:false,error:'Use Sign out to end your current session.'});return;}
  if(result.revokedHash)endRevokedLiveSession(result.revokedHash);
  res.json({success:true,sessions:result.sessions});
});

apiRouter.post('/auth/change-password', requireAuth, rateLimitAuthenticated(10, 15 * 60 * 1000), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body;
  const user = req.user!;

  if (typeof currentPassword!=='string'||!currentPassword||!newPassword) {
    res.status(400).json({ success: false, error: 'Current password and new password are required.' });
    return;
  }

  if (typeof newPassword !== 'string' || newPassword.length < 12 || newPassword.length > 128) {
    res.status(400).json({ success: false, error: 'New password must be 12 to 128 characters.' });
    return;
  }

  if (newPassword === currentPassword) {
    res.status(400).json({ success: false, error: 'New password must be different from the current password.' });
    return;
  }

  if (!verifyPasswordForUser(currentPassword, user)) {
    res.status(400).json({ success: false, error: 'Current password is incorrect.' });
    return;
  }

  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const dbUser = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.findUserById(user.id) : db!.users.find(u => u.id === user.id) || null;
  if(!dbUser){res.status(401).json({success:false,error:'Account unavailable.'});return;}
  if (dbUser) {
    const prepared = preparePassword(newPassword);
    dbUser.salt = prepared.salt;
    dbUser.passwordHash = prepared.passwordHash;
    dbUser.passwordAlgorithm = prepared.passwordAlgorithm;
    if (getDataSourceMode() === 'postgres') {
      const updated=await postgresAuthRepository.updateUserPassword(
        user.id,
        prepared.passwordHash,
        prepared.salt,
        prepared.passwordAlgorithm,
        {
          exceptTokenHash: req.sessionToken ? hashSessionToken(req.sessionToken) : undefined,
          requireActiveSessionHash:req.sessionToken?hashSessionToken(req.sessionToken):undefined,
          expected:user,
          audit: makeAuditEntry(req, 'PASSWORD_CHANGED', `User ${user.username} changed their password.`, 'info')
        }
      );
      if(!updated){res.status(409).json({success:false,error:'Credentials or session changed. Sign in again.'});return;}
    } else saveDatabase(db!);
    if (getDataSourceMode() === 'json' && req.sessionToken) {
      await revokeAllUserSessions(user.id, hashSessionToken(req.sessionToken));
    }

    if (getDataSourceMode() === 'json') recordAuditLog({
      action: 'PASSWORD_CHANGED',
      actor: user.username,
      actorRole: user.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `User ${user.username} changed their password.`,
      severity: 'info'
    });
  }

  res.json({ success: true, message: 'Password updated successfully.' });
});

// Admin Account Management (Requires Master or canManageAdminAccounts permission)
apiRouter.post('/auth/verify-password', requireAuth, rateLimitAuthenticated(10, 15 * 60 * 1000), (req: AuthenticatedRequest, res: Response): void => {
  const { password } = req.body;
  const user = req.user!;
  if (!password || typeof password !== 'string') {
    res.status(400).json({ success: false, error: 'Password is required.' });
    return;
  }

  if (!verifyPasswordForUser(password, user)) {
    res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    return;
  }

  res.json({ success: true });
});

apiRouter.get('/auth/users', requireAuth, requireMaster, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const users = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.listUsers() : getDatabase().users;
  const sanitizedUsers = users.map(u => ({
    id: u.id, name: u.name, username: u.username, email: u.email, role: u.role,
    accessLevel:u.accessLevel, businessRole:u.businessRole, financeApprovalOwner:isFinanceApprovalOwner(u),financeRecorder:mayRecordFinance(u), stakeholderType: u.stakeholderType, permissions: u.permissions, division: u.division,
    mfaEnabled: u.mfaEnabled, status: u.status, lastLogin: u.lastLogin, createdAt: u.createdAt
  }));
  res.json({ success: true, users: sanitizedUsers });
});

const isPeopleOfficer=(user?:StoredUser)=>user?.accessLevel==='Executive'&&user.businessRole==='Chief People Officer';
const isFinanceMaker=(user?:StoredUser)=>user?.accessLevel==='Executive'&&user.businessRole==='Head of Finance';
function requirePeopleMaster(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(!isMasterAdministrator(req.user!)&&!isPeopleOfficer(req.user)){res.status(403).json({success:false,error:'Restricted HR access.'});return;}
 if(isPeopleOfficer(req.user)){
   if(req.params.kind&&developmentKinds.includes(req.params.kind as DevelopmentKind)){res.status(403).json({success:false,error:'Development and performance records require reviewed administrative access.'});return;}
   if(req.method==='PUT'&&['approved','rejected','ended','completed','active'].includes(String(req.body?.status||''))){res.status(403).json({success:false,error:'Final personnel decisions require administrative review.'});return;}
 }
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'People Operations requires PostgreSQL.'});return;}next();
}
apiRouter.get('/people/availability',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(!isMasterAdministrator(req.user!)&&!isPeopleOfficer(req.user)&&!isFinanceMaker(req.user)&&!['finance','financial officer','pm','project manager','tier 2: project manager (pm)'].includes(String(req.user!.role).trim().toLowerCase())){res.status(403).json({success:false,error:'Availability access denied.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Availability source unavailable.'});return;}
 try{const absences=await postgresPeopleOperations.availability(String(req.query.start||''),String(req.query.end||''));res.json({success:true,absences});}catch(e){if(e instanceof PeopleConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
});
apiRouter.get('/resources/capacity',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)&&!isPeopleOfficer(req.user)&&!isFinanceMaker(req.user)&&!['finance','financial officer'].includes(String(req.user!.role).trim().toLowerCase())){res.status(403).json({success:false,error:'Capacity access denied.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Capacity source unavailable.'});return;}
 try{res.json({success:true,...await postgresResourceCapacity.overview(String(req.query.start||''),String(req.query.end||''))});}catch(e){if(e instanceof CapacityConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
});
apiRouter.post('/resources/schedules/:member',requireAuth,requirePeopleMaster,async(req:AuthenticatedRequest,res)=>{
 try{res.status(201).json({success:true,schedule:await postgresResourceCapacity.schedule(req.params.member,req.body||{},makeAuditEntry(req,'RESOURCE_SCHEDULE_CREATED','Work schedule recorded.'))});}catch(e){if(e instanceof CapacityConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
});
function canDirectAllocations(user?:StoredUser){
 return user?.accessLevel==='Admin'&&user.businessRole==='Executive Project'||user?.accessLevel==='Super Admin'&&user.businessRole==='CEO';
}
apiRouter.get('/resources/directives',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(!isPeopleOfficer(req.user)&&!canDirectAllocations(req.user)){res.status(403).json({success:false,error:'Allocation direction access denied.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Allocation directives require PostgreSQL.'});return;}
 const {rows}=await getPostgresPool().query(`SELECT d.id,d.project_id,p.name AS project_name,d.requester_id,d.assignee_id,d.expected_project_version,d.allocations,d.status,d.created_at,d.executed_at FROM resource_allocation_directives d JOIN projects p ON p.id=d.project_id WHERE $2 OR d.assignee_id=$1 ORDER BY d.created_at DESC`,[req.user!.id,Boolean(canDirectAllocations(req.user))]);
 res.json({success:true,directives:rows});
});
apiRouter.post('/resources/directives',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(!canDirectAllocations(req.user)){res.status(403).json({success:false,error:'Project executive direction required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Allocation directives require PostgreSQL.'});return;}
 const body=req.body||{},projectId=cleanText(body.projectId,120),assignee=cleanText(body.assigneeId,120),allocations=normalizeProjectResourceAllocations(body.allocations);
 if(!projectId||!assignee||!allocations||!body.expectedUpdatedAt){res.status(400).json({success:false,error:'Project, People Officer, allocation plan and current project version are required.'});return;}
 try{
  const row=await withPostgresTransaction(async db=>{
   const requester=(await db.query("SELECT id FROM users WHERE id=$1 AND status='active' AND ((access_level='Admin' AND business_role='Executive Project') OR (access_level='Super Admin' AND business_role='CEO')) FOR SHARE",[req.user!.id])).rows[0];
   const person=(await db.query("SELECT id FROM users WHERE id=$1 AND access_level='Executive' AND business_role='Chief People Officer' AND status='active' FOR SHARE",[assignee])).rows[0];
   const project=(await db.query("SELECT id,updated_at,status FROM projects WHERE id=$1 FOR SHARE",[projectId])).rows[0];
   if(!requester||!person||!project||['completed','review'].includes(project.status)||new Date(project.updated_at).toISOString()!==body.expectedUpdatedAt)throw Error('PROJECT_DIRECTIVE_INVALID');
   const id='directive_'+crypto.randomUUID();
   const {rows}=await db.query("INSERT INTO resource_allocation_directives(id,project_id,requester_id,assignee_id,expected_project_version,allocations) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[id,projectId,req.user!.id,assignee,project.updated_at,JSON.stringify(allocations)]);
   await postgresAuditLogRepository.appendWithinTransaction(db,makeAuditEntry(req,'RESOURCE_DIRECTIVE_CREATED','Project allocation directive created.'));return rows[0];
  });
  res.status(201).json({success:true,directive:row});
 }catch(error){if(error instanceof Error&&error.message==='PROJECT_DIRECTIVE_INVALID'){res.status(409).json({success:false,error:'Project or designated People Officer is no longer eligible; review the current plan.'});return;}throw error;}
});
apiRouter.post('/resources/directives/:id/execute',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(!isPeopleOfficer(req.user)){res.status(403).json({success:false,error:'People Officer required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Allocation directives require PostgreSQL.'});return;}
 const directive=(await getPostgresPool().query("SELECT project_id,status FROM resource_allocation_directives WHERE id=$1 AND assignee_id=$2",[req.params.id,req.user!.id])).rows[0];
 if(!directive){res.status(404).json({success:false,error:'Allocation directive not found.'});return;}
 if(directive.status==='executed'){res.json({success:true,replayed:true,status:'executed'});return;}
 try{const result=await postgresProjectRepository.update(directive.project_id,{},makeAuditEntry(req,'RESOURCE_DIRECTIVE_EXECUTED','Authorized allocation directive executed.'),undefined,req.params.id);if(!result){res.status(404).json({success:false,error:'Project not found.'});return;}res.json({success:true,status:'executed'});}
 catch(error){if(error instanceof ProjectConcurrencyError||error instanceof Error&&/^PROJECT_/.test(error.message)){res.status(409).json({success:false,error:'Allocation directive conflicts with the current project plan; ask the project executive to review it.'});return;}throw error;}
});
apiRouter.get('/people/directory',requireAuth,requirePeopleMaster,async(_req,res)=>res.json({success:true,members:await postgresPeopleOperations.directory()}));
apiRouter.get('/people/reports',requireAuth,requirePeopleMaster,async(_req,res)=>res.json({success:true,records:await postgresPeopleOperations.reports()}));
apiRouter.get('/people/records/:kind',requireAuth,requirePeopleMaster,async(req,res)=>{
 if(developmentKinds.includes(req.params.kind as DevelopmentKind)){res.json({success:true,records:await withHistoryUsernames(await postgresPeopleDevelopment.list(req.params.kind as DevelopmentKind))});return;}
 if(!peopleKinds.includes(req.params.kind as PeopleKind)){res.status(400).json({success:false,error:'Invalid People Operations register.'});return;}
 res.json({success:true,records:await withHistoryUsernames(await postgresPeopleOperations.list(req.params.kind as PeopleKind))});
});
apiRouter.post('/people/records/:kind',requireAuth,requirePeopleMaster,async(req:AuthenticatedRequest,res)=>{
 if(developmentKinds.includes(req.params.kind as DevelopmentKind)){try{res.status(201).json({success:true,record:await postgresPeopleDevelopment.create(req.params.kind as DevelopmentKind,req.body||{},makeAuditEntry(req,'PEOPLE_DEVELOPMENT_CREATED','Restricted development record created.'))});}catch(e){if(e instanceof PeopleConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}return;}
 if(!peopleKinds.includes(req.params.kind as PeopleKind)){res.status(400).json({success:false,error:'Invalid People Operations register.'});return;}
 try{const record=await postgresPeopleOperations.create(req.params.kind as PeopleKind,req.body||{},makeAuditEntry(req,'PEOPLE_RECORD_CREATED','Restricted people record created.'));res.status(201).json({success:true,record});}catch(e){if(e instanceof PeopleConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
});
apiRouter.put('/people/records/:kind/:id',requireAuth,requirePeopleMaster,async(req:AuthenticatedRequest,res)=>{
 if(developmentKinds.includes(req.params.kind as DevelopmentKind)){try{const record=await postgresPeopleDevelopment.update(req.params.kind as DevelopmentKind,req.params.id,req.body||{},makeAuditEntry(req,'PEOPLE_DEVELOPMENT_UPDATED','Restricted development record updated.'));if(!record){res.status(404).json({success:false,error:'Development record not found.'});return;}res.json({success:true,record});}catch(e){if(e instanceof PeopleConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}return;}
 if(!peopleKinds.includes(req.params.kind as PeopleKind)){res.status(400).json({success:false,error:'Invalid People Operations register.'});return;}
 try{const record=await postgresPeopleOperations.update(req.params.kind as PeopleKind,req.params.id,req.body||{},makeAuditEntry(req,'PEOPLE_RECORD_UPDATED','Restricted people record updated.'));if(!record){res.status(404).json({success:false,error:'People record not found.'});return;}res.json({success:true,record});}catch(e){if(e instanceof PeopleConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
});
apiRouter.get('/auth/task-assignees', requireAuth, (req:AuthenticatedRequest,res:Response,next:express.NextFunction)=>{if(isPeopleOfficer(req.user)){next();return;}return requireAnyPermission('canManageProjects', 'canManageKanbanTasks')(req,res,next);}, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const users = getDataSourceMode() === 'postgres' ? await postgresAuthRepository.listUsers() : getDatabase().users;
  const visibleUsers=(canManageProjectPortfolio(req.user)||isPeopleOfficer(req.user)?users:[req.user!]).filter(user=>user.status==='active');
  const avatars=getDataSourceMode()==='postgres'?await listAssigneeAvatarUrls(visibleUsers.map(user=>user.id),req.user!.id):new Map<string,string>();
  const assignees=visibleUsers.map(user=>({
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
        accessLevel: user.accessLevel, businessRole: user.businessRole,
        financeApprovalOwner:isFinanceApprovalOwner(user), financeRecorder:mayRecordFinance(user),
      division: user.division,
      imageUrl:avatars.get(user.id)
    }));
  res.json({ success: true, assignees });
});

apiRouter.post('/auth/users', requireAuth, requireMaster, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { name, username, email, password, accessLevel, businessRole } = req.body;
  const requestedRole = String(businessRole || '').trim();
  const policy = accessProfile(accessLevel,requestedRole);

  if (!policy || policy.accessLevel === 'Super Admin') {
    res.status(400).json({ success: false, error: 'Select a valid non-Super Admin access profile. Super Admin requires separate reviewed provisioning.' });
    return;
  }
  if (!name || !username || !email || !password) {
    res.status(400).json({ success: false, error: 'Name, username, email, and password are required.' });
    return;
  }

  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    res.status(400).json({ success: false, error: 'Account password must be 12 to 128 characters.' });
    return;
  }

  const cleanName = cleanText(name, 160);
  const cleanUsername = String(username).trim().toLowerCase();
  const cleanEmail = String(email).trim().toLowerCase();
  const reservedUsernames = new Set(['admin', 'root', 'administrator', 'superuser', 'system']);

  if (!cleanName) {
    res.status(400).json({ success: false, error: 'Name is required.' });
    return;
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(cleanUsername) || reservedUsernames.has(cleanUsername)) {
    res.status(400).json({ success: false, error: 'Username must be 3 to 64 characters and use only lowercase letters, numbers, dots, underscores, or hyphens.' });
    return;
  }
  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ success: false, error: 'Invalid account email address.' });
    return;
  }

  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const existing = getDataSourceMode() === 'postgres'
    ? await postgresAuthRepository.findUserByIdentifier(cleanUsername)
    : db!.users.find(u => u.username.toLowerCase() === cleanUsername || u.email.toLowerCase() === cleanEmail) || null;
  if (existing || (getDataSourceMode() === 'postgres' && await postgresAuthRepository.findUserByIdentifier(cleanEmail))) {
    res.status(400).json({ success: false, error: 'Username or email already exists.' });
    return;
  }

  const prepared = preparePassword(password);
  const newUser: StoredUser = {
    id: `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name: cleanName,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash: prepared.passwordHash,
    salt: prepared.salt,
    passwordAlgorithm: prepared.passwordAlgorithm,
    role: requestedRole,
    accessLevel: policy.accessLevel, businessRole: requestedRole as BusinessRole,
    stakeholderType: policy.stakeholderType,
    permissions: policy.permissions,
    mfaEnabled: false,
    division: policy.division,
    status: 'active',
    lastLogin: '',
    createdAt: new Date().toISOString()
  };

  if (getDataSourceMode() === 'postgres') {
    await postgresAuthRepository.createUser(newUser, makeAuditEntry(req, 'ACCOUNT_CREATED', `Created admin user "${newUser.username}" (${newUser.role}).`, 'info'));
  } else {
    db!.users.push(newUser);
    saveDatabase(db!);
    recordAuditLog({
      action: 'ACCOUNT_CREATED',
      actor: req.user!.username,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `Created admin user "${newUser.username}" (${newUser.role}).`,
      severity: 'info'
    });
  }

  res.json({ success: true, user: { id: newUser.id, username: newUser.username } });
});

apiRouter.put('/auth/users/:id', requireAuth, requireMaster, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const target = getDataSourceMode() === 'postgres'
    ? await postgresAuthRepository.findUserById(id)
    : db!.users.find(u => u.id === id) || null;

  if (!target) {
    res.status(404).json({ success: false, error: 'User not found.' });
    return;
  }

  if (target.stakeholderType === 'Master' || target.username === 'admin') {
    res.status(403).json({ success: false, error: 'The Root Master Admin account cannot be modified here.' });
    return;
  }

  const body = req.body || {};
  const expected={name:target.name,role:target.role,status:target.status,accessLevel:target.accessLevel??null,businessRole:target.businessRole??null};
  if(body.expected!==undefined&&(!body.expected||typeof body.expected!=='object'||Object.keys(expected).some(key=>body.expected[key]!==expected[key as keyof typeof expected]))){res.status(409).json({success:false,error:'Account changed since it was opened. Reopen the current record before saving.'});return;}
  const nextRole = String(body.businessRole ?? target.businessRole ?? '').trim();
  const policy = accessProfile(body.accessLevel ?? target.accessLevel,nextRole);
  if (!policy || policy.accessLevel === 'Super Admin') {
    res.status(400).json({ success: false, error: 'Select a valid non-Super Admin access profile. Super Admin requires separate reviewed provisioning.' });
    return;
  }

  const nextName = body.name !== undefined ? String(body.name).trim() : target.name;
  if (!nextName || nextName.length > 160) {
    res.status(400).json({ success: false, error: 'Name is required and must be at most 160 characters.' });
    return;
  }

  if (body.division !== undefined && String(body.division) !== policy.division) {
    res.status(400).json({ success: false, error: 'Division is derived from the selected role and cannot be overridden.' });
    return;
  }

  const nextStatus = body.status !== undefined ? String(body.status) : target.status;
  if (!['active', 'suspended'].includes(nextStatus)) {
    res.status(400).json({ success: false, error: 'Invalid account status.' });
    return;
  }

  // A secondary grant never changes the finance maker's primary role or base permissions.
  const previousSalesGrant=isFinanceSalesEligible(target)&&target.permissions?.canAccessAssignedSales===true;
  const requestedSalesGrant=body.canAccessAssignedSales;
  const nextSalesEligible=isFinanceSalesEligible({accessLevel:policy.accessLevel,businessRole:nextRole as BusinessRole});
  const nextSalesGrant=nextSalesEligible&&(requestedSalesGrant===undefined?previousSalesGrant:requestedSalesGrant===true);
  if(requestedSalesGrant!==undefined&&(typeof requestedSalesGrant!=='boolean'||!nextSalesEligible||!isFinanceSalesEligible(target))){
    res.status(400).json({success:false,error:'Assigned Sales grant is only available to an existing Head of Finance account.'});return;
  }
  if((requestedSalesGrant!==undefined||previousSalesGrant!==nextSalesGrant)&&!isFinanceApprovalOwner(req.user)){
    res.status(403).json({success:false,error:'Only the configured CEO owner may grant or revoke assigned Sales access.'});return;
  }
  if(requestedSalesGrant!==undefined&&body.expected?.canAccessAssignedSales!==previousSalesGrant){
    res.status(409).json({success:false,error:'Sales access changed. Reopen the current account before saving.'});return;
  }
  const nextPermissions={...policy.permissions,...(nextSalesGrant?{canAccessAssignedSales:true}:{})};
  const auditDetails=`Updated admin user "${target.username}" policy to "${nextRole}" and status "${nextStatus}".${previousSalesGrant!==nextSalesGrant?` Assigned Sales access ${nextSalesGrant?'granted':'revoked'}.`:''}`;
  const updated = getDataSourceMode() === 'postgres'
    ? await postgresAuthRepository.updateUserPolicy(
        target.id,
        nextName,
        nextRole,
        policy.stakeholderType,
        nextPermissions,
        policy.division,
        nextStatus as StoredUser['status'],
        makeAuditEntry(req, 'ACCOUNT_UPDATED', auditDetails, 'warning'),
        {accessLevel:policy.accessLevel,businessRole:nextRole as BusinessRole},
        {name:target.name,role:target.role,status:target.status,accessLevel:target.accessLevel,businessRole:target.businessRole,permissions:target.permissions}
      )
    : (() => {
        target.name = nextName;
        target.role = nextRole;
        target.accessLevel=policy.accessLevel; target.businessRole=nextRole as BusinessRole;
        target.stakeholderType = policy.stakeholderType;
        target.division = policy.division;
        target.permissions = nextPermissions;
        target.status = nextStatus as StoredUser['status'];
        db!.sessions = db!.sessions.filter(session => session.userId !== target.id);
        saveDatabase(db!);
        return target;
      })();

  if (!updated) {
    res.status(409).json({ success: false, error: 'Account changed or is unavailable. Reopen the current record before saving.' });
    return;
  }

  if (getDataSourceMode() === 'json')   recordAuditLog({
    action: 'ACCOUNT_UPDATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: auditDetails,
    severity: 'warning'
  });

  res.json({
    success: true,
    user: {
      id: updated.id,
      name: updated.name,
      username: updated.username,
      email: updated.email,
      role: updated.role,
      accessLevel:updated.accessLevel,businessRole:updated.businessRole,
      stakeholderType: updated.stakeholderType,
      permissions: updated.permissions,
      division: updated.division,
      status: updated.status
    }
  });
});

apiRouter.delete('/auth/users/:id', requireAuth, requireMaster, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const target = getDataSourceMode() === 'postgres'
    ? await postgresAuthRepository.findUserById(id)
    : db!.users.find(u => u.id === id) || null;

  if (!target) {
    res.status(404).json({ success: false, error: 'User not found.' });
    return;
  }

  if (target.stakeholderType === 'Master' || target.username === 'admin') {
    res.status(403).json({ success: false, error: 'Cannot delete the Root Master Admin account.' });
    return;
  }

  if (getDataSourceMode() === 'postgres') {
    const deleted = await postgresAuthRepository.deleteUser(id, makeAuditEntry(req, 'ACCOUNT_DELETED', `Deleted user "${target.username}".`, 'warning'));
    if (!deleted) {
      res.status(409).json({ success: false, error: 'User could not be deleted.' });
      return;
    }
  } else {
    db!.users = db!.users.filter(u => u.id !== id);
    db!.sessions = db!.sessions.filter(s => s.userId !== id);
    saveDatabase(db!);
  }

  if (getDataSourceMode() === 'json')   recordAuditLog({
    action: 'ACCOUNT_DELETED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Deleted user "${target.username}".`,
    severity: 'warning'
  });

  res.json({ success: true, message: 'User deleted.' });
});


// ----------------------------------------------------
// 2. LEADS & CONTACT SUBMISSIONS
// ----------------------------------------------------

function detectResumeMimeType(buffer: Buffer, extension: string): string | null {
  const prefix = (bytes: number[]): boolean =>
    buffer.length >= bytes.length && buffer.subarray(0, bytes.length).equals(Buffer.from(bytes));
  if (extension === 'pdf' && buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (extension === 'doc' && prefix([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])) return 'application/msword';
  if (extension === 'docx' && prefix([0x50, 0x4B, 0x03, 0x04])) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return null;
}

apiRouter.post('/leads/resume-upload', rateLimitPublic(5, 15 * 60 * 1000), express.raw({ type: () => true, limit: '5mb' }), async (req: Request, res: Response): Promise<void> => {
  const origin = req.get('origin');
  if (origin && !isAllowedPublicOrigin(origin)) {
    res.status(403).json({ success: false, error: 'Upload origin is not allowed.' });
    return;
  }

  const publicSubmissionId=cleanText(req.get('X-Public-Submission-ID'),128);
  if(!/^web_[A-Za-z0-9_-]{20,128}$/.test(publicSubmissionId)){res.status(400).json({success:false,error:'A valid submission identifier is required for the attachment.'});return;}
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ success: false, error: 'A non-empty resume file is required.' });
    return;
  }

  const contentType = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const rawEncodedFilename = String(req.get('X-Resume-Filename') || '');
  let rawFilename = 'resume';
  if (rawEncodedFilename) {
    try {
      rawFilename = decodeURIComponent(rawEncodedFilename);
    } catch {
      rawFilename = 'resume';
    }
  }
  const filename = path.basename(rawFilename).replace(/[\\/\0]/g, '').slice(0, 180) || 'resume';
  const extension = filename.toLowerCase().split('.').pop() || '';
  const mimeByExtension: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  };
  const extensionMimeType = mimeByExtension[extension] || '';
  const detectedMimeType = detectResumeMimeType(req.body, extension);
  const mimeType = detectedMimeType || extensionMimeType;

  if (
    !mimeType ||
    !['pdf', 'doc', 'docx'].includes(extension) ||
    !detectedMimeType ||
    detectedMimeType !== extensionMimeType ||
    (contentType && contentType !== 'application/octet-stream' && contentType !== extensionMimeType)
  ) {
    res.status(415).json({ success: false, error: 'Resume file type or content signature is invalid.' });
    return;
  }

  if (body.length > 5 * 1024 * 1024) {
    res.status(413).json({ success: false, error: 'Resume exceeds the 5 MB upload limit.' });
    return;
  }

  const configuredProvider = process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER?.trim().toLowerCase() || '';
  if (isProductionRuntime() && getDataSourceMode() === 'postgres' && configuredProvider !== 's3' && configuredProvider !== 's3-compatible') {
    res.status(503).json({ success: false, error: 'Durable document storage is required for resume uploads.' });
    return;
  }

  const contentSha256=crypto.createHash('sha256').update(body).digest('hex');
  const existingUpload=async()=>getDataSourceMode()==='postgres'?(await getPostgresPool().query("SELECT id,name,mime_type,size_bytes,content_sha256,status FROM documents WHERE metadata->>'publicSubmissionId'=$1 AND metadata->>'publicUploadType'=$2 AND status<>'archived' LIMIT 1",[publicSubmissionId,'resume'])).rows[0]:null;
  const replayUpload=(row:any)=>{
    if(row.status!=='ready'||String(row.content_sha256)!==contentSha256){res.status(409).json({success:false,error:'This attachment identifier is already used. Retry with the same file or start a new submission.'});return;}
    res.json({success:true,documentId:row.id,resumeUrl:'/api/documents/'+encodeURIComponent(row.id)+'/content',filename:row.name,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),replayed:true});
  };
  try{const existing=await existingUpload();if(existing){replayUpload(existing);return;}}catch(error){console.error('[Public Upload] Lookup failed:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Upload temporarily unavailable. Retry using the same submission identifier.'});return;}
  const now = new Date().toISOString();
  const documentId = `doc_public_resume_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  const storageKey = crypto.randomBytes(32).toString('hex');
  const storage = getDocumentStorage();

  let encryptedPayload: Buffer;
  let storageSha256: string;

  try {
    encryptedPayload = encryptPrivateDocument(body);
    storageSha256 = crypto.createHash('sha256').update(encryptedPayload).digest('hex');
    await storage.put(storageKey, encryptedPayload);
  } catch (error) {
    console.error('[Public Resume] Storage failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Resume storage failed.' });
    return;
  }

  const document = {
    id: documentId,
    name: filename,
    title: filename,
    type: 'Resume',
    mimeType,
    size: humanFileSize(body.length),
    sizeBytes: body.length,
    category: 'Recruitment',
    relatedEntity: 'Public Lead Upload',
    relatedId: '',
    owner: '',
    ownerUserId: undefined,
    accessUserIds: [],
    sourceType: 'private_file',
    status: 'ready',
    uploadedDate: now.split('T')[0],
    uploadedAt: now,
    storageKey,
    contentSha256,
    storageSha256,
    storageVersion: 1,
    storageProvider: storage.provider,
    integrityCheckedAt: now,
    createdAt: now,
    updatedAt: now,
    metadata: {
      publicUpload: true, publicSubmissionId, publicUploadType:'resume',
      originalFilename: filename
    }
  };

  try {
    if (getDataSourceMode() === 'postgres') {
      await postgresDocumentRepository.create(document, {
        action: 'PUBLIC_RESUME_UPLOADED',
        actor: 'public_recruitment',
        actorRole: 'public_lead',
        ip: req.ip,
        userAgent: req.headers['user-agent'] as string,
        details: 'Stored restricted recruitment attachment.',
        severity: 'info'
      });
    } else {
      const db = getDatabase();
      if (!db.documents) db.documents = [];
      db.documents.unshift(document);
      db.documents = db.documents.slice(0, 500);
      saveDatabase(db);
    }
  } catch (error) {
    try{const existing=await existingUpload();if(existing){replayUpload(existing);return;}}catch{}
    // Preserve the object on uncertain metadata commit; reconcile separately.
    console.error('[Public Resume] Metadata persistence failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Resume metadata could not be saved.' });
    return;
  }

  const downloadUrl = `/api/documents/${encodeURIComponent(documentId)}/content`;
  res.status(201).json({
    success: true,
    documentId,
    resumeUrl: downloadUrl,
    filename,
    mimeType,
    sizeBytes: body.length
  });
});

apiRouter.post('/leads/brief-upload', rateLimitPublic(5, 15 * 60 * 1000), express.raw({ type: () => true, limit: '10mb' }), async (req: Request, res: Response): Promise<void> => {
  const origin = req.get('origin');
  if (origin && !isAllowedPublicOrigin(origin)) {
    res.status(403).json({ success: false, error: 'Upload origin is not allowed.' });
    return;
  }

  const publicSubmissionId=cleanText(req.get('X-Public-Submission-ID'),128);
  if(!/^web_[A-Za-z0-9_-]{20,128}$/.test(publicSubmissionId)){res.status(400).json({success:false,error:'A valid submission identifier is required for the attachment.'});return;}
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ success: false, error: 'A non-empty project brief is required.' });
    return;
  }

  const contentType = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const rawEncodedFilename = String(req.get('X-Project-Brief-Filename') || '');
  let rawFilename = 'project-brief';
  if (rawEncodedFilename) {
    try { rawFilename = decodeURIComponent(rawEncodedFilename); } catch { rawFilename = 'project-brief'; }
  }
  const filename = path.basename(rawFilename).replace(/[\\/\0]/g, '').slice(0, 180) || 'project-brief';
  const extension = filename.toLowerCase().split('.').pop() || '';
  const mimeByExtension: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  };
  const extensionMimeType = mimeByExtension[extension] || '';
  const detectedMimeType = detectResumeMimeType(body, extension);
  const mimeType = detectedMimeType || extensionMimeType;

  if (!mimeType || !['pdf', 'doc', 'docx'].includes(extension) || !detectedMimeType || detectedMimeType !== extensionMimeType || (contentType && contentType !== 'application/octet-stream' && contentType !== extensionMimeType)) {
    res.status(415).json({ success: false, error: 'Project brief file type or content signature is invalid.' });
    return;
  }

  if (body.length > 10 * 1024 * 1024) {
    res.status(413).json({ success: false, error: 'Project brief exceeds the 10 MB upload limit.' });
    return;
  }

  const configuredProvider = process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER?.trim().toLowerCase() || '';
  if (isProductionRuntime() && getDataSourceMode() === 'postgres' && configuredProvider !== 's3' && configuredProvider !== 's3-compatible') {
    res.status(503).json({ success: false, error: 'Durable document storage is required for project brief uploads.' });
    return;
  }

  const contentSha256=crypto.createHash('sha256').update(body).digest('hex');
  const existingUpload=async()=>getDataSourceMode()==='postgres'?(await getPostgresPool().query("SELECT id,name,mime_type,size_bytes,content_sha256,status FROM documents WHERE metadata->>'publicSubmissionId'=$1 AND metadata->>'publicUploadType'=$2 AND status<>'archived' LIMIT 1",[publicSubmissionId,'project_brief'])).rows[0]:null;
  const replayUpload=(row:any)=>{
    if(row.status!=='ready'||String(row.content_sha256)!==contentSha256){res.status(409).json({success:false,error:'This attachment identifier is already used. Retry with the same file or start a new submission.'});return;}
    res.json({success:true,documentId:row.id,briefUrl:'/api/documents/'+encodeURIComponent(row.id)+'/content',filename:row.name,mimeType:row.mime_type,sizeBytes:Number(row.size_bytes),replayed:true});
  };
  try{const existing=await existingUpload();if(existing){replayUpload(existing);return;}}catch(error){console.error('[Public Upload] Lookup failed:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Upload temporarily unavailable. Retry using the same submission identifier.'});return;}
  const now = new Date().toISOString();
  const documentId = `doc_public_brief_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
  const storageKey = crypto.randomBytes(32).toString('hex');
  const storage = getDocumentStorage();

  let encryptedPayload: Buffer;
  let storageSha256: string;
  try {
    encryptedPayload = encryptPrivateDocument(body);
    storageSha256 = crypto.createHash('sha256').update(encryptedPayload).digest('hex');
    await storage.put(storageKey, encryptedPayload);
  } catch (error) {
    console.error('[Public Project Brief] Storage failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Project brief storage failed.' });
    return;
  }

  const document = {
    id: documentId,
    name: filename,
    title: filename,
    type: 'Project Brief',
    mimeType,
    size: humanFileSize(body.length),
    sizeBytes: body.length,
    category: 'Sales',
    relatedEntity: 'Public Lead Upload',
    relatedId: '',
    owner: '',
    ownerUserId: undefined,
    accessUserIds: [],
    sourceType: 'private_file',
    status: 'ready',
    uploadedDate: now.split('T')[0],
    uploadedAt: now,
    storageKey,
    contentSha256,
    storageSha256,
    storageVersion: 1,
    storageProvider: storage.provider,
    integrityCheckedAt: now,
    createdAt: now,
    updatedAt: now,
    metadata: { publicUpload: true, publicSubmissionId, publicUploadType: 'project_brief', originalFilename: filename }
  };

  try {
    if (getDataSourceMode() === 'postgres') {
      await postgresDocumentRepository.create(document, {
        action: 'PUBLIC_PROJECT_BRIEF_UPLOADED',
        actor: 'public_contact',
        actorRole: 'public_lead',
        ip: req.ip,
        userAgent: req.headers['user-agent'] as string,
        details: `Stored public project brief "${filename}" (${body.length} bytes).`,
        severity: 'info'
      });
    } else {
      const db = getDatabase();
      if (!db.documents) db.documents = [];
      db.documents.unshift(document);
      db.documents = db.documents.slice(0, 500);
      saveDatabase(db);
    }
  } catch (error) {
    try{const existing=await existingUpload();if(existing){replayUpload(existing);return;}}catch{}
    // Preserve the object on uncertain metadata commit; reconcile separately.
    res.status(500).json({ success: false, error: 'Project brief metadata could not be saved.' });
    return;
  }

  const downloadUrl = `/api/documents/${encodeURIComponent(documentId)}/content`;
  res.status(201).json({
    success: true,
    documentId,
    briefUrl: downloadUrl,
    filename,
    mimeType,
    sizeBytes: body.length
  });
});

const cleanupPublicResumeForLeadFailure = async (_url:unknown):Promise<void>=>{ /* Retain uploaded objects for authorized orphan review; never delete from a failed public submission. */ };


const cleanupPublicBriefForLeadFailure = async (_url:unknown):Promise<void>=>{ /* Retain uploaded objects for authorized orphan review; never delete from a failed public submission. */ };

apiRouter.post('/leads/submit', rateLimitPublic(10, 60 * 1000), async (req: Request, res: Response): Promise<void> => {
  const {
    fullName,
    email,
    company,
    phone,
    services,
    budget,
    message,
    source,
    type,
    portfolioUrl,
    rateCard,
    specialty,
    positionTitle,
    positionId,
    experienceYears,
    tools,
    resumeUrl,
    linkedinUrl,
    availability,
    location,
    attribution,
    industry,
    ndaRequested,
    briefUrl,
    submissionId,
    website
  } = req.body;

  if (website) {
    res.status(400).json({ success: false, error: 'Submission rejected.' });
    return;
  }

  const cleanSubmissionId = cleanText(submissionId, 128);
  if (cleanSubmissionId && !/^web_[A-Za-z0-9_-]{20,128}$/.test(cleanSubmissionId)) {
    res.status(400).json({ success: false, error: 'Invalid submission identifier.' });
    return;
  }

  const origin = req.get('origin');
  if (origin && !isAllowedPublicOrigin(origin)) {
    res.status(403).json({ success: false, error: 'Submission origin is not allowed.' });
    return;
  }

  if (!fullName || !email || !message) {
    res.status(400).json({ success: false, error: 'Name, email, and message are required fields.' });
    return;
  }
  if (String(fullName).length > 160 || String(message).length > MAX_PUBLIC_TEXT || String(company || '').length > 200) {
    res.status(400).json({ success: false, error: 'Submission contains fields that exceed the allowed length.' });
    return;
  }

  const cleanEmail = String(email).trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ success: false, error: 'Invalid email address.' });
    return;
  }


  const now = new Date().toISOString();
  const normalizedServices = normalizeStringArray(services, 20, 120);
  const leadType = cleanText(type || 'inquiry', 40).toLowerCase();
  if (!['inquiry', 'career', 'vendor', 'newsletter'].includes(leadType)) {
    res.status(400).json({ success: false, error: 'Invalid submission type.' });
    return;
  }
  const newLead: any = {
    id: cleanSubmissionId || `lead_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    fullName: cleanText(fullName, 160),
    email: cleanEmail,
    company: cleanText(company, 200),
    phone: cleanText(phone, 80),
    services: normalizedServices,
    budget: cleanText(budget, 160),
    message: cleanText(message, MAX_PUBLIC_TEXT),
    status: 'new',
    source: cleanText(source || 'Website Form', 120),
    type: leadType,
    portfolioUrl: cleanOptionalUrl(portfolioUrl),
    rateCard: cleanText(rateCard, 120),
    specialty: cleanText(specialty, 160),
    positionTitle: cleanText(positionTitle, 160),
    positionId:cleanText(positionId,160)||undefined,
    experienceYears: cleanText(experienceYears, 80),
    tools: cleanText(tools, 500),
    resumeUrl: cleanInternalDocumentUrl(resumeUrl),
    linkedinUrl: cleanOptionalUrl(linkedinUrl),
    availability: cleanText(availability, 160),
    location: cleanText(location, 160),
    industry: cleanText(industry, 160),
    ndaRequested: Boolean(ndaRequested),
    briefUrl: cleanInternalDocumentUrl(briefUrl),
    attribution: sanitizeLeadAttribution(attribution),
    createdAt: now,
    updatedAt: now
  };

  if((resumeUrl&&!newLead.resumeUrl)||(briefUrl&&!newLead.briefUrl)||((newLead.resumeUrl||newLead.briefUrl)&&!cleanSubmissionId)){res.status(400).json({success:false,error:'Attachment requires a valid bound submission identifier.'});return;}
  newLead.submissionFingerprint=submissionFingerprint(newLead);
  const replyExisting=(existing:any)=>{
    if(!sameSubmission(existing,newLead)){res.status(409).json({success:false,error:'Submission identifier already used for a different or unverified request.'});return;}
    res.json({success:true,message:newLead.type==='career'?'Job application submitted successfully.':'Inquiry submitted successfully.',id:newLead.id,replayed:true});
  };
  if(cleanSubmissionId){
    const existing=getDataSourceMode()==='postgres'?await postgresLeadRepository.findById(cleanSubmissionId):getDatabase().leads.find((l:any)=>l.id===cleanSubmissionId);
    if(existing){replyExisting(existing);return;}
  }
  let jsonDb: ReturnType<typeof getDatabase> | undefined;
  let notificationSettings: {
    isTelegramActive: boolean;
    telegramChatId: string;
    telegramBotToken?: string;
  };

  try {
    if (getDataSourceMode() === 'postgres') {
      await postgresLeadRepository.create(
        newLead,
        {
          action: 'LEAD_SUBMISSION',
          actor: newLead.type==='career'?'public_applicant':cleanEmail,
          actorRole: 'public_lead',
          ip: req.ip,
          userAgent: req.headers['user-agent'] as string,
          details: newLead.type==='career'?'New restricted applicant submission received.':`New inbound lead received from ${newLead.fullName} (${cleanEmail}).`,
          severity: 'info'
        }
      );
      notificationSettings = {isTelegramActive:false,telegramChatId:''};
    } else {
      jsonDb = getDatabase();
      jsonDb.leads.unshift(newLead);
      saveDatabase(jsonDb);
      notificationSettings = jsonDb.notificationSettings;
    }
  } catch (error) {
    // A retried public submission can race with the first request after the
    // database has already committed the same client-generated identifier.
    if (cleanSubmissionId) {
      try {
        const existingLead = getDataSourceMode() === 'postgres'
          ? await postgresLeadRepository.findById(cleanSubmissionId)
          : getDatabase().leads.find((lead: any) => lead.id === cleanSubmissionId);

        if(existingLead){replyExisting(existingLead);return;}

      } catch (lookupError) {
        console.error('[Public Lead] Idempotency lookup failed after persistence error:', safeErrorDiagnostic(lookupError));
      }
    }

    if(error instanceof Error&&error.message==='PUBLIC_CAREER_POSITION_UNAVAILABLE'){res.status(409).json({success:false,error:'This career position is no longer accepting applications.'});return;}
    if(error instanceof Error&&error.message==='PUBLIC_ATTACHMENT_BINDING_INVALID'){res.status(409).json({success:false,error:'Attachment does not match this submission. Upload it with the same submission identifier.'});return;}
    await cleanupPublicResumeForLeadFailure(resumeUrl);
    await cleanupPublicBriefForLeadFailure(briefUrl);
    console.error('[Public Lead] Lead persistence failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Submission could not be saved. Please try again.' });
    return;
  }

  // External notification providers remain disabled; internal delivery uses the durable outbox.

  const careerSubmission = newLead.type === 'career';
  if(jsonDb)pushNotification(jsonDb, {
    title: careerSubmission ? 'New job application' : 'New inbound lead',
    message: careerSubmission
      ? 'Review the new application in Careers.'
      : `${newLead.fullName}${newLead.company ? ` from ${newLead.company}` : ''} submitted a new inquiry.`,
    type: 'lead',
    severity: 'info',
    linkUrl: careerSubmission?'/admin/cms/careers?tab=applicants':'/admin/inbox'
  });

  if (jsonDb) saveDatabase(jsonDb);

  if (getDataSourceMode() === 'json') recordAuditLog({
    action: 'LEAD_SUBMISSION',
    actor: newLead.type==='career'?'public_applicant':cleanEmail,
    actorRole: 'public_lead',
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: newLead.type==='career'?'New restricted applicant submission received.':`New inbound lead received from ${newLead.fullName} (${cleanEmail}).`,
    severity: 'info'
  });

  res.json({
    success: true,
    message: newLead.type === 'career' ? 'Job application submitted successfully.' : 'Inquiry submitted successfully.',
    id: newLead.id
  });
});

function followUpError(res:Response,error:unknown){
 const code=error instanceof Error?error.message:'';
 const conflict=['FOLLOW_UP_ALREADY_SCHEDULED','FOLLOW_UP_ID_CONFLICT','FOLLOW_UP_VERSION_CONFLICT','FOLLOW_UP_HISTORY_IMMUTABLE'].includes(code);
 const invalid=['FOLLOW_UP_DATE_INVALID','FOLLOW_UP_INPUT_INVALID','FOLLOW_UP_ASSIGNEE_INVALID','FOLLOW_UP_INQUIRY_INVALID','FOLLOW_UP_VIEW_INVALID','FOLLOW_UP_OUTCOME_REQUIRED'].includes(code);
 res.status(code==='FOLLOW_UP_NOT_FOUND'?404:conflict?409:invalid?400:503).json({success:false,code:conflict||invalid||code==='FOLLOW_UP_NOT_FOUND'?code:'FOLLOW_UP_UNAVAILABLE',
 error:conflict?'Follow-up already exists or has changed; refresh before retrying.':invalid?'Select a valid inquiry, active owner, future schedule or outcome.':code==='FOLLOW_UP_NOT_FOUND'?'Follow-up not found.':'Follow-up source is unavailable.'});
}
apiRouter.get('/inbox/follow-ups/options',requireAuth,requirePermission('canManageCrm'),async(_req,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Follow-up source unavailable.'});return;}
 try{res.json({success:true,...await postgresFollowUpRepository.options()});}catch(error){followUpError(res,error);}
});
apiRouter.get('/inbox/follow-ups',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Follow-up source unavailable.'});return;}
 try{const view=followUpView(req.query.view||'today'),page=Math.max(1,Math.min(10000,Number.parseInt(String(req.query.page||'1'),10)||1)),pageSize=Math.max(1,Math.min(100,Number.parseInt(String(req.query.pageSize||'20'),10)||20));
 res.json({success:true,page,pageSize,...await postgresFollowUpRepository.list(view,cleanText(req.query.search,160),cleanText(req.query.assigneeId,120),page,pageSize)});}catch(error){followUpError(res,error);}
});
apiRouter.post('/inbox/follow-ups',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Follow-up source unavailable.'});return;}
 try{const data=req.body||{};const result=await postgresFollowUpRepository.create({id:cleanText(data.id,120),leadId:cleanText(data.leadId,120),assigneeId:cleanText(data.assigneeId,120),scheduledAt:cleanText(data.scheduledAt,80),note:cleanText(data.note,2000)},req.user!,makeAuditEntry(req,'FOLLOW_UP_CREATED','Created an internal inquiry follow-up.'));
 res.status(result.replayed?200:201).json({success:true,...result});}catch(error){followUpError(res,error);}
});
apiRouter.put('/inbox/follow-ups/:id',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Follow-up source unavailable.'});return;}
 try{const data=req.body||{};const item=await postgresFollowUpRepository.change(req.params.id,{version:Number(data.version),action:data.action,scheduledAt:data.scheduledAt,assigneeId:data.assigneeId,note:data.note,outcome:data.outcome},req.user!,makeAuditEntry(req,'FOLLOW_UP_UPDATED','Recorded an internal follow-up change.'));
 res.json({success:true,item});}catch(error){followUpError(res,error);}
});

// Scoped foundation for the upcoming Sales & CRM workspace. No blanket CRM grant.
function requireScopedSales(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(!hasAssignedSales(req.user)){res.status(403).json({success:false,error:'Assigned sales access required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical sales source unavailable.'});return;}next();
}
function requireSalesManagementOrOfficer(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(hasAssignedSales(req.user))return requireScopedSales(req,res,next);
 return requirePermission('canManageCrm')(req,res,next);
}
apiRouter.get('/sales/owners',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)||getDataSourceMode()!=='postgres'){res.status(403).json({success:false,error:'Sales assignment requires management access.'});return;}
 const {rows}=await getPostgresPool().query(`SELECT id,name FROM users WHERE status='active' AND ${assignedSalesOwnerSQL} ORDER BY name,id`);
 res.json({success:true,owners:rows});
});
function commercialDraftError(error:unknown,res:Response):boolean{
 const code=error instanceof Error?error.message:'';
 if(code==='COMMERCIAL_DRAFT_NOT_FOUND'){res.status(404).json({success:false,error:'Draft not found.'});return true;}
 if(['COMMERCIAL_DRAFT_INVALID','COMMERCIAL_DRAFT_REQUIRED_FIELDS'].includes(code)){res.status(400).json({success:false,error:'Complete the required fields and enter valid contact/account information.'});return true;}
 if(['COMMERCIAL_DRAFT_CONSUMED','COMMERCIAL_DRAFT_VERSION_CONFLICT','COMMERCIAL_DRAFT_RECORD_UNAVAILABLE','SALES_PROSPECT_CONFLICT','SALES_PROSPECT_DUPLICATE','SALES_OWNER_INVALID','CLIENT_IDENTITY_CONFLICT'].includes(code)){res.status(409).json({success:false,error:'Draft or canonical record changed, already exists, or owner is unavailable. Review the existing register before retrying.'});return true;}
 return false;
}
function prospectDraftAccess(req:AuthenticatedRequest,res:Response):boolean{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical draft source unavailable.'});return false;}
 const officer=hasAssignedSales(req.user);
 if(!officer&&!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Sales creation requires management access.'});return false;}
 return true;
}
apiRouter.get('/sales/prospect-drafts',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(!prospectDraftAccess(req,res))return;
 res.json({success:true,drafts:await listCommercialDrafts('prospect',req.user!.id)});
});
apiRouter.put('/sales/prospect-drafts/:id',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(!prospectDraftAccess(req,res))return;
 const officer=hasAssignedSales(req.user);
 try{const draft=await saveCommercialDraft('prospect',req.user!.id,req.params.id,Number(req.body?.version),req.body?.payload,makeAuditEntry(req,'COMMERCIAL_DRAFT_SAVED','Saved private prospect input.'),officer?req.user!.id:undefined);res.json({success:true,draft});}
 catch(error){if(!commercialDraftError(error,res))throw error;}
});
apiRouter.post('/sales/prospect-drafts/:id/submit',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(!prospectDraftAccess(req,res))return;
 const actor=req.user!.id,officer=hasAssignedSales(req.user),audit=makeAuditEntry(req,'SALES_PROSPECT_CREATED','Created a canonical manual inquiry from a private draft.');
 try{
  const result=await submitCommercialDraft('prospect',actor,req.params.id,Number(req.body?.version),async(db,p,id)=>{
   const fullName=cleanText(p.fullName,160),email=cleanText(p.email,254).toLowerCase(),message=cleanText(p.message,3000);
   if(!fullName||!isValidEmail(email)||!message)throw Error('COMMERCIAL_DRAFT_REQUIRED_FIELDS');
   const made=await postgresLeadRepository.createSalesProspect({id,fullName,email,message,company:cleanText(p.company,200),phone:cleanText(p.phone,80),ownerId:officer?actor:cleanText(p.ownerId,120)||null},actor,audit,officer,db);
   return made.lead;
  },async(db,id)=>{const lead=await postgresLeadRepository.findById(id,db);return lead?.type==='inquiry'&&(!officer||lead.salesOwnerUserId===actor)?lead:null;},audit);
  res.status(result.replayed?200:201).json({success:true,lead:result.record,replayed:result.replayed});
 }catch(error){if(!commercialDraftError(error,res))throw error;}
});

// Management-only outbound import, separate from manual/public inquiry validation.
apiRouter.post('/sales/prospects/import',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Sales import requires management access.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical sales source unavailable.'});return;}
 try{const batch=normalizeOutboundImport(req.body);const result=await importOutboundProspects(batch,req.user!.id,makeAuditEntry(req,'SALES_OUTBOUND_PROSPECTS_IMPORTED','Imported outbound prospects.'));res.json({success:true,...result});}
 catch(error){const code=error instanceof Error?error.message:'';if(code==='OUTBOUND_IMPORT_INVALID'){res.status(400).json({success:false,error:'Check the import file, source fields, contact, and batch size.'});return;}if(['OUTBOUND_IMPORT_OWNER_INVALID','OUTBOUND_IMPORT_CONFLICT'].includes(code)){res.status(409).json({success:false,error:'Owner is unavailable or records changed; retry with the same source after reviewing.'});return;}throw error;}
});
apiRouter.get('/sales/prospects/import-status',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Sales import requires management access.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical sales source unavailable.'});return;}
 try{const status=await outboundImportStatus(cleanText(req.query.sourceId,150));res.json({success:true,...status});}
 catch(error){if(error instanceof Error&&error.message==='OUTBOUND_IMPORT_INVALID'){res.status(400).json({success:false,error:'Invalid source ID.'});return;}throw error;}
});
apiRouter.post('/sales/prospects',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical sales source unavailable.'});return;}
 const b=req.body||{},officer=hasAssignedSales(req.user);
 if(!officer&&!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Sales creation requires management access.'});return;}
 const id=cleanText(b.id,100),fullName=cleanText(b.fullName,160),email=cleanText(b.email,254).toLowerCase(),message=cleanText(b.message,3000);
 if(!/^lead_[a-zA-Z0-9_-]{16,90}$/.test(id)||!fullName||!/^\S+@\S+\.\S+$/.test(email)||!message){res.status(400).json({success:false,error:'Name, valid email and inquiry need are required.'});return;}
 try{const result=await postgresLeadRepository.createSalesProspect({id,fullName,email,company:cleanText(b.company,200),phone:cleanText(b.phone,80),message,ownerId:officer?req.user!.id:cleanText(b.ownerId,120)||null},req.user!.id,makeAuditEntry(req,'SALES_PROSPECT_CREATED','Created a canonical manual inquiry.'),officer);
 res.status(result.replayed?200:201).json({success:true,...result});}catch(error){if(error instanceof Error&&['SALES_PROSPECT_CONFLICT','SALES_PROSPECT_DUPLICATE','SALES_OWNER_INVALID'].includes(error.message)){res.status(409).json({success:false,error:'Inquiry already exists, request has changed or owner is unavailable.'});return;}throw error;}
});
apiRouter.post('/sales/leads/:id/convert',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)||getDataSourceMode()!=='postgres'){res.status(403).json({success:false,error:'Project and client management authority required.'});return;}
 const lead=await postgresLeadRepository.findById(req.params.id);
 if(!lead||lead.type!=='inquiry'){res.status(404).json({success:false,error:'Inquiry not found.'});return;}
 const now=new Date().toISOString(),client={id:'cli_'+crypto.randomUUID().replace(/-/g,''),name:lead.fullName,company:lead.company||lead.fullName,email:lead.email,phone:lead.phone||'',status:'active',createdAt:now,updatedAt:now};
 const deal={id:'deal_'+crypto.randomUUID().replace(/-/g,''),title:cleanText(req.body?.title,200)||lead.company||lead.fullName,clientName:lead.fullName,company:lead.company||lead.fullName,stage:'new',priority:'medium',value:0,probability:0,owner:req.user!.name||req.user!.username,source:lead.source||'Manual prospect',createdAt:now,updatedAt:now};
 try{const result=await postgresCrmDealRepository.convertLead(lead,client,deal,false,makeAuditEntry(req,'LEAD_CONVERTED','Qualified inquiry linked to canonical client and deal.'),true);res.status(result.replayed?200:201).json({success:true,...result});}
 catch(error){if(error instanceof Error&&(/^(SALES_|CLIENT_IDENTITY_)/.test(error.message)||error.message.includes('already been converted'))){res.status(409).json({success:false,error:'Qualified inquiry and consistent client/deal identity required.'});return;}throw error;}
});
apiRouter.get('/sales/targets',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Sales targets unavailable.'});return;}
 const month=cleanText(req.query.month,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)){res.status(400).json({success:false,error:'Valid month required.'});return;}
 const owner=hasAssignedSales(req.user)?req.user!.id:null;
 res.json({success:true,targets:await listSalesTargets(month,owner)});
});
apiRouter.put('/sales/targets',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)||getDataSourceMode()!=='postgres'){res.status(403).json({success:false,error:'Sales management authority required.'});return;}
 const b=req.body||{};try{const target=await saveSalesTarget({ownerId:cleanText(b.ownerId,120),month:cleanText(b.month,7),metric:b.metric,currency:cleanText(b.currency,3),target:String(b.target??''),version:Number(b.version)},req.user!.id,makeAuditEntry(req,'SALES_TARGET_RECORDED','Recorded a versioned monthly sales target.'));res.json({success:true,target});}
 catch(error){const code=error instanceof Error?error.message:'';if(code.startsWith('SALES_TARGET_')){res.status(code==='SALES_TARGET_VERSION_CONFLICT'?409:400).json({success:false,error:'Invalid or changed target. Review the current period and owner.'});return;}throw error;}
});
apiRouter.put('/sales/deals/:id/stage',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 const officer=hasAssignedSales(req.user);
 if(getDataSourceMode()!=='postgres'||!officer&&!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Sales stage access required.'});return;}
 const stage=cleanText(req.body?.stage,30),expectedUpdatedAt=cleanText(req.body?.expectedUpdatedAt,80);
 if(!CRM_STAGES.includes(stage as any)||!Number.isFinite(Date.parse(expectedUpdatedAt))){res.status(400).json({success:false,error:'Valid stage and current version required.'});return;}
 try{const deal=await postgresCrmDealRepository.update(req.params.id,{stage,...(stage==='lost'?{notes:cleanText(req.body?.reason,2000)}:{})},makeAuditEntry(req,'CRM_DEAL_UPDATED','Recorded a commercial pipeline stage.'),{userId:req.user!.id,name:req.user!.name},{ownerId:officer?req.user!.id:undefined,expectedUpdatedAt:new Date(expectedUpdatedAt).toISOString()});if(!deal){res.status(404).json({success:false,error:'Assigned deal not found.'});return;}res.json({success:true,deal});}
 catch(error){if(error instanceof Error&&error.message.startsWith('SALES_DEAL_')){res.status(409).json({success:false,error:'Deal changed, is closed, or requires recorded customer evidence.'});return;}throw error;}
});
apiRouter.get('/sales/workspace',requireAuth,(req:AuthenticatedRequest,res,next)=>{
 if(hasAssignedSales(req.user)||isFinanceMaker(req.user))return next();
 return requirePermission('canManageCrm')(req,res,next);
},async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Sales source unavailable.'});return;}
 const user=req.user!,view=cleanText(req.query.view,30),search=cleanText(req.query.search,160),status=cleanText(req.query.status,40),sort=cleanText(req.query.sort,20),page=Math.max(1,Math.min(100000,Number.parseInt(String(req.query.page||'1'),10)||1)),pageSize=Math.max(1,Math.min(100,Number.parseInt(String(req.query.pageSize||'50'),10)||50));
 const options={view,search,status,sort,page,pageSize};
 if(hasAssignedSales(user)&&!(isFinanceMaker(user)&&req.query.scope==='finance')){
  res.json({success:true,scope:'officer',...await salesWorkspace({kind:'officer',userId:user.id},options)});return;
 }
 if(isFinanceMaker(user)){
  res.json({success:true,scope:'finance',...await salesWorkspace({kind:'finance',clientIds:[...await financeMakerClientIds(user)]},options)});return;
 }
 res.json({success:true,scope:'management',...await salesWorkspace({kind:'management'},options)});
});
apiRouter.put('/sales/leads/:id/qualification',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 const b=req.body||{};try{const qualification=await postgresQualificationRepository.save(req.params.id,{decision:cleanText(b.decision,30),need:cleanText(b.need,2000),scope:cleanText(b.scope,3000),nextStep:cleanText(b.nextStep,1000),version:Number(b.version)},req.user!.id,makeAuditEntry(req,'INQUIRY_QUALIFICATION','Recorded assigned inquiry qualification.'),req.user!.id);res.json({success:true,qualification});}catch(error){if(error instanceof Error&&error.message==='QUALIFICATION_INQUIRY_INVALID'){res.status(404).json({success:false,error:'Assigned inquiry not found.'});return;}quotationWorkflowError(res,error);}
});
apiRouter.post('/sales/follow-ups',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 try{const b=req.body||{};const result=await postgresFollowUpRepository.create({id:cleanText(b.id,120),leadId:cleanText(b.leadId,120),assigneeId:req.user!.id,scheduledAt:cleanText(b.scheduledAt,80),note:cleanText(b.note,2000)},req.user!,makeAuditEntry(req,'FOLLOW_UP_CREATED','Created assigned inquiry follow-up.'),true);res.status(result.replayed?200:201).json({success:true,...result});}catch(error){followUpError(res,error);}
});
apiRouter.put('/sales/follow-ups/:id',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 try{const b=req.body||{};const item=await postgresFollowUpRepository.change(req.params.id,{version:Number(b.version),action:b.action,scheduledAt:b.scheduledAt,note:b.note,outcome:b.outcome},req.user!,makeAuditEntry(req,'FOLLOW_UP_UPDATED','Updated assigned inquiry follow-up.'),true);res.json({success:true,item});}catch(error){followUpError(res,error);}
});
apiRouter.get('/sales/leads',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 res.json({success:true,leads:await postgresLeadRepository.scopedSalesLeads(req.user!.id)});
});
apiRouter.put('/sales/leads/:id/assignment',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)||getDataSourceMode()!=='postgres'){res.status(403).json({success:false,error:'Sales assignment requires management access.'});return;}
 try{const lead=await postgresLeadRepository.assignSalesOwner(req.params.id,cleanText(req.body?.ownerId,120),makeAuditEntry(req,'SALES_OWNER_ASSIGNED','Canonical sales owner was assigned.'));
 if(!lead){res.status(404).json({success:false,error:'Inquiry not found.'});return;}res.json({success:true,lead});}
 catch(error){if(error instanceof Error&&error.message==='SALES_OWNER_INVALID'){res.status(400).json({success:false,error:'Select an active assigned Sales owner.'});return;}throw error;}
});
apiRouter.put('/sales/leads/:id',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 const body=req.body||{},patch:Record<string,unknown>={};
 if(body.internalNotes!==undefined)patch.internalNotes=cleanText(body.internalNotes,5000);
 if(body.priority!==undefined){if(!['urgent','high','normal','low'].includes(body.priority)){res.status(400).json({success:false,error:'Invalid priority.'});return;}patch.priority=body.priority;}
 if(body.starred!==undefined)patch.starred=Boolean(body.starred);
 if(!Object.keys(patch).length){res.status(400).json({success:false,error:'No supported sales update.'});return;}
 const lead=await postgresLeadRepository.scopedSalesUpdate(req.params.id,req.user!.id,patch,makeAuditEntry(req,'SCOPED_SALES_LEAD_UPDATED','Assigned inquiry updated.'));
 if(!lead){res.status(404).json({success:false,error:'Assigned inquiry not found.'});return;}res.json({success:true,lead});
});
apiRouter.get('/leads', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const leads = getDataSourceMode() === 'postgres' ? await postgresLeadRepository.list() : (await loadApplicationDatabase()).leads.filter(lead=>!isCareerLead(lead));
  res.json({ success: true, leads });
});

apiRouter.put('/leads/:id', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  const patch = pickFields(updates, [
    'fullName', 'email', 'company', 'phone', 'services', 'budget', 'message',
    'status', 'source', 'type', 'portfolioUrl', 'rateCard', 'specialty',
    'positionTitle', 'experienceYears', 'tools', 'resumeUrl', 'linkedinUrl',
    'availability', 'location', 'priority', 'assignedTo', 'internalNotes',
    'tags', 'starred'
  ]);
  if(isCareerLead({type:patch.type})){res.status(409).json({success:false,error:'Recruitment records must remain separate.'});return;}
  if (patch.email !== undefined) patch.email = cleanText(patch.email, 254).toLowerCase();
  if (patch.fullName !== undefined) patch.fullName = cleanText(patch.fullName, 160);
  if (patch.company !== undefined) patch.company = cleanText(patch.company, 200);
  if (patch.message !== undefined) patch.message = cleanText(patch.message, MAX_PUBLIC_TEXT);
  if (patch.services !== undefined) patch.services = Array.isArray(patch.services) ? patch.services.slice(0, 20).map((v) => cleanText(v, 120)) : [];
  if (patch.portfolioUrl !== undefined) patch.portfolioUrl = cleanOptionalUrl(patch.portfolioUrl);
  if (patch.resumeUrl !== undefined) patch.resumeUrl = cleanOptionalUrl(patch.resumeUrl);
  if (patch.linkedinUrl !== undefined) patch.linkedinUrl = cleanOptionalUrl(patch.linkedinUrl);
  if (patch.positionTitle !== undefined) patch.positionTitle = cleanText(patch.positionTitle, 160);
  if (patch.experienceYears !== undefined) patch.experienceYears = cleanText(patch.experienceYears, 80);
  if (patch.tools !== undefined) patch.tools = cleanText(patch.tools, 500);
  if (patch.availability !== undefined) patch.availability = cleanText(patch.availability, 160);
  if (patch.location !== undefined) patch.location = cleanText(patch.location, 160);
  if (patch.assignedTo !== undefined) patch.assignedTo = cleanText(patch.assignedTo, 160);
  if (patch.internalNotes !== undefined) patch.internalNotes = cleanText(patch.internalNotes, 5000);
  if (patch.tags !== undefined) patch.tags = Array.isArray(patch.tags) ? patch.tags.slice(0, 20).map((v) => cleanText(v, 80)) : [];
  if (patch.starred !== undefined) patch.starred = Boolean(patch.starred);
  if (patch.priority !== undefined) {
    const nextPriority = String(patch.priority);
    if (!['urgent', 'high', 'normal', 'low'].includes(nextPriority)) {
      res.status(400).json({ success: false, error: 'Invalid lead priority.' });
      return;
    }
  }
  if (patch.status !== undefined) {
    const nextStatus = String(patch.status);
    if (!businessLeadStatuses.has(nextStatus)) {
      res.status(400).json({ success: false, error: 'Invalid inbox status.' });
      return;
    }
  }

  if (getDataSourceMode() === 'postgres') {
    let lead;try{lead=await postgresLeadRepository.update(id, patch, makeAuditEntry(req, 'LEAD_UPDATED', `Updated lead ${id}.`, 'info'));}catch(error){if(error instanceof Error&&['LEAD_TYPE_IMMUTABLE','INVALID_LEAD_STATUS','LEAD_CONVERTED_HISTORY'].includes(error.message)){res.status(409).json({success:false,error:'Lead type, status or conversion history is restricted.'});return;}throw error;}
    if (!lead || isCareerLead(lead)) {
      res.status(404).json({ success: false, error: 'Lead not found.' });
      return;
    }
    res.json({ success: true, lead });
    return;
  }

  const db = getDatabase();
  const idx = db.leads.findIndex(l => l.id === id&&!isCareerLead(l));
  if (idx === -1) {
    res.status(404).json({ success: false, error: 'Lead not found.' });
    return;
  }
  try{validateLeadPatch(db.leads[idx],patch,'business');}catch{res.status(409).json({success:false,error:'Lead type, status or conversion history is restricted.'});return;}
  db.leads[idx] = { ...db.leads[idx], ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'LEAD_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated lead ${db.leads[idx].fullName} (status: ${db.leads[idx].status}).`, severity: 'info' });
  res.json({ success: true, lead: db.leads[idx] });
});

apiRouter.delete('/leads/:id', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const lead = await postgresLeadRepository.findById(id);
    if (!lead) {
      res.status(404).json({ success: false, error: 'Lead not found.' });
      return;
    }
    try { const deleted=await postgresLeadRepository.delete(id, makeAuditEntry(req, 'LEAD_DELETED', `Deleted lead ${lead.fullName} (${lead.email}).`, 'warning')); if(!deleted){res.status(404).json({success:false,error:'Lead not found.'});return;} } catch(error) { if(error instanceof Error&&['LEAD_IS_CLOSED','LEAD_HAS_FOLLOWUPS','LEAD_HAS_SERVICE_REQUEST'].includes(error.message)){res.status(409).json({success:false,error:'Closed or linked Inbox messages are retained as business history and cannot be deleted.'});return;} throw error; }
    res.json({ success: true, message: 'Lead removed.' });
    return;
  }

  const db = getDatabase();
  const lead = db.leads.find(l => l.id === id&&!isCareerLead(l));
  if (!lead) {
    res.status(404).json({ success: false, error: 'Lead not found.' });
    return;
  }
  db.leads = db.leads.filter(l => l.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'LEAD_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted lead ${lead.fullName} (${lead.email}).`, severity: 'warning' });
  res.json({ success: true, message: 'Lead removed.' });
});



function requireApplicantScope(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(!canManageApplicants(req.user)){res.status(403).json({success:false,error:'Recruitment access denied.'});return;}
 next();
}
apiRouter.get('/cms/careers/applicants',requireAuth,requirePermission('canManageCrm'),requireApplicantScope,async(_req,res)=>{
 const leads=getDataSourceMode()==='postgres'?await postgresLeadRepository.list('applicant'):getDatabase().leads.filter(isCareerLead);
 res.json({success:true,leads:await withHistoryUsernames(leads,'decisionHistory')});
});
apiRouter.put('/cms/careers/applicants/:id',requireAuth,requirePermission('canManageCrm'),requireApplicantScope,async(req:AuthenticatedRequest,res)=>{
 const patch=pickFields(req.body||{},['status','internalNotes','expectedStatus','decisionReason']);
 if(patch.status!==undefined&&!['new','screening','shortlisted','interview','hired','rejected','withdrawn'].includes(String(patch.status))){res.status(400).json({success:false,error:'Invalid applicant status.'});return;}
 if(patch.internalNotes!==undefined)patch.internalNotes=cleanText(patch.internalNotes,5000);
 try {
 if(getDataSourceMode()==='postgres'){
  const result=await postgresLeadRepository.update(req.params.id,patch,makeAuditEntry(req,'APPLICANT_UPDATED','Updated restricted applicant record.'),'applicant');
  if(!result){res.status(404).json({success:false,error:'Applicant not found.'});return;}
  res.json({success:true,lead:(await withHistoryUsernames([result],'decisionHistory'))[0]});return;
 }
 const db=getDatabase(),index=db.leads.findIndex(x=>x.id===req.params.id&&isCareerLead(x));
 if(index<0){res.status(404).json({success:false,error:'Applicant not found.'});return;}
 const updatedAt=new Date().toISOString();
 const changes=applicantDecisionPatch(db.leads[index],patch,req.user!.id,updatedAt);
 db.leads[index]={...db.leads[index],...changes,updatedAt};saveDatabase(db);
 recordAuditLog({action:'APPLICANT_UPDATED',actor:req.user!.username,actorRole:req.user!.role,details:'Updated restricted applicant record.',severity:'info'});
 res.json({success:true,lead:(await withHistoryUsernames([db.leads[index]],'decisionHistory'))[0]});
 }catch(error){
  const code=error instanceof Error?error.message:'';
  if(['APPLICANT_STATUS_CONFLICT','APPLICANT_TRANSITION_INVALID','APPLICANT_REASON_REQUIRED','APPLICANT_REVIEWER_REQUIRED'].includes(code)){
   const message=code==='APPLICANT_REASON_REQUIRED'?'Record a decision reason.':code==='APPLICANT_STATUS_CONFLICT'?'Applicant status changed. Refresh before updating.':'Applicant status transition is not allowed.';
   res.status(409).json({success:false,error:message});return;
  }
  throw error;
 }
});
apiRouter.delete('/cms/careers/applicants/:id',requireAuth,requirePermission('canManageCrm'),requireApplicantScope,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()==='postgres'){
  const removed=await postgresLeadRepository.delete(req.params.id,makeAuditEntry(req,'APPLICANT_DELETED','Deleted restricted applicant record.','warning'),'applicant');
  if(!removed){res.status(404).json({success:false,error:'Applicant not found.'});return;}
 }else{
  const db=getDatabase(),index=db.leads.findIndex(x=>x.id===req.params.id&&isCareerLead(x));
  if(index<0){res.status(404).json({success:false,error:'Applicant not found.'});return;}
  db.leads.splice(index,1);saveDatabase(db);recordAuditLog({action:'APPLICANT_DELETED',actor:req.user!.username,actorRole:req.user!.role,details:'Deleted restricted applicant record.',severity:'warning'});
 }
 res.json({success:true});
});

apiRouter.post('/leads/:id/convert-to-client', requireAuth, requirePermission('canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const audit = makeAuditEntry(req, 'LEAD_CONVERTED_TO_CLIENT', `Converted inbound lead ${id} to a client record.`, 'info');

  if (getDataSourceMode() === 'postgres') {
    const lead = await postgresLeadRepository.findById(id);
    if (!lead || isCareerLead(lead)) {
      res.status(404).json({ success: false, error: 'Lead not found.' });
      return;
    }
    if (lead.type && lead.type !== 'inquiry') {
      res.status(409).json({ success: false, error: 'Only client inquiries can be converted to clients.' });
      return;
    }
    let converted;try{converted=await postgresLeadRepository.convertToClient(id,audit);}catch(error){if(error instanceof Error&&['CLIENT_IDENTITY_CONFLICT','CLIENT_IDENTITY_REQUIRED','LEAD_CONVERSION_LINK_BROKEN','LEAD_INQUIRY_REQUIRED'].includes(error.message)){res.status(409).json({success:false,error:'Client identity or existing conversion requires review.'});return;}throw error;}
    if (!converted) {
      res.status(404).json({ success: false, error: 'Lead not found.' });
      return;
    }
    res.json({
      success: true,
      client: converted.client,
      lead: converted.lead,
      replayed: converted.replayed,
      created: converted.created
    });
    return;
  }

  const db = getDatabase();
  const lead = (db.leads || []).find((item: any) => String(item.id) === String(id));
  if (!lead || isCareerLead(lead)) {
    res.status(404).json({ success: false, error: 'Lead not found.' });
    return;
  }
  if (lead.type && lead.type !== 'inquiry') {
    res.status(409).json({ success: false, error: 'Only client inquiries can be converted to clients.' });
    return;
  }
  const linkedClientId = String(lead.convertedClientId || '');
  if (linkedClientId) {
    const linked = (db.clients || []).find((item: any) => String(item.id) === linkedClientId);
    if (!linked) {
      res.status(409).json({ success: false, error: 'Lead conversion link is inconsistent. Resolve the client record before retrying.' });
      return;
    }
    res.json({ success: true, client: linked, lead, replayed: true, created: false });
    return;
  }

  const normalizedEmail = String(lead.email || '').trim().toLowerCase();
  let clientRecord:any;try{clientRecord=chooseClientIdentity(db.clients||[],normalizedEmail,normalizeIdentity(lead.company));}catch{res.status(409).json({success:false,error:'Client identity requires review.'});return;}
  const created = !clientRecord;
  const now = new Date().toISOString();
  if (!clientRecord) {
    const company = String(lead.company || lead.fullName || '').trim();
    const slug = company.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'client-' + String(lead.id);
    clientRecord = {
      id: 'cli_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex'),
      slug,
      name: String(lead.fullName || 'Unknown contact'),
      company,
      email: normalizedEmail,
      phone: String(lead.phone || ''),
      location: '',
      industry: '',
      status: 'active',
      totalSpend: 0,
      projectsCount: 0,
      contactPersonRole: '',
      notes: 'Converted from inbound lead ' + String(lead.id) + (lead.source ? ' (' + String(lead.source) + ')' : '') + '.',
      createdAt: now,
      updatedAt: now,
      convertedFromLeadId: String(lead.id),
      leadSource: String(lead.source || '')
    };
    if (!db.clients) db.clients = [];
    db.clients.push(clientRecord);
  }
  Object.assign(clientRecord,sourceHistory(clientRecord,lead,now));
  lead.convertedClientId = clientRecord.id;
  lead.convertedAt = now;
  lead.conversionType = created ? 'created-client' : 'linked-existing-client';
  lead.status = 'closed';
  lead.updatedAt = now;
  saveDatabase(db);
  recordAuditLog({ action: 'LEAD_CONVERTED_TO_CLIENT', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Converted inbound lead "${lead.fullName}" to client "${clientRecord.name || clientRecord.clientName || clientRecord.id}".`, severity: 'info' });
  res.json({ success: true, client: clientRecord, lead, replayed: false, created });
});

apiRouter.post('/leads/:id/convert', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const lead = await postgresLeadRepository.findById(id);
    if (!lead || isCareerLead(lead)) {
      res.status(404).json({ success: false, error: 'Lead not found.' });
      return;
    }

    if(lead.type&&lead.type!=='inquiry'){res.status(409).json({success:false,error:'Only client inquiries can be converted.'});return;}
    const existingClient = (await postgresClientRepository.list()).find((client) => client.email.toLowerCase() === String(lead.email).toLowerCase());
    const client = existingClient || {
      id: `cli_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      name: lead.fullName,
      company: lead.company || lead.fullName,
      email: lead.email,
      phone: lead.phone || '',
      location: '',
      industry: '',
      status: 'active',
      totalSpend: 0,
      projectsCount: 0,
      contactPersonRole: '',
      notes: `Converted from inbound lead on ${new Date().toLocaleDateString('id-ID')}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const leadValue = Number(lead.dealValue ?? lead.value ?? 0);
    const deal = {
      id: `deal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title: `${lead.company || lead.fullName} - ${lead.services?.join(', ') || 'Digital Project'}`,
      clientName: lead.fullName,
      company: lead.company || lead.fullName,
      value: Number.isFinite(leadValue) && leadValue >= 0 ? leadValue : 0,
      stage: 'new',
      probability: normalizeProbability(lead.probability),
      owner: req.user!.name || req.user!.username,
      expectedCloseDate: /^\d{4}-\d{2}-\d{2}$/.test(String(lead.expectedCloseDate || '')) ? String(lead.expectedCloseDate) : '',
      notes: lead.message,
      priority: DEAL_PRIORITIES.includes(String(lead.priority) as any) ? String(lead.priority) : 'medium',
      source: lead.source || 'Website',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (existingClient) {
      try {
        const createdDeal = await postgresCrmDealRepository.convertLead(lead, existingClient, deal, true, makeAuditEntry(req, 'LEAD_CONVERTED', `Converted lead "${lead.fullName}" into CRM Deal using existing client.`, 'info'));
        res.json({ success: true, client: existingClient, deal: createdDeal.deal });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Lead conversion could not be completed.';
        if (message.includes('already been converted') || message.includes('during conversion') || ['CLIENT_IDENTITY_CONFLICT','CLIENT_IDENTITY_REQUIRED'].includes(message)) {
          res.status(409).json({ success: false, error: message });
          return;
        }
        throw error;
      }
      return;
    }

    try {
      const converted = await postgresCrmDealRepository.convertLead(lead, client, deal, false, makeAuditEntry(req, 'LEAD_CONVERTED', `Converted lead "${lead.fullName}" into Client & CRM Deal.`, 'info'));
      res.json({ success: true, client, deal: converted.deal });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Lead conversion could not be completed.';
      if (message.includes('already been converted') || message.includes('during conversion') || ['CLIENT_IDENTITY_CONFLICT','CLIENT_IDENTITY_REQUIRED'].includes(message)) {
        res.status(409).json({ success: false, error: message });
        return;
      }
      throw error;
    }
    return;
  }

  const db = getDatabase();
  const lead = db.leads.find(l => l.id === id);
  if (!lead || isCareerLead(lead)) {
    res.status(404).json({ success: false, error: 'Lead not found.' });
    return;
  }
  let client = db.clients.find(c => c.email.toLowerCase() === lead.email.toLowerCase());
  if (!client) {
    client = {
      id: `cli_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      companyName: lead.company || lead.fullName,
      clientName: lead.fullName,
      email: lead.email,
      phone: lead.phone || '',
      address: '',
      status: 'active',
      tier: 'Standard',
      totalProjects: 1,
      totalInvoiced: 0,
      activeRetainer: false,
      notes: `Converted from inbound lead on ${new Date().toLocaleDateString('id-ID')}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    db.clients.push(client);
  }
  const leadValue = Number(lead.dealValue ?? lead.value ?? 0);
  const deal = {
    id: `deal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    title: `${lead.company || lead.fullName} - ${lead.services?.join(', ') || 'Digital Project'}`,
    clientName: lead.fullName,
    company: lead.company || lead.fullName,
    value: Number.isFinite(leadValue) && leadValue >= 0 ? leadValue : 0,
    stage: 'new',
    probability: normalizeProbability(lead.probability),
    owner: req.user!.name || req.user!.username,
    expectedCloseDate: /^\d{4}-\d{2}-\d{2}$/.test(String(lead.expectedCloseDate || '')) ? String(lead.expectedCloseDate) : '',
    notes: lead.message,
    priority: DEAL_PRIORITIES.includes(String(lead.priority) as any) ? String(lead.priority) : 'medium',
    source: lead.source || 'Website',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  db.crmDeals.push(deal);
  lead.status = 'closed';
  lead.updatedAt = new Date().toISOString();
  saveDatabase(db);
  recordAuditLog({ action: 'LEAD_CONVERTED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Converted lead "${lead.fullName}" into Client & CRM Deal.`, severity: 'info' });
  res.json({ success: true, client, deal });
});

// ----------------------------------------------------
// ----------------------------------------------------

type ClientSystemTimelineEventInput = {
  clientId: string;
  systemAction: string;
  sourceReferenceId: string;
  subject: string;
  summary: string;
  contactName?: string;
  outcome?: string;
  nextStep?: string;
  occurredAt?: string;
  createdByUserId?: string;
  createdByName?: string;
};

function appendJsonClientSystemTimelineEvent(db: any, input: ClientSystemTimelineEventInput): any | null {
  if (!Array.isArray(db.clientInteractions)) db.clientInteractions = [];
  const duplicated = db.clientInteractions.some((item: any) =>
    item.sourceType === 'system'
    && item.systemAction === input.systemAction
    && item.sourceReferenceId === input.sourceReferenceId
  );
  if (duplicated) return null;

  const occurredAt = input.occurredAt || new Date().toISOString();
  const event = {
    id: 'interaction_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'),
    clientId: input.clientId,
    type: 'note',
    sourceType: 'system',
    systemAction: input.systemAction,
    sourceReferenceId: input.sourceReferenceId,
    subject: cleanText(input.subject, 160),
    summary: cleanText(input.summary, 4000),
    contactName: cleanText(input.contactName, 160),
    outcome: cleanText(input.outcome, 1000),
    nextStep: cleanText(input.nextStep, 500),
    occurredAt,
    createdByUserId: input.createdByUserId || '',
    createdByName: cleanText(input.createdByName || 'AMS system', 160),
    createdAt: occurredAt
  };
  db.clientInteractions.unshift(event);
  return event;
}

function resolveJsonClientIdForDeal(db: any, deal: any): string | null {
  const explicit = String(deal.clientId || '').trim();
  if (explicit && (db.clients || []).some((client: any) => String(client.id) === explicit)) return explicit;

  const email = String(deal.email || '').trim().toLowerCase();
  const company = String(deal.company || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!email && !company) return null;
  const matches = (db.clients || []).filter((client: any) => {
    const clientEmail = String(client.email || '').trim().toLowerCase();
    const clientCompany = String(client.company || client.companyName || '').trim().replace(/\s+/g, ' ').toLowerCase();
    return (email && clientEmail === email) || (company && clientCompany === company);
  });
  return matches.length === 1 ? String(matches[0].id) : null;
}

function clientSystemActor(req: AuthenticatedRequest) {
  return {
    createdByUserId: String(req.user?.id || ''),
    createdByName: String(req.user?.name || req.user?.username || 'AMS user')
  };
}

function resolveJsonClientIdForContract(db: any, contract: any): string | null {
  const explicit = String(contract.clientId || '').trim();
  if (explicit && (db.clients || []).some((client: any) => String(client.id) === explicit)) return explicit;
  const clientName = String(contract.clientName || '').trim().replace(/\s+/g, ' ').toLowerCase();
  if (!clientName) return null;
  const matches = (db.clients || []).filter((client: any) =>
    String(client.company || client.companyName || '').trim().replace(/\s+/g, ' ').toLowerCase() === clientName
  );
  return matches.length === 1 ? String(matches[0].id) : null;
}

function requireCommercialRead(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(isFinanceMaker(req.user)){
   if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Scoped client source unavailable.'});return;}next();return;
 }
 return requireAnyPermission('canManageClients','canManageCrm')(req,res,next);
}
function requireScopedCrmRead(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(isFinanceMaker(req.user)){return requireCommercialRead(req,res,next);}
 return requirePermission('canManageCrm')(req,res,next);
}
async function financeMakerClientIds(user:StoredUser):Promise<Set<string>>{
 const scope=await projectRecordScope(user);
 const records=await postgresProjectRepository.list();
 return new Set(records.filter(p=>canReadProjectRecord(p,scope)).map(p=>String(p.clientId||'')).filter(Boolean));
}
apiRouter.get('/crm/deals', requireAuth, requireScopedCrmRead, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const deals = getDataSourceMode() === 'postgres'
    ? await postgresCrmDealRepository.list()
    : (await loadApplicationDatabase()).crmDeals;
  const scope=isFinanceMaker(req.user)?await financeMakerClientIds(req.user!):null;
  res.json({ success: true, deals:scope?deals.filter(d=>scope.has(String(d.clientId||''))):deals });
});

apiRouter.post('/crm/deals', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const dealData = req.body || {};
  const requestedStage = String(dealData.stage || 'new');
  const requestedPriority = String(dealData.priority || 'medium');
  if (!CRM_STAGES.includes(requestedStage as any) || !DEAL_PRIORITIES.includes(requestedPriority as any)) {
    res.status(400).json({ success: false, error: 'Invalid CRM stage or priority.' });
    return;
  }
  const value = Number(dealData.value);
  if (!Number.isFinite(value) || value < 0 || value > 100_000_000_000) {
    res.status(400).json({ success: false, error: 'Deal value must be a valid non-negative amount.' });
    return;
  }
  const newDeal = {
    id: `deal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    title: cleanText(dealData.title, 200),
    clientName: cleanText(dealData.clientName, 160),
    company: cleanText(dealData.company, 200),
    email: cleanText(dealData.email, 254).toLowerCase(),
    phone: cleanText(dealData.phone, 40),
    servicePillar: cleanText(dealData.servicePillar, 120),
    value,
    stage: requestedStage,
    probability: normalizeProbability(dealData.probability),
    owner: cleanText(dealData.owner || req.user!.name || req.user!.username, 160),
    expectedCloseDate: /^\d{4}-\d{2}-\d{2}$/.test(String(dealData.expectedCloseDate || '')) ? String(dealData.expectedCloseDate) : '',
    notes: cleanText(dealData.notes, 3000),
    priority: requestedPriority,
    source: cleanText(dealData.source || 'Internal', 120),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (getDataSourceMode() === 'postgres') {
    try {
      const deal = await postgresCrmDealRepository.create(newDeal, makeAuditEntry(req, 'CRM_DEAL_CREATED', `Created CRM deal "${newDeal.title || newDeal.id}".`, 'info'));
            res.json({ success: true, deal });
    } catch (error) {
      res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Deal could not be created.' });
    }
    return;
  }

  const db = getDatabase();
  db.crmDeals.unshift(newDeal);
  saveDatabase(db);
  recordAuditLog({
    action: 'CRM_DEAL_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created CRM deal "${newDeal.title || newDeal.id}".`,
    severity: 'info'
  });
  res.json({ success: true, deal: newDeal });
});

apiRouter.put('/crm/deals/:id', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  const patch = pickFields(updates, [
    'title', 'clientName', 'company', 'email', 'phone', 'servicePillar',
    'value', 'stage', 'probability', 'owner', 'expectedCloseDate', 'notes',
    'priority', 'source'
  ]);
  if (patch.value !== undefined) {
    const value = Number(patch.value);
    if (!Number.isFinite(value) || value < 0 || value > 100_000_000_000) {
      res.status(400).json({ success: false, error: 'Deal value must be a valid non-negative amount.' });
      return;
    }
    patch.value = value;
  }
  if (patch.probability !== undefined) patch.probability = normalizeProbability(patch.probability);
  if (patch.stage !== undefined && !CRM_STAGES.includes(String(patch.stage) as any)) {
    res.status(400).json({ success: false, error: 'Invalid CRM stage.' });
    return;
  }
  if (patch.priority !== undefined && !DEAL_PRIORITIES.includes(String(patch.priority) as any)) {
    res.status(400).json({ success: false, error: 'Invalid CRM priority.' });
    return;
  }
  if (patch.email !== undefined) patch.email = cleanText(patch.email, 254).toLowerCase();
  for (const key of ['title','clientName','company','phone','servicePillar','owner','notes','source'] as const) {
    if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 200);
  }
  if (patch.expectedCloseDate !== undefined) {
    patch.expectedCloseDate = /^\d{4}-\d{2}-\d{2}$/.test(String(patch.expectedCloseDate)) ? String(patch.expectedCloseDate) : '';
  }

  if (getDataSourceMode() === 'postgres') {
    const deal = await postgresCrmDealRepository.update(id, patch, makeAuditEntry(req, 'CRM_DEAL_UPDATED', `Updated CRM deal "${patch.title || id}".`, 'info'), { userId: req.user!.id, name: req.user!.name || req.user!.username });
    if (!deal) {
      res.status(404).json({ success: false, error: 'Deal not found.' });
      return;
    }
        res.json({ success: true, deal });
    return;
  }

  const db = getDatabase();
  const idx = db.crmDeals.findIndex(d => d.id === id);
  if (idx === -1) {
    res.status(404).json({ success: false, error: 'Deal not found.' });
    return;
  }
  const previousDeal = db.crmDeals[idx];
  db.crmDeals[idx] = { ...previousDeal, ...patch, updatedAt: new Date().toISOString() };
  const updatedDeal = db.crmDeals[idx];
  if (String(previousDeal.stage || 'new') !== String(updatedDeal.stage || 'new')) {
    const clientId = resolveJsonClientIdForDeal(db, updatedDeal);
    if (clientId) {
      const fromStage = String(previousDeal.stage || 'new').replace(/_/g, ' ');
      const toStage = String(updatedDeal.stage || 'new').replace(/_/g, ' ');
      appendJsonClientSystemTimelineEvent(db, {
        clientId,
        systemAction: 'crm_deal_stage_changed',
        sourceReferenceId: 'crm-deal-stage:' + id + ':' + updatedDeal.updatedAt,
        subject: 'CRM stage changed: ' + fromStage + ' → ' + toStage,
        summary: 'Opportunity "' + String(updatedDeal.title || id) + '" moved from ' + fromStage + ' to ' + toStage + '.',
        contactName: String(updatedDeal.clientName || ''),
        occurredAt: updatedDeal.updatedAt,
        ...clientSystemActor(req)
      });
    }
  }
  saveDatabase(db);
  recordAuditLog({
    action: 'CRM_DEAL_UPDATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Updated CRM deal "${db.crmDeals[idx].title || id}".`,
    severity: 'info'
  });
  res.json({ success: true, deal: db.crmDeals[idx] });
});

apiRouter.post('/crm/deals/:id/convert-to-project', requireAuth,
  requirePermission('canManageCrm'),
  requirePermission('canManageProjects'),
  requirePermission('canManageInvoices'),
  requirePermission('canManageClients'),
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    if (getDataSourceMode() !== 'postgres') {
      res.status(409).json({ success: false, error: 'Won-deal conversion requires PostgreSQL production mode.' });
      return;
    }

    try {
      const result = await postgresCrmDealRepository.convertWonDeal(
        String(req.params.id),
        { userId: req.user!.id, username: req.user!.username },
        makeAuditEntry(req, 'CRM_DEAL_CONVERTED', `Converted won CRM deal "${req.params.id}" into client, project, and invoice records.`, 'info'), {allowNew:false}
      );
      res.status(result.replayed ? 200 : 201).json({
        success: true,
        replayed: result.replayed,
        client: result.client,
        project: result.project,
        invoice: result.invoice
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'CRM deal conversion failed.';
      const status =
        message === 'DEAL_NOT_FOUND' ? 404 :
        ['USE_CANONICAL_COMMERCIAL_HANDOFF','DEAL_NOT_WON','DEAL_VALUE_REQUIRED','DEAL_CLIENT_NOT_FOUND','DEAL_PROJECT_CLIENT_MISMATCH','DEAL_INVOICE_CLIENT_MISMATCH','DEAL_INVOICE_PROJECT_MISMATCH','AMBIGUOUS_DEAL_CLIENT','INCOMPLETE_DEAL_CONVERSION','MULTIPLE_PROJECTS_FOR_DEAL','MULTIPLE_INVOICES_FOR_DEAL','MULTIPLE_TASKS_FOR_DEAL'].includes(message) ? 409 :
        400;
      res.status(status).json({ success: false, error: message==='USE_CANONICAL_COMMERCIAL_HANDOFF'?'Use the accepted quotation, signed agreement and reviewed project handover. Legacy shortcut cannot create a new invoice or project.':message });
    }
  });

apiRouter.delete('/crm/deals/:id', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const deal = await postgresCrmDealRepository.findById(id);
    if (!deal) {
      res.status(404).json({ success: false, error: 'Deal not found.' });
      return;
    }
    try { await postgresCrmDealRepository.delete(id, makeAuditEntry(req, 'CRM_DEAL_DELETED', `Deleted CRM deal "${deal.title || id}".`, 'warning')); } catch(error) { if(error instanceof Error&&error.message==='DEAL_HAS_PROPOSALS'){res.status(409).json({success:false,error:'Deal is referenced by proposals and cannot be deleted.'});return;} throw error; }
        res.json({ success: true, message: 'Deal deleted.' });
    return;
  }

  const db = getDatabase();
  const deal = db.crmDeals.find(d => d.id === id);
  if (!deal) {
    res.status(404).json({ success: false, error: 'Deal not found.' });
    return;
  }
  db.crmDeals = db.crmDeals.filter(d => d.id !== id);
  saveDatabase(db);
  recordAuditLog({
    action: 'CRM_DEAL_DELETED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Deleted CRM deal "${deal.title || id}".`,
    severity: 'warning'
  });
  res.json({ success: true, message: 'Deal deleted.' });
});

// ----------------------------------------------------
// 4. CLIENTS MANAGEMENT
// ----------------------------------------------------

apiRouter.get('/clients', requireAuth, requireCommercialRead, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const clients = getDataSourceMode() === 'postgres'
    ? await postgresClientRepository.list()
    : getDatabase().clients.map((client: any) => ({
        ...client,
        slug: typeof client.slug === 'string' && client.slug.trim()
          ? client.slug.trim()
          : createClientSlug(String(client.company || client.clientName || ''), String(client.id || ''))
      }));
  const scope=isFinanceMaker(req.user)?await financeMakerClientIds(req.user!):null;
  res.json({ success: true, clients:scope?clients.filter(c=>scope.has(String(c.id))):clients });
});

const CLIENT_INTERACTION_TYPES: readonly ClientInteractionType[] = ['call', 'email', 'meeting', 'message', 'note'];

apiRouter.get('/clients/:id/interactions', requireAuth, requireCommercialRead, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const clientId = cleanText(req.params.id, 120);
  if (!clientId) {
    res.status(400).json({ success: false, error: 'Client ID is required.' });
    return;
  }

  if(isFinanceMaker(req.user)&&!(await financeMakerClientIds(req.user!)).has(clientId)){res.status(404).json({success:false,error:'Client not found.'});return;}
  let exists: boolean;
  if (getDataSourceMode() === 'postgres') {
    exists = Boolean(await postgresClientRepository.findById(clientId));
  } else {
    exists = (getDatabase().clients || []).some((client: any) => String(client.id) === clientId);
  }
  if (!exists) {
    res.status(404).json({ success: false, error: 'Client not found.' });
    return;
  }

  if (getDataSourceMode() === 'postgres') {
    const interactions = await postgresClientInteractionRepository.listByClientId(clientId);
    res.json({ success: true, interactions:await withCreatorUsernames(interactions) });
    return;
  }

  const interactions = (getDatabase().clientInteractions || [])
    .filter((interaction: any) => String(interaction.clientId) === clientId)
    .sort((a: any, b: any) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 200);
  res.json({ success: true, interactions:await withCreatorUsernames(interactions) });
});

apiRouter.post('/clients/:id/interactions', requireAuth, requireAnyPermission('canManageClients', 'canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const clientId = cleanText(req.params.id, 120);
  const body = req.body || {};
  const type = String(body.type || '').trim().toLowerCase() as ClientInteractionType;
  const subject = cleanText(body.subject, 160);
  const summary = cleanText(body.summary, 4000);
  const contactName = cleanText(body.contactName, 160);
  const outcome = cleanText(body.outcome, 1000);
  const nextStep = cleanText(body.nextStep, 500);

  if (!clientId) {
    res.status(400).json({ success: false, error: 'Client ID is required.' });
    return;
  }
  if (!CLIENT_INTERACTION_TYPES.includes(type)) {
    res.status(400).json({ success: false, error: 'Select a valid interaction type.' });
    return;
  }
  if (!subject || !summary) {
    res.status(400).json({ success: false, error: 'Interaction subject and summary are required.' });
    return;
  }

  const rawOccurredAt = String(body.occurredAt || '');
  const occurredAtDate = rawOccurredAt ? new Date(rawOccurredAt) : new Date();
  if (Number.isNaN(occurredAtDate.getTime())) {
    res.status(400).json({ success: false, error: 'Interaction date and time are invalid.' });
    return;
  }

  const now = new Date().toISOString();
  const interaction = {
    id: 'interaction_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex'),
    clientId,
    type,
    subject,
    summary,
    contactName,
    outcome,
    nextStep,
    occurredAt: occurredAtDate.toISOString(),
    createdByUserId: String(req.user!.id || ''),
    createdByName: cleanText(req.user!.username, 160) || 'AMS user',
    createdAt: now
  };
  const audit = makeAuditEntry(req, 'CLIENT_INTERACTION_CREATED', 'Recorded a ' + type + ' interaction for client ' + clientId + ': ' + subject + '.', 'info');

  if (getDataSourceMode() === 'postgres') {
    try {
      const created = await postgresClientInteractionRepository.create(interaction, audit);
      res.status(201).json({ success: true, interaction:{...created,createdByUsername:req.user!.username} });
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      if (code === 'CLIENT_NOT_FOUND') {
        res.status(404).json({ success: false, error: 'Client not found.' });
        return;
      }
      throw error;
    }
    return;
  }

  const db = getDatabase();
  if (!(db.clients || []).some((client: any) => String(client.id) === clientId)) {
    res.status(404).json({ success: false, error: 'Client not found.' });
    return;
  }
  if (!Array.isArray(db.clientInteractions)) db.clientInteractions = [];
  db.clientInteractions.unshift(interaction);
  await saveDatabase(db);
  recordAuditLog({
    action: audit.action,
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: audit.details,
    severity: 'info'
  });
  res.status(201).json({ success: true, interaction:{...interaction,createdByUsername:req.user!.username} });
});

function clientDraftAccess(res:Response):boolean{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Canonical draft source unavailable.'});return false;}return true;
}
apiRouter.get('/clients/creation-drafts',requireAuth,requirePermission('canManageClients'),async(req:AuthenticatedRequest,res)=>{
 if(!clientDraftAccess(res))return;res.json({success:true,drafts:await listCommercialDrafts('client',req.user!.id)});
});
apiRouter.put('/clients/creation-drafts/:id',requireAuth,requirePermission('canManageClients'),async(req:AuthenticatedRequest,res)=>{
 if(!clientDraftAccess(res))return;
 try{const draft=await saveCommercialDraft('client',req.user!.id,req.params.id,Number(req.body?.version),req.body?.payload,makeAuditEntry(req,'COMMERCIAL_DRAFT_SAVED','Saved private client input.'));res.json({success:true,draft});}catch(error){if(!commercialDraftError(error,res))throw error;}
});
apiRouter.post('/clients/creation-drafts/:id/submit',requireAuth,requirePermission('canManageClients'),async(req:AuthenticatedRequest,res)=>{
 if(!clientDraftAccess(res))return;const audit=makeAuditEntry(req,'CLIENT_CREATED','Created a canonical client from a private draft.');
 try{
  const result=await submitCommercialDraft('client',req.user!.id,req.params.id,Number(req.body?.version),async(db,p,id)=>{
   const name=cleanText(p.name,160),company=cleanText(p.company,200),email=cleanText(p.email,254).toLowerCase(),website=cleanOptionalUrl(p.website);
   if(!name||!company||(email&&!isValidEmail(email))||(p.website&&(!website||new URL(website).username||new URL(website).password)))throw Error('COMMERCIAL_DRAFT_REQUIRED_FIELDS');
   const status=p.status==='prospect'?'lead':p.status==='on_hold'?'inactive':p.status||'lead';
   const now=new Date().toISOString();
   return postgresClientRepository.create({id,slug:createClientSlug(company,id),name,company,email,phone:cleanText(p.phone,40),website,location:cleanText(p.location,160),industry:cleanText(p.industry,160),status:status as 'active'|'completed'|'lead'|'inactive',totalSpend:Number(p.totalSpend)||0,projectsCount:Number(p.projectsCount)||0,contactPersonRole:cleanText(p.contactPersonRole,160),notes:cleanText(p.notes,3000),slaDailyAdSpendBudget:Number(p.slaDailyAdSpendBudget)||0,currentDailyAdSpend:Number(p.currentDailyAdSpend)||0,createdAt:now,updatedAt:now},audit,db);
  },(db,id)=>postgresClientRepository.findById(id,db),audit);
  res.status(result.replayed?200:201).json({success:true,client:result.record,replayed:result.replayed});
 }catch(error){if(!commercialDraftError(error,res))throw error;}
});

apiRouter.post('/clients', requireAuth, requirePermission('canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const clientData = req.body || {};
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const email = cleanText(clientData.email, 254).toLowerCase();
  const website = cleanOptionalUrl(clientData.website);
  const avatarUrl = cleanOptionalUrl(clientData.avatarUrl);
  const totalSpend = normalizeNumber(clientData.totalSpend ?? 0, 0, MAX_MONEY, 0);
  const projectsCount = normalizeNumber(clientData.projectsCount ?? 0, 0, 100000, 0);
  const slaBudget = normalizeNumber(clientData.slaDailyAdSpendBudget ?? 0, 0, MAX_MONEY, 0);
  const currentSpend = normalizeNumber(clientData.currentDailyAdSpend ?? 0, 0, MAX_MONEY, 0);

  if (email && !isValidEmail(email)) {
    res.status(400).json({ success: false, error: 'Invalid client email address.' });
    return;
  }
  if (clientData.status !== undefined && !['active','inactive','prospect','on_hold','completed','lead'].includes(String(clientData.status))) {
    res.status(400).json({ success: false, error: 'Invalid client status.' });
    return;
  }

  const newClient = {
    id: `cli_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    slug: typeof clientData.slug === 'string' && clientData.slug.trim()
      ? clientData.slug.trim()
      : createClientSlug(String(clientData.company || clientData.companyName || clientData.clientName || clientData.name || ''), 'new'),
    ...pickFields(clientData, ['name','company','companyName','clientName','email','phone','website','location','industry','status','contactPersonRole','notes']),
    name: cleanText(clientData.name || clientData.clientName, 160),
    company: cleanText(clientData.company || clientData.companyName, 200),
    clientName: cleanText(clientData.clientName || clientData.name, 160),
    email,
    phone: cleanText(clientData.phone, 40),
    website,
    location: cleanText(clientData.location, 160),
    industry: cleanText(clientData.industry, 160),
    status: clientData.status === 'prospect' ? 'lead' : clientData.status === 'on_hold' ? 'inactive' : clientData.status ? String(clientData.status) : 'lead',
    totalSpend: totalSpend ?? 0,
    projectsCount: projectsCount ?? 0,
    contactPersonRole: cleanText(clientData.contactPersonRole, 160),
    notes: cleanText(clientData.notes, 3000),
    avatarUrl,
    slaDailyAdSpendBudget: slaBudget ?? 0,
    currentDailyAdSpend: currentSpend ?? 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (getDataSourceMode() === 'postgres') {
    try{const client = await postgresClientRepository.create(newClient as any, makeAuditEntry(req, 'CLIENT_CREATED', `Created client "${newClient.company || newClient.clientName}".`, 'info'));
        res.json({ success: true, client });}catch(error){if(!commercialDraftError(error,res))throw error;}
    return;
  }
  db!.clients.unshift(newClient);
  saveDatabase(db!);

  recordAuditLog({
    action: 'CLIENT_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created client "${newClient.company || newClient.clientName}".`,
    severity: 'info'
  });

  res.json({ success: true, client: newClient });
});

apiRouter.post('/clients/:id/retainer-hours', requireAuth, requirePermission('canManageClients'), async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  res.status(410).json({
    success: false,
    error: 'Manual retainer usage adjustments are disabled. Retainer usage cannot be changed until the billing-cycle and eligible time-entry rules are implemented.'
  });
});

apiRouter.put('/clients/:id', requireAuth, requirePermission('canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  if (getDataSourceMode() === 'postgres') {
    if(Object.keys(updates).some(key=>key==='activeRetainer'||key.startsWith('retainer'))){res.status(409).json({success:false,error:'Retainer terms and usage require a signed agreement and a verified billing cycle.'});return;}
    const patch = pickFields(updates || {}, ['name','company','companyName','clientName','email','phone','website','location','industry','status','contactPersonRole','notes','avatarUrl','slaDailyAdSpendBudget','currentDailyAdSpend','tier','activeRetainer','retainerId','retainerTier','retainerMonthlyValue','retainerCommittedHours','retainerOverageRate','retainerCycle','retainerRenewal']);
    if (patch.email !== undefined) patch.email = cleanText(patch.email, 254).toLowerCase();
    if (patch.email && !isValidEmail(patch.email)) { res.status(400).json({ success: false, error: 'Invalid client email address.' }); return; }
    if (patch.website !== undefined) patch.website = cleanOptionalUrl(patch.website);
    if (patch.avatarUrl !== undefined) patch.avatarUrl = cleanOptionalUrl(patch.avatarUrl);
    if (patch.status !== undefined && !['active','inactive','prospect','on_hold','completed','lead'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid client status.' }); return; }
    for (const key of ['retainerMonthlyValue','retainerCommittedHours','retainerOverageRate'] as const) {
      if (patch[key] === undefined) continue;
      const max = key === 'retainerMonthlyValue' || key === 'retainerOverageRate' ? MAX_MONEY : 1_000_000;
      const numeric = normalizeNumber(patch[key], 0, max);
      if (numeric === null || (key === 'retainerCommittedHours' && numeric < 1)) { res.status(400).json({ success: false, error: `Invalid numeric value for ${key}.` }); return; }
      patch[key] = numeric;
    }
    if (patch.activeRetainer !== undefined) patch.activeRetainer = Boolean(patch.activeRetainer);
    if (patch.retainerId !== undefined) patch.retainerId = cleanText(patch.retainerId, 120);
    if (patch.retainerTier !== undefined && !['tier-1','tier-2','tier-3'].includes(String(patch.retainerTier))) { res.status(400).json({ success: false, error: 'Invalid retainer tier.' }); return; }
    if (patch.retainerCycle !== undefined && !['monthly','quarterly','annual'].includes(String(patch.retainerCycle))) { res.status(400).json({ success: false, error: 'Invalid retainer cycle.' }); return; }
    if (patch.retainerRenewal !== undefined && !isValidDate(patch.retainerRenewal)) { res.status(400).json({ success: false, error: 'Invalid retainer renewal date.' }); return; }
    let updated;
    try { updated = await postgresClientRepository.update(
      id,
      patch as any,
      makeAuditEntry(req, 'CLIENT_UPDATED', `Updated client ${id}.`, 'info'),
      { userId: req.user!.id, name: req.user!.name || req.user!.username }
    ); }catch(error){if(commercialDraftError(error,res))return;throw error;}
    if (!updated) { res.status(404).json({ success: false, error: 'Client not found.' }); return; }
        res.json({ success: true, client: updated });
    return;
  }
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const idx = db?.clients.findIndex(c => c.id === id) ?? -1;
  if (idx === -1 && getDataSourceMode() === 'json') {
    res.status(404).json({ success: false, error: 'Client not found.' });
    return;
  }
  const patch = pickFields(updates || {}, ['name', 'company', 'companyName', 'clientName', 'email', 'phone', 'address', 'website', 'location', 'industry', 'status', 'contactPersonRole', 'avatarUrl', 'tier', 'totalProjects', 'totalInvoiced', 'activeRetainer', 'notes', 'slaDailyAdSpendBudget', 'currentDailyAdSpend','retainerId','retainerTier','retainerMonthlyValue','retainerCommittedHours','retainerOverageRate','retainerCycle','retainerRenewal']);
  if (patch.email !== undefined) {
    patch.email = cleanText(patch.email, 254).toLowerCase();
    if (patch.email && !isValidEmail(patch.email)) {
      res.status(400).json({ success: false, error: 'Invalid client email address.' });
      return;
    }
  }
  if (patch.website !== undefined) patch.website = cleanOptionalUrl(patch.website);
  if (patch.avatarUrl !== undefined) patch.avatarUrl = cleanOptionalUrl(patch.avatarUrl);
  if (patch.status !== undefined && !['active','inactive','prospect','on_hold','completed','lead'].includes(String(patch.status))) {
    res.status(400).json({ success: false, error: 'Invalid client status.' });
    return;
  }
  if (patch.status === 'prospect') patch.status = 'lead';
  if (patch.status === 'on_hold') patch.status = 'inactive';
  for (const key of ['name','company','companyName','clientName','contactPersonRole','phone','address','location','industry','tier','notes'] as const) {
    if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 200);
  }
  for (const key of ['totalProjects','totalInvoiced','slaDailyAdSpendBudget','currentDailyAdSpend','retainerMonthlyValue','retainerCommittedHours','retainerOverageRate'] as const) {
    if (patch[key] !== undefined) {
      const numeric = normalizeNumber(patch[key], 0, ['totalProjects'].includes(key) ? 100000 : key === 'retainerCommittedHours' ? 1_000_000 : MAX_MONEY);
      if (numeric === null || (key === 'retainerCommittedHours' && numeric < 1)) {
        res.status(400).json({ success: false, error: `Invalid numeric value for ${key}.` });
        return;
      }
      patch[key] = numeric;
    }
  }
  if (patch.activeRetainer !== undefined) patch.activeRetainer = Boolean(patch.activeRetainer);
  if (patch.retainerId !== undefined) patch.retainerId = cleanText(patch.retainerId, 120);
  if (patch.retainerTier !== undefined && !['tier-1','tier-2','tier-3'].includes(String(patch.retainerTier))) { res.status(400).json({ success: false, error: 'Invalid retainer tier.' }); return; }
  if (patch.retainerCycle !== undefined && !['monthly','quarterly','annual'].includes(String(patch.retainerCycle))) { res.status(400).json({ success: false, error: 'Invalid retainer cycle.' }); return; }
  if (patch.retainerRenewal !== undefined && !isValidDate(patch.retainerRenewal)) { res.status(400).json({ success: false, error: 'Invalid retainer renewal date.' }); return; }
  const previousClient = db!.clients[idx];
  const updatedAt = new Date().toISOString();
  const updatedClient = { ...previousClient, ...patch, updatedAt };
  if (!updatedClient) { res.status(404).json({ success: false, error: 'Client not found.' }); return; }
  db!.clients[idx] = updatedClient;
  const previousStatus = String(previousClient.status || 'lead') === 'prospect' ? 'lead' : String(previousClient.status || 'lead') === 'on_hold' ? 'inactive' : String(previousClient.status || 'lead');
  const nextStatus = String(updatedClient.status || 'lead') === 'prospect' ? 'lead' : String(updatedClient.status || 'lead') === 'on_hold' ? 'inactive' : String(updatedClient.status || 'lead');
  if (previousStatus !== nextStatus) {
    const onboardingCompleted = previousStatus === 'lead' && nextStatus === 'active';
    appendJsonClientSystemTimelineEvent(db!, {
      clientId: id,
      systemAction: 'client_status_changed',
      sourceReferenceId: 'client-status:' + id + ':' + updatedAt,
      subject: onboardingCompleted ? 'Client onboarding moved to Active' : 'Client status changed to ' + nextStatus.replace(/_/g, ' '),
      summary: 'Client status changed from ' + previousStatus.replace(/_/g, ' ') + ' to ' + nextStatus.replace(/_/g, ' ') + '.',
      contactName: String(updatedClient.name || updatedClient.company || ''),
      outcome: onboardingCompleted ? 'Client moved from onboarding to active account status.' : '',
      occurredAt: updatedAt,
      ...clientSystemActor(req)
    });
  }
  saveDatabase(db!);
  recordAuditLog({
    action: 'CLIENT_UPDATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Updated client ${id}.`,
    severity: 'info'
  });
  res.json({ success: true, client: updatedClient });
});

apiRouter.delete('/clients/:id', requireAuth, requirePermission('canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    let deleted:boolean;
    try { deleted=await postgresClientRepository.delete(id, makeAuditEntry(req, 'CLIENT_DELETED', `Deleted client ${id}.`, 'warning')); } catch(error) { if(error instanceof Error&&error.message==='CLIENT_HAS_BUSINESS_RECORDS'){res.status(409).json({success:false,error:'Client has business records and cannot be deleted.'});return;} throw error; }
    if (!deleted) { res.status(404).json({ success: false, error: 'Client not found.' }); return; }
        res.json({ success: true, message: 'Client deleted.' });
    return;
  }
  {
    const db = getDatabase();
    const client = db.clients.find(c => c.id === id);
    if (!client) { res.status(404).json({ success: false, error: 'Client not found.' }); return; }
    if ((db.clientInteractions || []).some((item: any) => String(item.clientId) === String(id))) {
      res.status(409).json({ success: false, error: 'Client has interaction history and cannot be deleted.' });
      return;
    }
    db.clients = db.clients.filter(c => c.id !== id);
    saveDatabase(db);
    recordAuditLog({
      action: 'CLIENT_DELETED',
      actor: req.user!.username,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `Deleted client "${client.company || client.clientName || id}".`,
      severity: 'warning'
    });
  }
  res.json({ success: true, message: 'Client deleted.' });
});

// ----------------------------------------------------
// 5. CLIENT CONTRACTS & STATEMENTS OF WORK
// ----------------------------------------------------

const CLIENT_CONTRACT_TYPES = ['msa', 'sow', 'service_agreement', 'nda', 'change_order'] as const;
const CLIENT_CONTRACT_STATUSES = ['draft', 'in_review', 'sent', 'signed', 'active', 'completed', 'expired', 'terminated'] as const;
const CLIENT_CONTRACT_TRANSITIONS: Record<string, string[]> = {
  draft: ['in_review'],
  in_review: ['draft', 'sent'],
  sent: ['signed'],
  signed: ['active'],
  active: ['completed', 'expired', 'terminated'],
  completed: [],
  expired: [],
  terminated: []
};

async function listClientContracts(): Promise<any[]> {
  if (getDataSourceMode() === 'postgres') return postgresContractRepository.list();
  const db: any = getDatabase();
  return (Array.isArray(db.contracts) ? db.contracts : [])
    .slice()
    .sort((a: any, b: any) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

async function findClientContract(id: string): Promise<any | null> {
  if (getDataSourceMode() === 'postgres') return postgresContractRepository.findById(id);
  const db: any = getDatabase();
  return (Array.isArray(db.contracts) ? db.contracts : []).find((contract: any) => String(contract.id) === id) || null;
}

function contractAudit(req: AuthenticatedRequest, action: string, details: string, severity: 'info' | 'warning' = 'info') {
  return makeAuditEntry(req, action, details, severity);
}

function handoffError(res:Response,error:unknown){
 const code=error instanceof Error?error.message:'';
 const known=/^(CONTRACT_|ONBOARDING_)[A-Z_]+$/.test(code);
 res.status(code.includes('ACCESS_DENIED')||code.includes('INDEPENDENT_REVIEW')?403:known?409:503).json({success:false,code:known?code:'HANDOFF_UNAVAILABLE',error:known?'Contract or onboarding evidence requires review. '+code:'Contract workflow is temporarily unavailable.'});
}
apiRouter.post('/crm/proposals/:id/create-sow',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Contract source unavailable.'});return;}
 try{const result=await postgresContractHandoffRepository.fromQuotation(req.params.id,makeAuditEntry(req,'SOW_FROM_QUOTATION','Created or retrieved linked SOW.'));res.json({success:true,...result});}catch(error){handoffError(res,error);}
});
apiRouter.get('/clients/onboarding',requireAuth,requireAnyPermission('canManageClients','canManageCrm','canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)&&!req.user?.permissions?.canManageClients&&!req.user?.permissions?.canManageCrm){res.status(403).json({success:false,error:'Onboarding access is restricted.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Onboarding source unavailable.'});return;}
 try{const [items,owners]=await Promise.all([postgresContractHandoffRepository.listOnboarding(),postgresContractHandoffRepository.onboardingOwners()]);res.json({success:true,items,owners});}catch(error){handoffError(res,error);}
});
apiRouter.put('/contracts/:id/onboarding',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Onboarding source unavailable.'});return;}
 const b=req.body||{};try{const item=await postgresContractHandoffRepository.saveOnboarding(req.params.id,{version:Number(b.version),contactVerified:b.contactVerified===true,scopeVerified:b.scopeVerified===true,ownerId:cleanText(b.ownerId,120),kickoffDate:cleanText(b.kickoffDate,10),targetEndDate:cleanText(b.targetEndDate,10),internalBudget:b.internalBudget===null||b.internalBudget===undefined||b.internalBudget===''||typeof b.internalBudget==='boolean'?NaN:Number(b.internalBudget),reviewNote:cleanText(b.reviewNote,2000)},makeAuditEntry(req,'ONBOARDING_REVIEWED','Recorded onboarding evidence.'));res.json({success:true,item});}catch(error){handoffError(res,error);}
});
apiRouter.post('/contracts/:id/handoff',requireAuth,requirePermission('canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Project portfolio authority required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Onboarding source unavailable.'});return;}
 try{const result=await postgresContractHandoffRepository.handoff(req.params.id,Number(req.body?.version),makeAuditEntry(req,'CONTRACT_PROJECT_HANDOFF','Created planning project from reviewed onboarding.'));res.json({success:true,...result});}catch(error){handoffError(res,error);}
});

function serviceWorkflowError(res:Response,error:unknown){
 const code=error instanceof Error?error.message:'';const known=/^SERVICE_[A-Z_]+$/.test(code);
 res.status(known?(code.includes('ACCESS_DENIED')?403:409):503).json({success:false,code:known?code:'SERVICE_UNAVAILABLE',error:known?code:'Client service source is temporarily unavailable.'});
}
apiRouter.post('/contracts/:id/renewal',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Renewal source unavailable.'});return;}const b=req.body||{};
 try{res.json({success:true,...await postgresClientServiceRepository.renew(req.params.id,{startDate:cleanText(b.startDate,10),endDate:cleanText(b.endDate,10),note:cleanText(b.note,2000)},makeAuditEntry(req,'CONTRACT_RENEWAL_CREATED','Created or retrieved renewal draft.'))});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.get('/clients/retainer-cycles',requireAuth,requireAnyPermission('canManageClients','canManageCrm','canViewFinancials'),async(_req,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Retainer usage source unavailable.'});return;}
 try{res.json({success:true,cycles:await postgresClientServiceRepository.cycles()});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.post('/contracts/:id/retainer-cycles',requireAuth,requirePermission('canManageClients'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Retainer source unavailable.'});return;}const b=req.body||{};
 try{res.json({success:true,...await postgresClientServiceRepository.createCycle(req.params.id,{projectId:cleanText(b.projectId,120),startDate:cleanText(b.startDate,10),endDate:cleanText(b.endDate,10),includedMinutes:Number(b.includedMinutes),cycleType:cleanText(b.cycleType,30),note:cleanText(b.note,2000)},makeAuditEntry(req,'RETAINER_CYCLE_CREATED','Recorded verified retainer cycle.'))});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.get('/clients/service-context',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(_req,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service context unavailable.'});return;}
 try{res.json({success:true,...await postgresClientServiceRepository.context()});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.get('/clients/service-policies',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(_req,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service policy source unavailable.'});return;}
 try{res.json({success:true,policies:await postgresClientServiceRepository.policies()});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.put('/contracts/:id/service-policy',requireAuth,requirePermission('canManageClients'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service policy source unavailable.'});return;}const b=req.body||{};
 try{res.json({success:true,policy:await postgresClientServiceRepository.savePolicy(req.params.id,{version:Number(b.version),responseMinutes:Number(b.responseMinutes),resolutionMinutes:Number(b.resolutionMinutes),note:cleanText(b.note,2000)},makeAuditEntry(req,'SERVICE_POLICY_RECORDED','Recorded continuous service targets.'))});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.get('/clients/service-requests',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(_req,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service request source unavailable.'});return;}
 try{res.json({success:true,requests:await postgresClientServiceRepository.listRequests()});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.post('/leads/:id/link-service-request',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service request source unavailable.'});return;}const b=req.body||{};
 try{res.json({success:true,...await postgresClientServiceRepository.linkRequest(req.params.id,{contractId:cleanText(b.contractId,120),projectId:cleanText(b.projectId,120),requestType:cleanText(b.requestType,40),ownerId:cleanText(b.ownerId,120),priority:cleanText(b.priority,20),note:cleanText(b.note,2000)},makeAuditEntry(req,'SERVICE_REQUEST_LINKED','Linked Inbox request to client agreement.'))});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.post('/clients/service-requests/:id/transition',requireAuth,requireAnyPermission('canManageClients','canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Service request source unavailable.'});return;}const b=req.body||{};
 try{res.json({success:true,request:await postgresClientServiceRepository.transition(req.params.id,{version:Number(b.version),action:cleanText(b.action,40),note:cleanText(b.note,2000),reference:cleanText(b.reference,500),occurredAt:cleanText(b.occurredAt,80)},makeAuditEntry(req,'SERVICE_REQUEST_EVENT','Recorded actual service workflow event.'))});}catch(error){serviceWorkflowError(res,error);}
});
apiRouter.get('/contracts', requireAuth, requireAnyPermission('canManageProjects', 'canManageCrm', 'canManageClients'), async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  res.json({ success: true, contracts: await listClientContracts() });
});

apiRouter.post('/contracts', requireAuth, requireAnyPermission('canManageProjects', 'canManageCrm', 'canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const data = req.body || {};
  const title = cleanText(data.title, 200);
  const clientName = cleanText(data.clientName, 200);
  const clientId = cleanText(data.clientId, 120);
  const projectId = cleanText(data.projectId, 120);
  const contractType = String(data.contractType || 'sow');
  const currency = String(data.currency || 'IDR');
  const contractValue = normalizeNumber(data.contractValue ?? 0, 0, MAX_MONEY);

  if (!title || !clientName) {
    res.status(400).json({ success: false, error: 'Contract title and client are required.' });
    return;
  }
  if (!(CLIENT_CONTRACT_TYPES as readonly string[]).includes(contractType)) {
    res.status(400).json({ success: false, error: 'Select a valid contract type.' });
    return;
  }
  if (contractType === 'change_order') {
    res.status(409).json({ success: false, error: 'Change orders cannot be created until AMS supports a persisted parent-contract relationship. Keep this change under the existing contract process and do not create an unlinked change order.' });
    return;
  }
  if (!['IDR', 'USD'].includes(currency) || contractValue === null) {
    res.status(400).json({ success: false, error: 'Contract value or currency is invalid.' });
    return;
  }

  const startDate = cleanText(data.startDate, 10);
  const endDate = cleanText(data.endDate, 10);
  const renewalDate = cleanText(data.renewalDate, 10);
  for (const [field, value] of [['startDate', startDate], ['endDate', endDate], ['renewalDate', renewalDate]] as const) {
    if (value && !isValidDate(value)) {
      res.status(400).json({ success: false, error: 'Invalid date for ' + field + '.' });
      return;
    }
  }
  if (startDate && endDate && endDate < startDate) {
    res.status(400).json({ success: false, error: 'Contract end date must be on or after its start date.' });
    return;
  }

  if (clientId || projectId) {
    if (getDataSourceMode() === 'postgres') {
      const pool = getPostgresPool();
      if (clientId) {
        const linked = await pool.query('SELECT id FROM clients WHERE id = $1 LIMIT 1', [clientId]);
        if (!linked.rows[0]) { res.status(400).json({ success: false, error: 'The selected client no longer exists.' }); return; }
      }
      if (projectId) {
        const linked = await pool.query('SELECT id FROM projects WHERE id = $1 LIMIT 1', [projectId]);
        if (!linked.rows[0]) { res.status(400).json({ success: false, error: 'The selected project no longer exists.' }); return; }
      }
    } else {
      const db: any = getDatabase();
      if (clientId && !(db.clients || []).some((item: any) => String(item.id) === clientId)) {
        res.status(400).json({ success: false, error: 'The selected client no longer exists.' });
        return;
      }
      if (projectId && !(db.projects || []).some((item: any) => String(item.id) === projectId)) {
        res.status(400).json({ success: false, error: 'The selected project no longer exists.' });
        return;
      }
    }
  }

  const rawUrl = cleanText(data.documentUrl, 2048);
  const documentUrl = rawUrl ? cleanOptionalUrl(rawUrl) : '';
  if (rawUrl && (!documentUrl || (() => { try { return new URL(documentUrl).protocol !== 'https:'; } catch { return true; } })())) {
    res.status(400).json({ success: false, error: 'Contract document links must use HTTPS.' });
    return;
  }

  const now = new Date().toISOString();
  const contractNumber = 'KAPI-CTR-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const deliverables = Array.isArray(data.deliverables)
    ? data.deliverables.slice(0, 100).map((item: unknown) => cleanText(item, 300)).filter(Boolean)
    : String(data.deliverables || '').split(/\r?\n/).map((item: string) => cleanText(item, 300)).filter(Boolean).slice(0, 100);
  const contract: any = {
    id: 'ctr_' + Date.now() + '_' + crypto.randomBytes(6).toString('hex'),
    contractNumber,
    title,
    contractType,
    status: 'draft',
    clientId,
    clientName,
    projectId,
    projectName: cleanText(data.projectName, 200),
    contractValue,
    currency,
    startDate,
    endDate,
    renewalDate,
    documentUrl: documentUrl || '',
    scope: cleanText(data.scope, 5000),
    deliverables,
    paymentTerms: cleanText(data.paymentTerms, 2000),
    notes: cleanText(data.notes, 3000),
    createdBy: req.user!.name || req.user!.username,
    createdByUserId: req.user!.id,
    createdAt: now,
    updatedAt: now
  };

  let created: any;
  if (getDataSourceMode() === 'postgres') {
    try{created=await postgresContractRepository.create(contract,contractAudit(req,'CLIENT_CONTRACT_CREATED','Created contract '+contract.contractNumber+'.','info'));}catch(error){handoffError(res,error);return;}
  } else {
    const db: any = getDatabase();
    if (!Array.isArray(db.contracts)) db.contracts = [];
    db.contracts.unshift(contract);
    const linkedClientId = resolveJsonClientIdForContract(db, contract);
    if (linkedClientId) {
      appendJsonClientSystemTimelineEvent(db, {
        clientId: linkedClientId,
        systemAction: 'client_contract_created',
        sourceReferenceId: 'contract-created:' + contract.id,
        subject: 'Contract created: ' + contract.contractNumber,
        summary: 'Contract ' + contract.contractNumber + ' (' + contract.title + ') was created with initial status Draft.',
        contactName: contract.clientName,
        occurredAt: now,
        ...clientSystemActor(req)
      });
    }
    saveDatabase(db);
    await writeAuditLog({ action: 'CLIENT_CONTRACT_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Created contract ' + contract.contractNumber + '.', severity: 'info' });
    created = contract;
  }
  res.status(201).json({ success: true, contract: created });
});

apiRouter.put('/contracts/:id', requireAuth, requireAnyPermission('canManageProjects', 'canManageCrm', 'canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const id = cleanText(req.params.id, 160);
  const current = await findClientContract(id);
  if (!current) { res.status(404).json({ success: false, error: 'Contract not found.' }); return; }
  if (!['draft', 'in_review'].includes(String(current.status))) {
    res.status(409).json({ success: false, error: 'Commercial terms are locked after a contract is sent. Linked amendments and change orders are not available in AMS yet.' });
    return;
  }

  const updates = pickFields(req.body || {}, ['title','clientId','clientName','projectId','projectName','contractType','contractValue','currency','startDate','endDate','renewalDate','documentUrl','scope','deliverables','paymentTerms','notes']);
  if (updates.title !== undefined) updates.title = cleanText(updates.title, 200);
  if (updates.clientName !== undefined) updates.clientName = cleanText(updates.clientName, 200);
  if (!String(updates.title ?? current.title ?? '').trim() || !String(updates.clientName ?? current.clientName ?? '').trim()) {
    res.status(400).json({ success: false, error: 'Contract title and client are required.' });
    return;
  }
  if (updates.contractType !== undefined && !(CLIENT_CONTRACT_TYPES as readonly string[]).includes(String(updates.contractType))) {
    res.status(400).json({ success: false, error: 'Select a valid contract type.' });
    return;
  }
  if (updates.contractType === 'change_order' && String(current.contractType) !== 'change_order') {
    res.status(409).json({ success: false, error: 'An unlinked change order cannot be created from this contract. Parent-contract traceability is not available yet.' });
    return;
  }
  if (updates.currency !== undefined && !['IDR', 'USD'].includes(String(updates.currency))) {
    res.status(400).json({ success: false, error: 'Select a valid currency.' });
    return;
  }
  if (updates.contractValue !== undefined) {
    const value = normalizeNumber(updates.contractValue, 0, MAX_MONEY);
    if (value === null) { res.status(400).json({ success: false, error: 'Contract value must be a valid non-negative amount.' }); return; }
    updates.contractValue = value;
  }
  for (const field of ['startDate', 'endDate', 'renewalDate'] as const) {
    if (updates[field] !== undefined) {
      const value = cleanText(updates[field], 10);
      if (value && !isValidDate(value)) { res.status(400).json({ success: false, error: 'Invalid date for ' + field + '.' }); return; }
      updates[field] = value;
    }
  }
  const nextStart = String(updates.startDate ?? current.startDate ?? '');
  const nextEnd = String(updates.endDate ?? current.endDate ?? '');
  if (nextStart && nextEnd && nextEnd < nextStart) {
    res.status(400).json({ success: false, error: 'Contract end date must be on or after its start date.' });
    return;
  }
  if (updates.documentUrl !== undefined) {
    const rawUrl = cleanText(updates.documentUrl, 2048);
    const sanitized = rawUrl ? cleanOptionalUrl(rawUrl) : '';
    if (rawUrl && (!sanitized || (() => { try { return new URL(sanitized).protocol !== 'https:'; } catch { return true; } })())) {
      res.status(400).json({ success: false, error: 'Contract document links must use HTTPS.' });
      return;
    }
    updates.documentUrl = sanitized || '';
  }
  if (updates.deliverables !== undefined) {
    updates.deliverables = (Array.isArray(updates.deliverables) ? updates.deliverables : String(updates.deliverables || '').split(/\r?\n/))
      .slice(0, 100).map((item: unknown) => cleanText(item, 300)).filter(Boolean);
  }
  for (const field of ['projectName','scope','paymentTerms','notes'] as const) {
    if (updates[field] !== undefined) updates[field] = cleanText(updates[field], field === 'scope' ? 5000 : field === 'notes' ? 3000 : 2000);
  }

  const next = { ...current, ...updates, updatedAt: new Date().toISOString() };
  let updated: any;
  if (getDataSourceMode() === 'postgres') {
    try{updated=await postgresContractRepository.update(id,{...updates,expectedVersion:Number(req.body?.expectedVersion??current.workflowVersion)},contractAudit(req,'CLIENT_CONTRACT_UPDATED','Updated draft contract '+current.contractNumber+'.','info'));}catch(error){handoffError(res,error);return;}
  } else {
    const db: any = getDatabase();
    const index = (db.contracts || []).findIndex((item: any) => String(item.id) === id);
    if (index < 0) { res.status(404).json({ success: false, error: 'Contract not found.' }); return; }
    db.contracts[index] = next;
    saveDatabase(db);
    await writeAuditLog({ action: 'CLIENT_CONTRACT_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Updated draft contract ' + current.contractNumber + '.', severity: 'info' });
    updated = next;
  }
  res.json({ success: true, contract: updated });
});

apiRouter.post('/contracts/:id/transition', requireAuth, requireAnyPermission('canManageProjects', 'canManageCrm', 'canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const id = cleanText(req.params.id, 160);
  const current = await findClientContract(id);
  if (!current) { res.status(404).json({ success: false, error: 'Contract not found.' }); return; }
  const targetStatus = String(req.body?.status || '');
  const allowed = CLIENT_CONTRACT_TRANSITIONS[String(current.status)] || [];
  if (!(CLIENT_CONTRACT_STATUSES as readonly string[]).includes(targetStatus) || !allowed.includes(targetStatus)) {
    res.status(409).json({ success: false, error: 'This contract cannot move from ' + String(current.status).replace(/_/g, ' ') + ' to ' + targetStatus.replace(/_/g, ' ') + '.' });
    return;
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: targetStatus, updatedAt: now };
  if (targetStatus === 'signed') patch.signedAt = now;
  if (targetStatus === 'active') patch.activatedAt = now;
  if (['completed', 'expired', 'terminated'].includes(targetStatus)) patch.closedAt = now;
  const note = cleanText(req.body?.notes, 1000);
  if (note) patch.statusNote = note;

  let updated: any;
  const details = 'Moved contract ' + current.contractNumber + ' from ' + current.status + ' to ' + targetStatus + '.';
  if (getDataSourceMode() === 'postgres') {
    try{
      if(targetStatus==='signed'){updated=await postgresContractHandoffRepository.sign(id,{documentId:cleanText(req.body?.documentId,120),storageVersion:Number(req.body?.storageVersion),expectedVersion:Number(req.body?.expectedVersion??current.workflowVersion),note},contractAudit(req,'CLIENT_CONTRACT_SIGNED',details,'info'));}
      else updated=await postgresContractRepository.update(id,{...patch,expectedVersion:Number(req.body?.expectedVersion??current.workflowVersion)},contractAudit(req,'CLIENT_CONTRACT_STATUS_CHANGED',details,'info'));
    }catch(error){handoffError(res,error);return;}
  } else {
    const db: any = getDatabase();
    const index = (db.contracts || []).findIndex((item: any) => String(item.id) === id);
    if (index < 0) { res.status(404).json({ success: false, error: 'Contract not found.' }); return; }
    const previousContract = db.contracts[index];
    db.contracts[index] = { ...previousContract, ...patch };
    const updatedContract = db.contracts[index];
    if (String(previousContract.status) !== String(updatedContract.status)) {
      const linkedClientId = resolveJsonClientIdForContract(db, updatedContract);
      if (linkedClientId) {
        const statusNote = String(updatedContract.statusNote || '').trim();
        appendJsonClientSystemTimelineEvent(db, {
          clientId: linkedClientId,
          systemAction: 'client_contract_status_changed',
          sourceReferenceId: 'contract-status:' + id + ':' + now,
          subject: 'Contract status changed: ' + String(updatedContract.contractNumber || id),
          summary: 'Contract ' + String(updatedContract.contractNumber || id) + ' moved from ' + String(previousContract.status).replace(/_/g, ' ') + ' to ' + String(updatedContract.status).replace(/_/g, ' ') + '.' + (statusNote ? ' Note: ' + statusNote : ''),
          contactName: String(updatedContract.clientName || ''),
          occurredAt: now,
          ...clientSystemActor(req)
        });
      }
    }
    saveDatabase(db);
    await writeAuditLog({ action: 'CLIENT_CONTRACT_STATUS_CHANGED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details, severity: 'info' });
    updated = updatedContract;
  }
  res.json({ success: true, contract: updated });
});

apiRouter.delete('/contracts/:id', requireAuth, requireAnyPermission('canManageProjects', 'canManageCrm', 'canManageClients'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const id = cleanText(req.params.id, 160);
  const current = await findClientContract(id);
  if (!current) { res.status(404).json({ success: false, error: 'Contract not found.' }); return; }
  if (current.status !== 'draft') {
    res.status(409).json({ success: false, error: 'Only draft contracts can be deleted. Keep a record of contracts that entered review or signature.' });
    return;
  }
  if (getDataSourceMode() === 'postgres') {
    try{await postgresContractRepository.delete(id,contractAudit(req,'CLIENT_CONTRACT_DELETED','Deleted draft contract '+current.contractNumber+'.','warning'));}catch(error){handoffError(res,error);return;}
  } else {
    const db: any = getDatabase();
    db.contracts = (db.contracts || []).filter((item: any) => String(item.id) !== id);
    saveDatabase(db);
    await writeAuditLog({ action: 'CLIENT_CONTRACT_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Deleted draft contract ' + current.contractNumber + '.', severity: 'warning' });
  }
  res.json({ success: true, message: 'Draft contract removed.' });
});

function normalizeProjectResourceAllocations(value: unknown): Array<{
  memberId: string;
  memberName: string;
  allocationPercent: number;
  startDate: string;
  endDate: string;
}> | null {
  if (!Array.isArray(value) || value.length > 500) return null;
  const normalized: Array<{ memberId: string; memberName: string; allocationPercent: number; startDate: string; endDate: string }> = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
    const memberId = cleanText(item.memberId, 120);
    const memberName = cleanText(item.memberName, 160);
    const startDate = cleanText(item.startDate, 10);
    const endDate = cleanText(item.endDate, 10);
    const allocationPercent = normalizeNumber(item.allocationPercent, 1, 100);
    if (!memberId || !startDate || !endDate || !isValidDate(startDate) || !isValidDate(endDate)
      || endDate < startDate || allocationPercent === null) return null;
    const key = memberId.toLowerCase() + '|' + startDate + '|' + endDate;
    if (seen.has(key)) return null;
    seen.add(key);
    normalized.push({ memberId, memberName, allocationPercent, startDate, endDate });
  }
  return normalized;
}

// ----------------------------------------------------
// 6. PROJECTS MANAGEMENT
// ----------------------------------------------------

function deliveryError(res:Response,error:unknown){
 const code=error instanceof Error?error.message:'';const known=/^(DELIVERY_|PROJECT_|TASK_)[A-Z_]+$/.test(code);
 res.status(known?(code.includes('ACCESS_DENIED')||code.includes('INDEPENDENT_REVIEW')?403:409):503).json({success:false,code:known?code:'DELIVERY_UNAVAILABLE',error:known?code:'Delivery workflow is temporarily unavailable.'});
}
apiRouter.get('/projects/:id/delivery-reviews',requireAuth,requireAnyPermission('canManageProjects','canManageKanbanTasks'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery review source unavailable.'});return;}
 try{const result=await postgresProjectDeliveryRepository.list(req.params.id,await projectRecordScope(req.user!),makeAuditEntry(req,'DELIVERY_READ','Read project delivery records.'));res.json({success:true,...result,records:await withHistoryUsernames(result.records)});}catch(error){deliveryError(res,error);}
});
apiRouter.post('/projects/:id/delivery-reviews',requireAuth,requireAnyPermission('canManageProjects','canManageKanbanTasks'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery review source unavailable.'});return;}
 const b=req.body||{};
 try{const result=await postgresProjectDeliveryRepository.submit(req.params.id,{title:cleanText(b.title,200),requestId:cleanText(b.requestId,120),supersedesId:cleanText(b.supersedesId,120),milestoneId:cleanText(b.milestoneId,120),documentId:cleanText(b.documentId,120),storageVersion:Number(b.storageVersion),note:cleanText(b.note,2000)},await projectRecordScope(req.user!),makeAuditEntry(req,'DELIVERY_SUBMITTED','Recorded versioned delivery evidence.'));res.json({success:true,...result});}catch(error){deliveryError(res,error);}
});
apiRouter.post('/projects/:id/delivery-reviews/:deliveryId/transition',requireAuth,requirePermission('canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Portfolio review authority required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery review source unavailable.'});return;}
 const b=req.body||{};
 try{const result=await postgresProjectDeliveryRepository.transition(req.params.id,req.params.deliveryId,{action:b.action,version:Number(b.version),note:cleanText(b.note,2000),documentId:cleanText(b.documentId,120),storageVersion:Number(b.storageVersion),revisionOwnerId:cleanText(b.revisionOwnerId,120),revisionDueDate:cleanText(b.revisionDueDate,10)},makeAuditEntry(req,'DELIVERY_REVIEW_TRANSITION','Recorded delivery workflow decision.'));res.json({success:true,...result});}catch(error){deliveryError(res,error);}
});
apiRouter.post('/projects/:id/close-review',requireAuth,requirePermission('canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Portfolio review authority required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery review source unavailable.'});return;}
 try{res.json({success:true,...await postgresProjectDeliveryRepository.close(req.params.id,{note:cleanText(req.body?.note,2000),expectedUpdatedAt:cleanText(req.body?.expectedUpdatedAt,80)},makeAuditEntry(req,'PROJECT_CLOSURE_REVIEWED','Completed project after verified acceptance.'))});}catch(error){deliveryError(res,error);}
});
apiRouter.get('/projects', requireAuth, requireAnyPermission('canManageProjects', 'canManageKanbanTasks'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const scope=await projectRecordScope(req.user!);
  if (getDataSourceMode() === 'postgres') {
    res.json({ success: true, projects: filterProjectRecords(await postgresProjectRepository.list(),scope) });
    return;
  }
  const db = getDatabase();
  const globalTasks = Array.isArray(db.tasks) ? db.tasks : [];
  const projects = (Array.isArray(db.projects) ? db.projects : []).map((project: any) => ({
    ...project,
    tasks: mergeJsonProjectTasks(project, globalTasks),
  }));
  res.json({ success: true, projects:filterProjectRecords(projects,scope) });
});

function requireProjectDraftManagement(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Project portfolio authority required.'});return;}
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Draft source unavailable.'});return;}next();
}
function projectDraftError(res:Response,error:unknown){const code=error instanceof Error?error.message:'';res.status(code==='PROJECT_DRAFT_NOT_FOUND'?404:code.startsWith('PROJECT_')?409:503).json({success:false,error:code.startsWith('PROJECT_')?code:'Project draft source unavailable; review before retrying.'});}
apiRouter.get('/projects/drafts',requireAuth,requirePermission('canManageProjects'),requireProjectDraftManagement,async(req:AuthenticatedRequest,res)=>{
 res.json({success:true,drafts:await listProjectCreationDrafts(req.user!.id)});
});
apiRouter.put('/projects/drafts/:id',requireAuth,requirePermission('canManageProjects'),requireProjectDraftManagement,async(req:AuthenticatedRequest,res)=>{
 try{const draft=await saveProjectCreationDraft(req.params.id,req.user!.id,Number(req.body?.version),req.body?.payload,makeAuditEntry(req,'PROJECT_DRAFT_SAVED','Saved versioned planning draft.'));res.json({success:true,draft});}catch(error){projectDraftError(res,error);}
});
apiRouter.post('/projects/drafts/:id/submit',requireAuth,requirePermission('canManageProjects'),requireProjectDraftManagement,async(req:AuthenticatedRequest,res)=>{
 try{const outcome=await postgresProjectRepository.submitCreationDraft(req.params.id,req.user!.id,Number(req.body?.version),makeAuditEntry(req,'PROJECT_DRAFT_SUBMITTED','Submitted guided project creation.'));res.status(outcome.replayed?200:201).json({success:true,...outcome});}catch(error){projectDraftError(res,error);}
});
apiRouter.post('/projects', requireAuth, requirePermission('canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Project portfolio authority required.'});return;}
  const projectData = req.body || {};
  if(getDataSourceMode()==='postgres'&&['startDate','targetEndDate'].some(key=>projectData[key]!==undefined&&projectData[key]!==''&&!isValidDate(projectData[key]))){res.status(400).json({success:false,error:'Invalid project date.'});return;}
  const progressPercent = Math.min(100, Math.max(0, Number(projectData.progressPercent) || 0));
  const budget = Number(projectData.budget);
  if (!Number.isFinite(budget) || budget < 0 || budget > 100_000_000_000) {
    res.status(400).json({ success: false, error: 'Project budget must be a valid non-negative amount.' });
    return;
  }
  const now = new Date().toISOString();
  const newProject = {
    id: `proj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name: cleanText(projectData.name || projectData.title, 200),
    title: cleanText(projectData.title || projectData.name, 200),
    client: cleanText(projectData.client || projectData.clientCompany, 200),
    clientId: cleanText(projectData.clientId, 100) || undefined,
    clientName: cleanText(projectData.clientName, 160),
    clientCompany: cleanText(projectData.clientCompany || projectData.client, 200),
    clientEmail: cleanText(projectData.clientEmail, 254).toLowerCase(),
    crmLeadId: cleanText(projectData.crmLeadId, 100),
    serviceCategory: cleanText(projectData.serviceCategory, 120),
    status: ['planning','in_progress','review','completed','on_hold'].includes(String(projectData.status)) ? String(projectData.status) : 'planning',
    health: recordedProjectHealth(projectData.health),
    budget,
    progressPercent,
    startDate: normalizeDate(projectData.startDate, now.slice(0,10)),
    targetEndDate: normalizeDate(projectData.targetEndDate, new Date(Date.now() + 30*24*60*60*1000).toISOString().slice(0,10)),
    teamLead: cleanText(projectData.teamLead, 160),
    teamMembers: Array.isArray(projectData.teamMembers) ? projectData.teamMembers.slice(0,50).map((v: unknown) => cleanText(v,160)) : [],
    techStack: Array.isArray(projectData.techStack) ? projectData.techStack.slice(0,50).map((v: unknown) => cleanText(v,120)) : [],
    milestones: Array.isArray(projectData.milestones) ? projectData.milestones.slice(0,50) : [],
    tasks: Array.isArray(projectData.tasks) ? projectData.tasks.slice(0,200) : [],
    repositoryUrl: cleanOptionalUrl(projectData.repositoryUrl),
    figmaUrl: cleanOptionalUrl(projectData.figmaUrl),
    liveStagingUrl: cleanOptionalUrl(projectData.liveStagingUrl),
    notes: cleanText(projectData.notes, 3000),
    createdAt: now,
    updatedAt: now
  };

  const jsonProjectDb = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  if (newProject.clientId && jsonProjectDb && !(jsonProjectDb.clients || []).some((client: any) => String(client.id) === String(newProject.clientId))) {
    res.status(404).json({ success: false, error: 'Client not found.' });
    return;
  }
  if (jsonProjectDb) {
    const taskIds = new Set<string>();
    for (const task of newProject.tasks as any[]) {
      const taskId = String(task?.id || '');
      if (!taskId || taskIds.has(taskId)) {
        res.status(400).json({ success: false, error: 'Project tasks require unique IDs.' });
        return;
      }
      taskIds.add(taskId);
      if (!['todo','in_progress','review','done'].includes(String(task?.status || 'todo'))) {
        res.status(400).json({ success: false, error: 'Invalid task status.' });
        return;
      }
      if (!validTaskPriority(String(task?.priority || 'medium'))) {
        res.status(400).json({ success: false, error: 'Invalid task priority.' });
        return;
      }
    }
  }

  if (newProject.tasks.length > 0 && !isMasterAdministrator(req.user) && !req.user!.permissions?.canManageKanbanTasks) {
    res.status(403).json({ success: false, error: 'Task mutations require task-management permission.' });
    return;
  }
  if (getDataSourceMode() === 'postgres') {
    try {
      const project = await postgresProjectRepository.create({...newProject,executionPlanVersion:1,teamLeadUserId:cleanText(projectData.teamLeadUserId,120)||undefined,resourceAllocations:projectData.resourceAllocations||[]} as any, makeAuditEntry(req, 'PROJECT_CREATED', `Created project "${newProject.name}".`, 'info'));
      res.json({ success: true, project });
    }catch(error){const code=error instanceof Error?error.message:'';res.status(/^(PROJECT_|TASK_)/.test(code)?409:503).json({success:false,error:/^(PROJECT_|TASK_)/.test(code)?code:'Project creation could not be confirmed.'});}
    return;
  }
  const db = getDatabase();
  db.projects.unshift(newProject);
  saveDatabase(db);
  recordAuditLog({
    action: 'PROJECT_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created project "${newProject.name}".`,
    severity: 'info'
  });
  res.json({ success: true, project: newProject });
});

apiRouter.put('/projects/:id', requireAuth, requirePermission('canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  const scope=await projectRecordScope(req.user!);
  try{assertContributorProjectPatch(updates,scope);}catch{res.status(403).json({success:false,error:'Project financial and planning fields are restricted.'});return;}
  if (getDataSourceMode() === 'postgres') {
    const existingProject = await postgresProjectRepository.findById(id);
    if (!existingProject || (!scope.all&&!isProjectMember(existingProject,scope))) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
    const patch = pickFields(updates, ['title','name','client','clientId','clientName','clientCompany','clientEmail','serviceCategory','status','health','budget','progressPercent','startDate','targetEndDate','teamLead','teamMembers','teamLeadUserId','resourceAllocations','techStack','repositoryUrl','figmaUrl','liveStagingUrl','notes','tasks','milestones','crmLeadId','updatedAt']);
    if (patch.resourceAllocations !== undefined) {
      const allocations = normalizeProjectResourceAllocations(patch.resourceAllocations);
      if (!allocations) { res.status(400).json({ success: false, error: 'Resource plans require a member, valid start/end dates, and allocation from 1% to 100%.' }); return; }
      patch.resourceAllocations = allocations;
    }
    if (patch.clientEmail !== undefined) {
      patch.clientEmail = cleanText(patch.clientEmail, 254).toLowerCase();
      if (patch.clientEmail && !isValidEmail(patch.clientEmail)) { res.status(400).json({ success: false, error: 'Invalid project client email address.' }); return; }
    }
    if (patch.status !== undefined && !['planning','in_progress','review','completed','on_hold'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid project status.' }); return; }
    if (patch.health !== undefined && !['Good','At Risk','Delayed','Blocked'].includes(String(patch.health))) { res.status(400).json({ success: false, error: 'Invalid project health state.' }); return; }
    if (patch.budget !== undefined) {
      const numeric = normalizeNumber(patch.budget, 0, MAX_MONEY);
      if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid project budget.' }); return; }
      patch.budget = numeric;
    }
    if (patch.progressPercent !== undefined) {
      const progress = normalizeNumber(patch.progressPercent, 0, 100);
      if (progress === null) { res.status(400).json({ success: false, error: 'Invalid project progress.' }); return; }
      patch.progressPercent = progress;
    }
    for (const key of ['startDate','targetEndDate'] as const) {
      if (patch[key] !== undefined && !isValidDate(patch[key])) { res.status(400).json({ success: false, error: `Invalid project date for ${key}.` }); return; }
    }
    for (const key of ['repositoryUrl','figmaUrl','liveStagingUrl'] as const) {
      if (patch[key] !== undefined) patch[key] = cleanOptionalUrl(patch[key]);
    }
    if (patch.teamMembers !== undefined) patch.teamMembers = normalizeStringArray(patch.teamMembers, 50, 160);
    if (patch.techStack !== undefined) patch.techStack = normalizeStringArray(patch.techStack, 50, 120);
    if (patch.tasks !== undefined) {
      patch.tasks = Array.isArray(patch.tasks) ? patch.tasks.slice(0, 200) : [];
      if (!isMasterAdministrator(req.user) && !req.user!.permissions?.canManageKanbanTasks) {
        if (taskMutationFingerprint(existingProject.tasks) !== taskMutationFingerprint(patch.tasks)) {
          res.status(403).json({ success: false, error: 'Task mutations require task-management permission.' });
          return;
        }
        delete (patch as any).tasks;
      }
    }
    if (patch.milestones !== undefined) patch.milestones = Array.isArray(patch.milestones) ? patch.milestones.slice(0, 50) : [];
    try {
      const project = await postgresProjectRepository.update(id, patch as any, makeAuditEntry(req, 'PROJECT_UPDATED', `Updated project ${id}.`),scope);
      if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
      res.json({ success: true, project:scopedProjectRecord(project,scope) });
    } catch (error) {
      if (error instanceof ProjectConcurrencyError) { res.status(409).json({ success: false, error: error.message, code: 'PROJECT_CONFLICT' }); return; }
      if (error instanceof Error && error.message === 'TASK_HAS_TIME_LOGS') { res.status(409).json({ success: false, error: 'A task with time logs cannot be removed from the project.', code: 'TASK_HAS_TIME_LOGS' }); return; }
      if (error instanceof Error && ['DUPLICATE_TASK_ID','INVALID_TASK_STATUS','INVALID_TASK_PRIORITY','TASK_ID_REQUIRED','ASSIGNEE_NOT_FOUND'].includes(error.message)) {
        res.status(400).json({ success: false, error: error.message });
        return;
      }
      if(error instanceof Error&&/^(PROJECT_|TASK_)[A-Z_]+$/.test(error.message)){res.status(error.message.includes('SCOPE_DENIED')?403:409).json({success:false,error:error.message,code:error.message});return;}
      throw error;
    }
    return;
  }
  const db = getDatabase();
  const idx = db.projects.findIndex(p => p.id === id);
  if (idx === -1 || (!scope.all&&!isProjectMember(db.projects[idx],scope))) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
  const patch = pickFields(updates || {}, ['title', 'name', 'client', 'clientId', 'clientName', 'clientCompany', 'clientEmail', 'serviceCategory', 'status', 'health', 'budget', 'progressPercent', 'startDate', 'targetEndDate', 'teamLead', 'teamMembers', 'resourceAllocations', 'techStack', 'repositoryUrl', 'figmaUrl', 'liveStagingUrl', 'notes', 'tasks']);
    if (patch.resourceAllocations !== undefined) {
      const allocations = normalizeProjectResourceAllocations(patch.resourceAllocations);
      if (!allocations) { res.status(400).json({ success: false, error: 'Resource plans require a member, valid start/end dates, and allocation from 1% to 100%.' }); return; }
      patch.resourceAllocations = allocations;
    }
  if (patch.clientId !== undefined && patch.clientId && !(db.clients || []).some((client: any) => String(client.id) === String(patch.clientId))) {
    res.status(404).json({ success: false, error: 'Client not found.' });
    return;
  }
  if (patch.clientId !== undefined && String(patch.clientId || '') !== String(db.projects[idx].clientId || '')) {
    const linkedBusiness = (db.proposals || []).some((item: any) => String(item.projectId || '') === id)
      || (db.invoices || []).some((item: any) => String(item.projectId || '') === id);
    if (linkedBusiness) {
      res.status(409).json({ success: false, error: 'Project client cannot be changed after proposal or invoice linkage.' });
      return;
    }
  }
  for (const key of ['title','name','client','clientName','clientCompany','serviceCategory','teamLead','notes'] as const) {
    if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 200);
  }
  if (patch.clientEmail !== undefined) { patch.clientEmail = cleanText(patch.clientEmail, 254).toLowerCase(); if (patch.clientEmail && !isValidEmail(patch.clientEmail)) { res.status(400).json({ success: false, error: 'Invalid project client email address.' }); return; } }
  if (patch.status !== undefined && !['planning','in_progress','review','completed','on_hold'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid project status.' }); return; }
  if (patch.health !== undefined && !['Good','At Risk','Delayed','Blocked'].includes(String(patch.health))) { res.status(400).json({ success: false, error: 'Invalid project health state.' }); return; }
  if (patch.budget !== undefined) { const numeric = normalizeNumber(patch.budget, 0, MAX_MONEY); if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid project budget.' }); return; } patch.budget = numeric; }
  if (patch.progressPercent !== undefined) { const progress = normalizeNumber(patch.progressPercent, 0, 100); if (progress === null) { res.status(400).json({ success: false, error: 'Invalid project progress.' }); return; } patch.progressPercent = progress; }
  for (const key of ['startDate','targetEndDate'] as const) { if (patch[key] !== undefined && !isValidDate(patch[key])) { res.status(400).json({ success: false, error: `Invalid project date for ${key}.` }); return; } }
  for (const key of ['repositoryUrl','figmaUrl','liveStagingUrl'] as const) if (patch[key] !== undefined) patch[key] = cleanOptionalUrl(patch[key]);
  if (patch.teamMembers !== undefined) patch.teamMembers = normalizeStringArray(patch.teamMembers, 50, 160);
  if (patch.techStack !== undefined) patch.techStack = normalizeStringArray(patch.techStack, 50, 120);
  if (patch.tasks !== undefined) {
    const nextTasks: any[] = Array.isArray(patch.tasks) ? patch.tasks.slice(0, 200) : [];
    patch.tasks = nextTasks;
    const previousTasksById = new Map<string, any>();
    (Array.isArray(db.projects[idx].tasks) ? db.projects[idx].tasks : []).forEach((task: any) => {
      const taskId = String(task?.id || '');
      if (taskId) previousTasksById.set(taskId, task);
    });
    (Array.isArray(db.tasks) ? db.tasks : []).filter((task: any) => String(task?.projectId || '') === id).forEach((task: any) => {
      const taskId = String(task?.id || '');
      if (taskId) previousTasksById.set(taskId, { ...previousTasksById.get(taskId), ...task });
    });
    const previousTasks = Array.from(previousTasksById.values());
    const nextTaskIds = new Set(nextTasks.map((task: any) => String(task?.id || '')));
    const removedTaskIds = previousTasks.map((task: any) => String(task?.id || '')).filter(taskId => taskId && !nextTaskIds.has(taskId));
    if (removedTaskIds.some(taskId => (db.timeLogs || []).some((log: any) => String(log.taskId || '') === taskId))) {
      res.status(409).json({ success: false, error: 'A task with time logs cannot be removed from the project.' });
      return;
    }
    for (const task of nextTasks) {
      if (!['todo','in_progress','review','done'].includes(String(task?.status || 'todo'))) {
        res.status(400).json({ success: false, error: 'Invalid task status.' });
        return;
      }
      if (!validTaskPriority(String(task?.priority || 'medium'))) {
        res.status(400).json({ success: false, error: 'Invalid task priority.' });
        return;
      }
    }
    if (!isMasterAdministrator(req.user) && !req.user!.permissions?.canManageKanbanTasks) {
      if (taskMutationFingerprint(db.projects[idx].tasks) !== taskMutationFingerprint(nextTasks)) {
        res.status(403).json({ success: false, error: 'Task mutations require task-management permission.' });
        return;
      }
      delete (patch as any).tasks;
    }
  }
  db.projects[idx] = { ...db.projects[idx], ...patch, updatedAt: new Date().toISOString() };
  if (Array.isArray(patch.tasks)) {
    if (!Array.isArray(db.tasks)) db.tasks = [];
    const currentProject = db.projects[idx];
    const projectTasks: any[] = Array.isArray(currentProject.tasks) ? currentProject.tasks : [];
    const nextTaskIds = new Set(projectTasks.map((task: any) => String(task?.id || '')));
    db.tasks = db.tasks.filter((task: any) =>
      String(task?.projectId || '') !== id || nextTaskIds.has(String(task?.id || ''))
    );
    projectTasks.forEach((task: any) => {
      const taskId = String(task?.id || '');
      if (!taskId) return;
      const existingIndex = db.tasks.findIndex((record: any) => String(record?.id || '') === taskId);
      const existing = existingIndex >= 0 ? db.tasks[existingIndex] : {};
      const assignedTo = String(task?.assignedTo || task?.assignee || existing?.assignee || '');
      const linkedTask = {
        ...existing,
        ...task,
        id: taskId,
        projectId: id,
        projectName: String(task?.projectName || currentProject.name || currentProject.title || ''),
        clientName: String(task?.clientName || currentProject.clientCompany || currentProject.clientName || ''),
        assignee: assignedTo,
        assignedTo,
        updatedAt: new Date().toISOString(),
      };
      if (existingIndex >= 0) db.tasks[existingIndex] = linkedTask;
      else db.tasks.unshift(linkedTask);
    });
  }
  saveDatabase(db);
  recordAuditLog({ action: 'PROJECT_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated project ${id}.`, severity: 'info' });
  res.json({ success: true, project: scopedProjectRecord(db.projects[idx],scope) });
});

apiRouter.delete('/projects/:id', requireAuth, requirePermission('canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Project portfolio authority required.'});return;}
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const project = await postgresProjectRepository.findById(id);
    if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
    let deleted:boolean;
    try { deleted=await postgresProjectRepository.delete(id, makeAuditEntry(req, 'PROJECT_DELETED', `Deleted project "${project.name}".`, 'warning')); } catch(error) { if(error instanceof Error&&['PROJECT_HAS_BUSINESS_RECORDS','PROJECT_REVIEW_LOCKED'].includes(error.message)){res.status(409).json({success:false,error:'Project has business or review records and cannot be deleted.'});return;} throw error; }
    if (!deleted) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
    res.json({ success: true, message: 'Project removed.' });
    return;
  }
  const db = getDatabase();
  const project = db.projects.find((item: any) => item.id === id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
  db.projects = db.projects.filter(p => p.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'PROJECT_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted project "${project.name || project.title || id}".`, severity: 'warning' });
  res.json({ success: true, message: 'Project removed.' });
});

const slugifyFinanceRecord = (value: unknown): string => {
  const normalized = String(value ?? '')
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'finance-record';
};

// ----------------------------------------------------
// 6. FINANCE, INVOICING & PAYMENTS (Server-Authoritative Calculations)
// ----------------------------------------------------

apiRouter.get('/finance/invoices', requireAuth, requirePermission('canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const invoices = getDataSourceMode() === 'postgres' ? await postgresInvoiceRepository.list() : getDatabase().invoices;
  res.json({ success: true, invoices });
});

function normalizeInvoiceItems(value: unknown): Array<{ id: string; description: string; quantity: number; unitPrice: number; amount: number }> {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).map((item: any) => {
    const quantity = Number(item?.quantity);
    const unitPrice = Number(item?.unitPrice);
    return {
      id: String(item?.id || `line_${crypto.randomBytes(4).toString('hex')}`).slice(0, 80),
      description: String(item?.description || '').trim().slice(0, 500),
      quantity: Number.isFinite(quantity) ? Math.min(100000, Math.max(0, quantity)) : 0,
      unitPrice: Number.isFinite(unitPrice) ? Math.min(10_000_000_000, Math.max(0, unitPrice)) : 0,
      amount: 0
    };
  }).filter(item => item.description && item.quantity > 0 && item.unitPrice >= 0).map(item => ({
    ...item,
    amount: Math.round(item.quantity * item.unitPrice * 100) / 100
  }));
}

function normalizeDate(value: unknown, fallback: string): string {
  const candidate = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
    const parsed = new Date(`${candidate}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === candidate) return candidate;
  }
  return fallback;
}

const INVOICE_STATUSES = new Set(['draft', 'sent', 'overdue']);
const INVOICE_UPDATE_STATUSES = new Set(['draft', 'sent', 'overdue', 'partially_paid', 'paid']);
const PAYMENT_METHODS = new Set(['bank_transfer', 'credit_card', 'cash', 'other']);

function taskMutationFingerprint(value: unknown): string {
  const tasks = Array.isArray(value) ? value : [];
  return JSON.stringify(tasks.map((task: any) => ({
    id: String(task?.id || ''),
    title: String(task?.title || ''),
    description: String(task?.description || ''),
    status: String(task?.status || ''),
    priority: String(task?.priority || 'medium'),
    assignedTo: String(task?.assignedTo ?? task?.assignee ?? ''),
    dueDate: String(task?.dueDate || ''),
    estimatedHours: Number(task?.estimatedHours || 0),
    actualHours: Number(task?.actualHours || 0),
    tags: Array.isArray(task?.tags) ? task.tags.map((v: unknown) => String(v)) : [],
    subtasks: Array.isArray(task?.subtasks)
      ? task.subtasks.map((subtask: any) => ({
          id: String(subtask?.id || ''),
          title: String(subtask?.title || ''),
          completed: Boolean(subtask?.completed)
        }))
      : []
  })).sort((a, b) => a.id.localeCompare(b.id)));
}

function buildInvoiceFinancials(items: ReturnType<typeof normalizeInvoiceItems>, taxPercent: number, discountPercent: number) {
  const subtotal = Math.round(items.reduce((sum, item) => sum + item.amount, 0) * 100) / 100;
  const discountAmount = Math.round(subtotal * (discountPercent / 100) * 100) / 100;
  const taxableSubtotal = Math.round(Math.max(0, subtotal - discountAmount) * 100) / 100;
  const taxAmount = Math.round(taxableSubtotal * (taxPercent / 100) * 100) / 100;
  const total = Math.round((taxableSubtotal + taxAmount) * 100) / 100;
  return { subtotal, discountAmount, taxableSubtotal, taxAmount, total };
}


function financeInputDraftError(res:Response,error:unknown){const code=error instanceof Error?error.message:'';res.status(code==='FINANCE_INPUT_DRAFT_NOT_FOUND'?404:code.startsWith('FINANCE_INPUT_DRAFT_')?409:503).json({success:false,error:code.startsWith('FINANCE_INPUT_DRAFT_')?code:'Unsubmitted Finance input unavailable.'});}
apiRouter.get('/finance/input-drafts',requireAuth,requirePermission('canManageInvoices'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Finance draft source unavailable.'});return;}
 try{res.json({success:true,drafts:await listFinanceInputDrafts(req.user!.id,cleanText(req.query.kind,80))});}catch(error){financeInputDraftError(res,error);}
});
apiRouter.put('/finance/input-drafts/:id',requireAuth,requirePermission('canManageInvoices'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Finance draft source unavailable.'});return;}
 try{const draft=await saveFinanceInputDraft({id:req.params.id,version:Number(req.body?.version),ownerId:req.user!.id,kind:cleanText(req.body?.kind,80)},req.body?.payload,makeAuditEntry(req,'FINANCE_INPUT_DRAFT_SAVED','Saved unsubmitted financial input.'));res.json({success:true,draft});}catch(error){financeInputDraftError(res,error);}
});
apiRouter.post('/finance/invoices', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  let input=req.body||{},draft:FinanceInputBinding|undefined;
  if(input.financeDraft){if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Finance draft source unavailable.'});return;}try{const staged=await loadFinanceInputSubmission(input.financeDraft,req.user!.id,'invoice');if(staged){input={...staged.payload,status:'draft'};draft=staged.binding;}}catch(error){financeInputDraftError(res,error);return;}}
  if((input.issueDate!==undefined&&!validFinanceDay(input.issueDate))||(input.dueDate!==undefined&&!validFinanceDay(input.dueDate))){res.status(400).json({success:false,error:'Valid invoice issue and due dates are required.'});return;}
  const items = normalizeInvoiceItems(input.items);
  if (items.length === 0) {
    res.status(400).json({ success: false, error: 'At least one valid invoice line item is required.' });
    return;
  }

  const taxPercent = explicitTaxPercent(input.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this invoice.'});return;}
  const discountPercent = Number.isFinite(Number(input.discountPercent)) ? Math.min(100, Math.max(0, Number(input.discountPercent))) : 0;
  const { subtotal, discountAmount, taxableSubtotal, taxAmount, total } = buildInvoiceFinancials(items, taxPercent, discountPercent);

  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const requestedNumber = String(input.invoiceNumber || '').trim();
  const invoiceNumber = requestedNumber && /^[A-Za-z0-9._/-]{1,80}$/.test(requestedNumber)
    ? requestedNumber
    : `INV-KAPI-${new Date().getFullYear()}-${crypto.randomInt(1000, 10000)}`;

  if (db?.invoices?.some((invoice: any) => invoice.invoiceNumber === invoiceNumber)) {
    res.status(409).json({ success: false, error: 'Invoice number already exists.' });
    return;
  }

  const issueDate = normalizeDate(input.issueDate, new Date().toISOString().slice(0, 10));
  const dueDate = normalizeDate(input.dueDate, new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const requestedStatus = String(input.status || 'draft');
  const status = INVOICE_STATUSES.has(requestedStatus) ? requestedStatus : 'draft';
  let resolvedClientId = String(input.clientId || '').slice(0, 100) || '';
  const requestedProjectId = String(input.projectId || '').slice(0, 100);
  if (getDataSourceMode() === 'json') {
    if (requestedProjectId) {
      const project = (db?.projects || []).find((item: any) => String(item.id) === requestedProjectId);
      if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
      const projectClientId = String(project.clientId || '').trim();
      if (resolvedClientId && projectClientId && resolvedClientId !== projectClientId) {
        res.status(409).json({ success: false, error: 'Project does not belong to the selected client.' }); return;
      }
      if (!resolvedClientId && projectClientId) resolvedClientId = projectClientId;
    }
    if (resolvedClientId && !(db?.clients || []).some((item: any) => String(item.id) === resolvedClientId)) {
      res.status(404).json({ success: false, error: 'Client not found.' }); return;
    }
  }
  const invoice = {
    id: `inv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    invoiceNumber,
    slug: slugifyFinanceRecord(input.slug || invoiceNumber || ('invoice-' + Date.now())),
    type: input.type === 'quotation' ? 'quotation' : 'invoice',
    clientName: String(input.clientName || 'Client').trim().slice(0, 160),
    clientCompany: String(input.clientCompany || '').trim().slice(0, 200),
    clientEmail: String(input.clientEmail || '').trim().toLowerCase().slice(0, 254),
    clientPhone: String(input.clientPhone || '').trim().slice(0, 40),
    projectId: String(input.projectId || '').slice(0, 100),
    leadId: String(input.leadId || '').slice(0, 100),
    items,
    subtotal,
    discountPercent,
    discountAmount,
    taxPercent,
    taxAmount,
    total,
    amountPaid: 0,
    balanceDue: total,
    payments: [],
    currency: input.currency === 'USD' ? 'USD' : 'IDR',
    status,
    issueDate,
    dueDate,
    notes: String(input.notes || '').trim().slice(0, 5000),
    paymentTerms: String(input.paymentTerms || '').trim().slice(0, 500),
    auditTrail: [{
      action: 'created',
      timestamp: new Date().toISOString(),
      user: req.user!.username
    }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  (invoice as any).clientId = resolvedClientId || undefined;
  if (getDataSourceMode() === 'postgres') {
    try {
      const saved = await postgresInvoiceRepository.create(invoice, makeAuditEntry(req, 'INVOICE_CREATED', `Created invoice ${invoice.invoiceNumber} for ${invoice.clientName} (Total: ${invoice.total}).`),draft);
      res.json({ success: true, invoice: saved }); return;
    } catch (error) {
      if(error instanceof Error&&error.message.startsWith('FINANCE_INPUT_DRAFT_')){financeInputDraftError(res,error);return;}
      const message = error instanceof Error ? error.message : 'Invoice could not be created.';
      res.status(message.includes('duplicate') ? 409 : 400).json({ success: false, error: message }); return;
    }
  }

  db!.invoices.unshift(invoice);
  saveDatabase(db!);

  recordAuditLog({
    action: 'INVOICE_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created invoice ${invoice.invoiceNumber} for ${invoice.clientName} (Total: ${invoice.total}).`,
    severity: 'info'
  });

  res.json({ success: true, invoice });
});

apiRouter.put('/finance/invoices/:id', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if((req.body?.issueDate!==undefined&&!validFinanceDay(req.body.issueDate))||(req.body?.dueDate!==undefined&&!validFinanceDay(req.body.dueDate))){res.status(400).json({success:false,error:'Valid invoice issue and due dates are required.'});return;}
  const { id } = req.params;
  const input = req.body || {};
  if (getDataSourceMode() === 'postgres') {
    const existing = await postgresInvoiceRepository.findById(req.params.id);
    if (!existing) { res.status(404).json({ success: false, error: 'Invoice not found.' }); return; }
    const items = input.items !== undefined ? normalizeInvoiceItems(input.items) : normalizeInvoiceItems(existing.items);
    if (items.length === 0) { res.status(400).json({ success: false, error: 'At least one valid invoice line item is required.' }); return; }
    const taxPercent = explicitTaxPercent(input.taxPercent !== undefined ? input.taxPercent : existing.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this invoice.'});return;}
    const discountPercent = input.discountPercent !== undefined ? Math.min(100, Math.max(0, Number(input.discountPercent) || 0)) : Number(existing.discountPercent) || 0;
    const financials = buildInvoiceFinancials(items, taxPercent, discountPercent);
    if (input.status !== undefined && !INVOICE_UPDATE_STATUSES.has(String(input.status))) {
      res.status(400).json({ success: false, error: 'Invalid invoice status.' });
      return;
    }
    const editableInvoiceFields = pickFields(input, ['type','clientId','projectId','leadId','currency','issueDate','dueDate','notes','paymentTerms','status']);
    const patch = {
      ...editableInvoiceFields, items, taxPercent, discountPercent, ...financials,
      clientId: input.clientId !== undefined ? String(input.clientId).slice(0,100) : existing.clientId,
      projectId: input.projectId !== undefined ? String(input.projectId).slice(0,100) : existing.projectId,
      currency: input.currency === 'USD' || input.currency === 'IDR' ? input.currency : existing.currency,
      issueDate: input.issueDate !== undefined ? normalizeDate(input.issueDate, existing.issueDate) : existing.issueDate,
      dueDate: input.dueDate !== undefined ? normalizeDate(input.dueDate, existing.dueDate) : existing.dueDate,
      notes: input.notes !== undefined ? String(input.notes).trim().slice(0,5000) : existing.notes,
      paymentTerms: input.paymentTerms !== undefined ? String(input.paymentTerms).trim().slice(0,500) : existing.paymentTerms,
      updatedAt: input.updatedAt
    };
    try {
      const saved = await postgresInvoiceRepository.update(req.params.id, patch, makeAuditEntry(req, 'INVOICE_UPDATED', `Updated invoice ${req.params.id}.`));
      if (!saved) { res.status(404).json({ success: false, error: 'Invoice not found.' }); return; }
      res.json({ success: true, invoice: saved }); return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invoice could not be updated.';
      res.status(message.includes('modified') || message.includes('Cancelled') || message.includes('PAID_INVOICE_LINKAGE_IMMUTABLE') || message.includes('PAID_INVOICE_TOTAL_IMMUTABLE') || message.includes('PAID_INVOICE_ITEMS_IMMUTABLE') || message.includes('PAID_INVOICE_FINANCIAL_FIELDS_IMMUTABLE') || ['INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED','ISSUED_INVOICE_IMMUTABLE','ISSUED_INVOICE_ITEMS_IMMUTABLE'].includes(message) ? 409 : 400).json({ success: false, error: message==='INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED' ? 'This invoice has a posted General Journal entry. Accounting fields are locked; create and approve a reversal or adjustment journal first.' : message }); return;
    }
  }

  const db = getDatabase();
  const idx = db.invoices.findIndex((invoice: any) => invoice.id === id);

  if (idx === -1) {
    res.status(404).json({ success: false, error: 'Invoice not found.' });
    return;
  }

  const existing = db.invoices[idx];
  if (existing.status === 'cancelled' && input.status !== 'cancelled') {
    res.status(409).json({ success: false, error: 'Cancelled invoices cannot be reopened.' });
    return;
  }

  const items = input.items !== undefined ? normalizeInvoiceItems(input.items) : normalizeInvoiceItems(existing.items);
  if (items.length === 0) {
    res.status(400).json({ success: false, error: 'At least one valid invoice line item is required.' });
    return;
  }

  const requestedClientId = input.clientId !== undefined ? String(input.clientId || '').slice(0, 100) : String(existing.clientId || '');
  const requestedProjectId = input.projectId !== undefined ? String(input.projectId || '').slice(0, 100) : String(existing.projectId || '');
  const linkedProject = requestedProjectId ? (db.projects || []).find((item: any) => String(item.id) === requestedProjectId) : null;
  if (requestedProjectId && !linkedProject) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
  const linkedProjectClientId = String(linkedProject?.clientId || '').trim();
  if (requestedClientId && !(db.clients || []).some((item: any) => String(item.id) === requestedClientId)) {
    res.status(404).json({ success: false, error: 'Client not found.' }); return;
  }
  if (requestedClientId && linkedProjectClientId && requestedClientId !== linkedProjectClientId) {
    res.status(409).json({ success: false, error: 'Project does not belong to the selected client.' }); return;
  }
  const taxPercent = explicitTaxPercent(input.taxPercent !== undefined ? input.taxPercent : existing.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this invoice.'});return;}
  const discountPercent = input.discountPercent !== undefined ? Math.min(100, Math.max(0, Number(input.discountPercent) || 0)) : Number(existing.discountPercent) || 0;
  const { subtotal, discountAmount, taxableSubtotal, taxAmount, total } = buildInvoiceFinancials(items, taxPercent, discountPercent);

  const existingPayments = Array.isArray(existing.payments) ? existing.payments : [];
  const amountPaid = existingPayments.reduce((sum: number, payment: any) => sum + (Number(payment.amount) || 0), 0);
  if (total < amountPaid) {
    res.status(409).json({ success: false, error: 'Invoice total cannot be lower than payments already recorded.' });
    return;
  }

  const requestedStatus = String(input.status || existing.status);
  if (input.status !== undefined && !INVOICE_UPDATE_STATUSES.has(requestedStatus)) {
    res.status(400).json({ success: false, error: 'Invalid invoice status.' });
    return;
  }
  let status = INVOICE_STATUSES.has(requestedStatus) ? requestedStatus : existing.status;
  if (requestedStatus === 'paid' && !(amountPaid >= total && total > 0)) {
    res.status(409).json({ success: false, error: 'Invoice can only be marked paid after the remaining balance is fully settled.' });
    return;
  }
  if (requestedStatus === 'partially_paid' && !(amountPaid > 0 && amountPaid < total)) {
    res.status(409).json({ success: false, error: 'Invoice can only be partially paid when a payment has been recorded and a balance remains.' });
    return;
  }
  if (amountPaid >= total && total > 0) status = 'paid';
  else if (amountPaid > 0) status = 'partially_paid';

  db.invoices[idx] = {
    ...existing,
    invoiceNumber: existing.invoiceNumber,
    clientName: input.clientName !== undefined ? String(input.clientName).trim().slice(0, 160) : existing.clientName,
    clientCompany: input.clientCompany !== undefined ? String(input.clientCompany).trim().slice(0, 200) : existing.clientCompany,
    clientEmail: input.clientEmail !== undefined ? String(input.clientEmail).trim().toLowerCase().slice(0, 254) : existing.clientEmail,
    clientPhone: input.clientPhone !== undefined ? String(input.clientPhone).trim().slice(0, 40) : existing.clientPhone,
    projectId: input.projectId !== undefined ? requestedProjectId : existing.projectId,
    clientId: requestedClientId || undefined,
    leadId: input.leadId !== undefined ? String(input.leadId).slice(0, 100) : existing.leadId,
    items,
    subtotal,
    discountPercent,
    discountAmount,
    taxPercent,
    taxAmount,
    total,
    amountPaid,
    balanceDue: Math.max(0, total - amountPaid),
    payments: existingPayments,
    currency: input.currency === 'USD' || input.currency === 'IDR' ? input.currency : existing.currency || 'IDR',
    status,
    issueDate: input.issueDate !== undefined ? normalizeDate(input.issueDate, existing.issueDate) : existing.issueDate,
    dueDate: input.dueDate !== undefined ? normalizeDate(input.dueDate, existing.dueDate) : existing.dueDate,
    notes: input.notes !== undefined ? String(input.notes).trim().slice(0, 5000) : existing.notes,
    paymentTerms: input.paymentTerms !== undefined ? String(input.paymentTerms).trim().slice(0, 500) : existing.paymentTerms,
    auditTrail: [
      ...(Array.isArray(existing.auditTrail) ? existing.auditTrail : []),
      { action: 'updated', timestamp: new Date().toISOString(), user: req.user!.username }
    ],
    updatedAt: new Date().toISOString()
  };

  saveDatabase(db);

  recordAuditLog({
    action: 'INVOICE_UPDATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Updated invoice ${db.invoices[idx].invoiceNumber} (Status: ${status}).`,
    severity: 'info'
  });

  res.json({ success: true, invoice: db.invoices[idx] });
});

apiRouter.post('/finance/invoices/:id/reconcile-project', requireAuth, requirePermission('canManageInvoices'), async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Project reconciliation requires PostgreSQL.'});return;}
 try{const invoice=await postgresInvoiceRepository.reconcileProject(req.params.id,makeAuditEntry(req,'INVOICE_PROJECT_RECONCILED','Canonical invoice project linkage reconciled.'));if(!invoice){res.status(404).json({success:false,error:'Invoice not found.'});return;}res.json({success:true,invoice});}catch(e){const message=e instanceof Error?e.message:'Invoice reconciliation failed.';res.status(409).json({success:false,error:message});}
});
apiRouter.post('/finance/invoices/:id/pay', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const input = req.body || {};
  try{if(minorUnits(input.amount)<=0)throw Error();}catch{res.status(400).json({success:false,error:'Payment must be an exact positive amount with at most two decimals.'});return;}
  if(!validFinanceDay(input.date)||input.date>financeToday()||!String(input.reference||'').trim()||!PAYMENT_METHODS.has(String(input.method))){res.status(400).json({success:false,error:'Record the actual receipt date, payment method and transaction reference.'});return;}
  const payAmount = Number(input.amount);

  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    res.status(400).json({ success: false, error: 'Valid payment amount is required.' });
    return;
  }
  const requestedMethod = PAYMENT_METHODS.has(String(input.method)) ? String(input.method) : 'bank_transfer';
  const settlementAccountCode = String(input.settlementAccountCode || '').trim();
  if (requestedMethod === 'other' && !['1000','1010','1100','1200'].includes(settlementAccountCode)) {
    res.status(400).json({ success: false, error: 'An Other invoice receipt must specify the actual active cash, bank or clearing account.' });
    return;
  }

  if (getDataSourceMode() === 'postgres') {
    const invoice = await postgresInvoiceRepository.findById(req.params.id);
    if (!invoice) { res.status(404).json({ success: false, error: 'Invoice not found.' }); return; }
    const payAmount = Number(input.amount);
    if (!Number.isFinite(payAmount) || payAmount <= 0) { res.status(400).json({ success: false, error: 'Valid payment amount is required.' }); return; }
    const method = requestedMethod;
    const date = normalizeDate(input.date, new Date().toISOString().slice(0,10));
    const payment = { id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`, amount: Math.round(payAmount*100)/100, date, method, ...(method === 'other' ? { settlementAccountCode } : {}), reference: String(input.reference||'').trim().slice(0,160), notes: String(input.notes||'').trim().slice(0,1000), idempotencyKey: String(input.idempotencyKey || req.get('Idempotency-Key') || '').trim().slice(0,100), recordedBy: req.user!.name || req.user!.username, userId: req.user!.id };
    try {
      const saved = await postgresInvoiceRepository.recordPayment(req.params.id, payment, makeAuditEntry(req, 'PAYMENT_RECORDED', `Recorded payment of ${payment.amount} for invoice ${req.params.id}.`));
      if (!saved) { res.status(404).json({ success:false,error:'Invoice not found.' }); return; }
      const replayed = saved.__idempotentReplay === true;
      if (replayed) delete saved.__idempotentReplay;
      
      res.json({ success:true, invoice:saved, payment: replayed ? undefined : payment, replayed: replayed }); return;
    } catch(error) {
      const message=error instanceof Error?error.message:'Payment could not be recorded.';
      const conflict = message.includes('exceeds') || message.includes('Cancelled') || message === 'IDEMPOTENCY_KEY_REUSE_CONFLICT' || ['INVOICE_PAYMENT_LEDGER_INCONSISTENT','INVOICE_NOT_ISSUED','INVOICE_PAYMENT_REFERENCE_DUPLICATE'].includes(message) || (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505');
      res.status(conflict ? 409 : 400).json({success:false,error:message}); return;
    }
  }

  const db = getDatabase();
  const invoice = db.invoices.find((item: any) => item.id === id);
  if (!invoice) {
    res.status(404).json({ success: false, error: 'Invoice not found.' });
    return;
  }

  const method = requestedMethod;
  const date = normalizeDate(input.date, new Date().toISOString().slice(0, 10));
  const reference = String(input.reference || '').trim().slice(0, 160);
  const notes = String(input.notes || '').trim().slice(0, 1000);
  const idempotencyKey = String(input.idempotencyKey || req.get('Idempotency-Key') || '').trim().slice(0, 100);

  if (idempotencyKey) {
    const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
    const existingPayment = payments.find((payment: any) => String(payment.idempotencyKey || '') === idempotencyKey);
    if (existingPayment) {
      const samePayment = Math.round(Number(existingPayment.amount || 0) * 100) / 100 === Math.round(payAmount * 100) / 100
        && String(existingPayment.date || '') === date
        && String(existingPayment.method || '') === method
        && String(existingPayment.settlementAccountCode || '') === String(method === 'other' ? settlementAccountCode : '')
        && String(existingPayment.reference || '') === reference
        && String(existingPayment.notes || '') === notes;
      if (!samePayment) {
        res.status(409).json({ success: false, error: 'IDEMPOTENCY_KEY_REUSE_CONFLICT' });
        return;
      }
      res.json({ success: true, invoice, payment: existingPayment, replayed: true });
      return;
    }
  }

  if (invoice.status === 'cancelled') {
    res.status(409).json({ success: false, error: 'Cancelled invoices cannot receive payments.' });
    return;
  }

  const currentBalance = Math.max(0, Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0))));
  if (currentBalance <= 0) {
    res.status(409).json({ success: false, error: 'Invoice has no remaining balance.' });
    return;
  }

  if (payAmount > currentBalance) {
    res.status(400).json({ success: false, error: 'Payment exceeds the current invoice balance.' });
    return;
  }

  const paymentRecord = {
    id: `pay_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    amount: Math.round(payAmount * 100) / 100,
    date,
    method,
    ...(method === 'other' ? { settlementAccountCode } : {}),
    reference,
    recordedBy: req.user!.name || req.user!.username,
    notes,
    idempotencyKey
  };

  if (!Array.isArray(invoice.payments)) invoice.payments = [];
  invoice.payments.push(paymentRecord);

  const totalPaid = invoice.payments.reduce((sum: number, payment: any) => sum + (Number(payment.amount) || 0), 0);
  invoice.amountPaid = totalPaid;
  invoice.balanceDue = Math.max(0, Number(invoice.total || 0) - totalPaid);
  invoice.status = invoice.balanceDue <= 0 ? 'paid' : 'partially_paid';
  invoice.updatedAt = new Date().toISOString();
  invoice.auditTrail = [
    ...(Array.isArray(invoice.auditTrail) ? invoice.auditTrail : []),
    { action: 'payment_recorded', timestamp: new Date().toISOString(), user: req.user!.username, note: reference || notes }
  ];

  saveDatabase(db);

  recordAuditLog({
    action: 'PAYMENT_RECORDED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Recorded payment of ${payAmount} for invoice ${invoice.invoiceNumber}. New status: ${invoice.status}.`,
    severity: 'info'
  });

  res.json({ success: true, invoice, payment: paymentRecord });
});

apiRouter.delete('/finance/invoices/:id', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    try {
      const invoice = await postgresInvoiceRepository.cancel(req.params.id, req.user!.username, makeAuditEntry(req, 'INVOICE_CANCELLED', `Cancelled invoice ${req.params.id}.`, 'warning'));
      if (!invoice) { res.status(404).json({ success:false,error:'Invoice not found.' }); return; }
      res.json({success:true,message:'Invoice cancelled.',invoice}); return;
    } catch(error) {
      const message=error instanceof Error?error.message:'Invoice could not be cancelled.';
      res.status(['INVOICE_WITH_PAYMENTS_CANNOT_BE_CANCELLED','INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED'].includes(message)?409:400).json({success:false,error:message==='INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED'?'This invoice has a posted General Journal entry. Do not cancel it directly; create and approve a reversal or adjustment journal first.':message}); return;
    }
  }

  const db = getDatabase();
  const invoice = db.invoices.find((item: any) => item.id === id);
  if (!invoice) {
    res.status(404).json({ success: false, error: 'Invoice not found.' });
    return;
  }

  if (Array.isArray(invoice.payments) && invoice.payments.some((payment: any) => Number(payment.amount) > 0)) {
    res.status(409).json({ success: false, error: 'INVOICE_WITH_PAYMENTS_CANNOT_BE_CANCELLED' });
    return;
  }
  invoice.status = 'cancelled';
  invoice.updatedAt = new Date().toISOString();
  invoice.auditTrail = [
    ...(Array.isArray(invoice.auditTrail) ? invoice.auditTrail : []),
    { action: 'cancelled', timestamp: new Date().toISOString(), user: req.user!.username }
  ];
  saveDatabase(db);

  recordAuditLog({
    action: 'INVOICE_CANCELLED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Cancelled invoice ${invoice.invoiceNumber}.`,
    severity: 'warning'
  });

  res.json({ success: true, message: 'Invoice cancelled.', invoice });
});

// Expenses
apiRouter.get('/finance/expenses', requireAuth, requirePermission('canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const expenses = getDataSourceMode() === 'postgres'
      ? await postgresExpenseRepository.list()
      : getDatabase().expenses.filter((expense: any) => expense.status !== 'voided');
    const names=await resolveActorUsernames(expenses.map((expense:any)=>expense.recordedByUserId));
    res.json({ success: true, expenses:expenses.map((expense:any)=>({...expense,recordedByUsername:names.get(expense.recordedByUserId)||null})) });
  } catch (error) {
    console.error('[Expenses] Failed to load expenses:', safeErrorDiagnostic(error));
    res.status(503).json({ success: false, error: 'Expense data is temporarily unavailable.' });
  }
});

apiRouter.post('/finance/expenses', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  let exp=req.body||{},draft:FinanceInputBinding|undefined;
  if(exp.financeDraft){if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Finance draft source unavailable.'});return;}try{const staged=await loadFinanceInputSubmission(exp.financeDraft,req.user!.id,'expense');if(staged){exp=staged.payload;draft=staged.binding;}}catch(error){financeInputDraftError(res,error);return;}}
  const amount = Number(exp.amount);
  if(getDataSourceMode()==='postgres'){try{minorUnits(exp.amount);if(!validFinanceDay(exp.date)||exp.date>financeToday())throw Error('EXPENSE_DATE_INVALID');}catch(error){res.status(400).json({success:false,error:error instanceof Error?error.message:'Invalid expense'});return;}}
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
    res.status(400).json({ success: false, error: 'Expense amount must be a valid positive amount.' });
    return;
  }
  const date = normalizeDate(exp.date, new Date().toISOString().slice(0, 10));
  const currency = String(exp.currency || 'IDR').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    res.status(400).json({ success: false, error: 'Expense currency must be a valid ISO 4217 code.' });
    return;
  }

  let vendorPaymentMetadata: {
    vendorId: string; contractId: string; contractTitle: string; reference: string; notes: string;
  } | undefined;
  const rawVendorPayment = exp?.metadata?.vendorPayment ?? exp?.vendorPayment;
  if (rawVendorPayment !== undefined && rawVendorPayment !== null) {
    if (!rawVendorPayment || typeof rawVendorPayment !== 'object' || Array.isArray(rawVendorPayment)) {
      res.status(400).json({ success: false, error: 'Vendor payment metadata is invalid.' });
      return;
    }
    const vendorId = cleanText(rawVendorPayment.vendorId, 120);
    const contractId = cleanText(rawVendorPayment.contractId, 120);
    if (!vendorId || !contractId || cleanText(exp.category, 120) !== 'Salaries & Contractors') {
      res.status(400).json({ success: false, error: 'Vendor and contract are required for a vendor payment expense.' });
      return;
    }
    const vendor = getDataSourceMode() === 'postgres'
      ? await postgresVendorRepository.findById(vendorId)
      : (getDatabase().vendors || []).find((item: any) => String(item.id) === vendorId);
    if (!vendor) {
      res.status(404).json({ success: false, error: 'Vendor not found.' });
      return;
    }
    const contract = Array.isArray(vendor.contracts)
      ? vendor.contracts.find((item: any) => String(item.id) === contractId)
      : undefined;
    if (!contract || String(contract.currency || 'IDR').toUpperCase() !== currency) {
      res.status(409).json({ success: false, error: 'The selected vendor contract is unavailable for this currency.' });
      return;
    }
    vendorPaymentMetadata = {
      vendorId,
      contractId,
      contractTitle: cleanText(contract.title || 'Vendor contract', 240),
      reference: cleanText(rawVendorPayment.reference, 160),
      notes: cleanText(rawVendorPayment.notes, 500)
    };
  }

  const paymentStatus = cleanText(exp.paymentStatus || 'unpaid', 20).toLowerCase();
  const paidDate = cleanText(exp.paidDate, 10);
  const paymentMethod = cleanText(exp.paymentMethod || 'bank_transfer', 30).toLowerCase();
  const paymentAccountCode = cleanText(exp.paymentAccountCode, 4);
  if(getDataSourceMode()==='postgres'&&(paymentStatus!=='unpaid'||exp.paidDate||exp.payments?.length||exp.metadata?.payments?.length||exp.vendorBillId||exp.metadata?.vendorBillId)){res.status(409).json({success:false,error:'Record an unpaid expense for independent approval. Vendor bill payments belong in their own register.'});return;}
  if (!['unpaid', 'paid'].includes(paymentStatus)) {
    res.status(400).json({ success: false, error: 'Expense payment status must be unpaid or paid.' });
    return;
  }
  if (!['bank_transfer', 'credit_card', 'cash', 'other'].includes(paymentMethod)) {
    res.status(400).json({ success: false, error: 'Expense payment method is not supported.' });
    return;
  }
  if (paymentStatus === 'paid') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate) || Number.isNaN(new Date(paidDate + 'T00:00:00Z').getTime()) || new Date(paidDate + 'T00:00:00Z').toISOString().slice(0, 10) !== paidDate) {
      res.status(400).json({ success: false, error: 'A valid actual payment date is required for a paid expense.' });
      return;
    }
    if (paidDate > new Date().toISOString().slice(0, 10)) {
      res.status(400).json({ success: false, error: 'Actual expense payment date cannot be in the future.' });
      return;
    }
    if (paymentMethod !== 'credit_card' && !['1000', '1100', '1200'].includes(paymentAccountCode)) {
      res.status(400).json({ success: false, error: 'Select the actual bank, petty-cash, or emergency-fund account for this payment.' });
      return;
    }
  }
  const newExpenseId = `exp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const initialPaymentId = newExpenseId + '-payment';
  const newExpense = {
    id: newExpenseId,
    slug: slugifyFinanceRecord(exp.slug || ((exp.description || exp.category || 'expense') + '-' + (exp.date || ''))),
    type: ['OpEx', 'CapEx', 'Rentals'].includes(String(exp.type)) ? String(exp.type) : 'OpEx',
    category: cleanText(exp.category || 'General', 120),
    description: cleanText(exp.description, 500),
    amount: Math.round(amount * 100) / 100,
    currency,
    date,
    projectId: cleanText(exp.projectId, 100) || undefined,
    vendorId: vendorPaymentMetadata?.vendorId,
    vendorContractId: vendorPaymentMetadata?.contractId,
    paymentStatus,
    paidDate: paymentStatus === 'paid' ? paidDate : undefined,
    paymentMethod,
    paymentAccountCode: paymentStatus === 'paid' && paymentMethod !== 'credit_card' ? paymentAccountCode : undefined,
    payments: paymentStatus === 'paid' ? [{ id: initialPaymentId, amount: Math.round(amount * 100) / 100, date: paidDate, method: paymentMethod, paymentAccountCode: paymentMethod !== 'credit_card' ? paymentAccountCode : undefined, reference: cleanText(exp.paymentReference || exp.reference || '', 160), notes: cleanText(exp.paymentNotes || '', 500), recordedBy: req.user!.name || req.user!.username }] : [],
    evidenceReference: cleanText(exp.evidenceReference||exp.receiptUrl||vendorPaymentMetadata?.reference,500),
    metadata: {
      ...(String(exp.receiptUrl||'').startsWith('https://')?{receiptUrl:cleanText(exp.receiptUrl,1000)}:{}),
      ...(vendorPaymentMetadata ? { vendorPayment: vendorPaymentMetadata } : {}),
      paymentStatus,
      paidDate: paymentStatus === 'paid' ? paidDate : undefined,
      paymentMethod,
      paymentAccountCode: paymentStatus === 'paid' && paymentMethod !== 'credit_card' ? paymentAccountCode : undefined,
      payments: paymentStatus === 'paid' ? [{ id: initialPaymentId, amount: Math.round(amount * 100) / 100, date: paidDate, method: paymentMethod, paymentAccountCode: paymentMethod !== 'credit_card' ? paymentAccountCode : undefined, reference: cleanText(exp.paymentReference || exp.reference || '', 160), notes: cleanText(exp.paymentNotes || '', 500), recordedBy: req.user!.name || req.user!.username }] : [],
      requestFingerprint: undefined as string | undefined
    },
    recurringInterval: cleanText(exp.recurringInterval || 'none', 40),
    recordedBy: req.user!.name || req.user!.username,
    recordedByUserId: req.user!.id,
    idempotencyKey: cleanText(exp.idempotencyKey || req.get('Idempotency-Key'), 100) || undefined,
    createdAt: new Date().toISOString()
  };

  const buildExpenseIdempotencyFingerprint = (value: any): string => {
    const metadata = value?.metadata && typeof value.metadata === 'object' && !Array.isArray(value.metadata)
      ? value.metadata
      : {};
    const fingerprintData: Record<string, unknown> = {
      type: String(value?.type || 'OpEx'),
      category: String(value?.category || 'General'),
      description: String(value?.description || ''),
      amount: Math.round(Number(value?.amount || 0) * 100) / 100,
      currency: String(value?.currency || 'IDR'),
      date: String(value?.date || value?.expenseDate || '').slice(0, 10),
      projectId: value?.projectId ? String(value.projectId) : '',
      recurringInterval: String(value?.recurringInterval || 'none'),
      paymentStatus: String(metadata.paymentStatus || value?.paymentStatus || 'unpaid'),
      paidDate: String(metadata.paidDate || value?.paidDate || ''),
      paymentMethod: String(metadata.paymentMethod || value?.paymentMethod || 'bank_transfer'),
      paymentAccountCode: String(metadata.paymentAccountCode || value?.paymentAccountCode || '')
    };
    if (value?.vendorId || value?.vendorContractId) {
      fingerprintData.vendorId = String(value.vendorId || '');
      fingerprintData.vendorContractId = String(value.vendorContractId || '');
      const vendorPayment = metadata.vendorPayment;
      if (vendorPayment && typeof vendorPayment === 'object') {
        fingerprintData.vendorPaymentReference = String(vendorPayment.reference || '');
        fingerprintData.vendorPaymentNotes = String(vendorPayment.notes || '');
      }
    }
    return JSON.stringify(fingerprintData);
  };

  newExpense.metadata.requestFingerprint = buildExpenseIdempotencyFingerprint(newExpense);

  if (getDataSourceMode() === 'postgres') {
    try {
      const expense = await postgresExpenseRepository.create(newExpense, makeAuditEntry(req, 'EXPENSE_CREATED', `Created expense "${newExpense.description || newExpense.id}" (${newExpense.currency} ${newExpense.amount}).`),draft);
      const replayed = expense.__idempotentReplay === true;
      if (replayed) delete expense.__idempotentReplay;
      res.json({ success:true, expense, replayed });
    } catch (error) {
      if (error instanceof ExpenseProjectNotFoundError || (error instanceof Error && ['EXPENSE_IDEMPOTENCY_KEY_REUSE_CONFLICT', 'VENDOR_NOT_FOUND'].includes(error.message))) { res.status(409).json({ success:false,error:error.message }); return; }
      if(error instanceof Error&&error.message.startsWith('FINANCE_INPUT_DRAFT_')){financeInputDraftError(res,error);return;}
      const message = error instanceof Error ? error.message : 'Expense could not be created.';
      res.status(message.startsWith('FINANCE_PERIOD_CLOSED:') ? 409 : 400).json({ success:false,error:message });
    }
    return;
  }
  const db=getDatabase();
  const existingIdempotent=newExpense.idempotencyKey
    ? (db.expenses || []).find((expense:any)=>expense.recordedByUserId===newExpense.recordedByUserId&&expense.idempotencyKey===newExpense.idempotencyKey)
    : undefined;
  if(existingIdempotent){
    const existingMetadata = existingIdempotent.metadata && typeof existingIdempotent.metadata === 'object' && !Array.isArray(existingIdempotent.metadata)
      ? existingIdempotent.metadata
      : {};
    const storedFingerprint = String(existingMetadata.requestFingerprint || buildExpenseIdempotencyFingerprint(existingIdempotent));
    const requestedFingerprint = String(newExpense.metadata.requestFingerprint || buildExpenseIdempotencyFingerprint(newExpense));
    if(storedFingerprint !== requestedFingerprint){
      res.status(409).json({success:false,error:'EXPENSE_IDEMPOTENCY_KEY_REUSE_CONFLICT'});
      return;
    }
    res.json({success:true,expense:existingIdempotent,replayed:true});
    return;
  }
  db.expenses.unshift(newExpense); saveDatabase(db);
  recordAuditLog({ action:'EXPENSE_CREATED', actor:req.user!.username, actorRole:req.user!.role, ip:req.ip, userAgent:req.headers['user-agent'] as string, details:`Created expense "${newExpense.description || newExpense.id}" (${newExpense.currency} ${newExpense.amount}).`, severity:'info' });
  res.json({success:true,expense:newExpense});
});

// Only the provisioned CEO may read or decide the actual Finance review queue.
apiRouter.get('/finance/approval-center',requireAuth,requireFinanceApprovalOwner,async(req:AuthenticatedRequest,res)=>{
 if(!ensureFinanceWorkbookPostgres(res))return;
 try{res.json({success:true,...await listFinanceReviewCenter(req.user!.id)});}catch(error){console.error('[Finance Review]',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Approval source unavailable.'});}
});
apiRouter.post('/finance/approval-center/decision',requireAuth,requireFinanceApprovalOwner,async(req:AuthenticatedRequest,res)=>{
 if(!ensureFinanceWorkbookPostgres(res))return;
 const kind=String(req.body?.kind||'') as ReviewKind,id=cleanText(req.body?.id,160),version=Number(req.body?.version),action=req.body?.action,reason=cleanText(req.body?.reason,500);
 if(!FINANCE_REVIEW_KINDS.includes(kind)||!id||!Number.isInteger(version)||version<1||!['approve','reject'].includes(action)||!reason){res.status(400).json({success:false,error:'Record, current version, decision and reason are required.'});return;}
 try{
  if(kind==='quotation'){const result=await postgresProposalRepository.transition(id,{action:action==='approve'?'approve':'return',version,reference:reason},makeAuditEntry(req,'QUOTATION_OWNER_REVIEW','Recorded owner review of quotation '+id+'.','warning'));res.json({success:true,result});return;}
  if(kind==='vendor-agreement'){const result=await postgresVendorEngagements.agreementAction(id,{action:action==='approve'?'approve':'return',version,reason},makeAuditEntry(req,'VENDOR_AGREEMENT_OWNER_REVIEW','Recorded owner review of restricted vendor agreement.','warning'));res.json({success:true,result});return;}
  if(action==='reject'){const result=await returnFinanceReview(kind,id,version,req.user!.id,reason,makeAuditEntry(req,'FINANCE_REVIEW_RETURNED','Returned '+kind+' '+id+' version '+version+' for correction.','warning'));res.json({success:true,result});return;}
  const audit=makeAuditEntry(req,'FINANCE_REVIEW_APPROVED','Approved '+kind+' '+id+' version '+version+'. Reason: '+reason,'warning');
  if(kind==='expense'){const result=await postgresExpenseRepository.approve(id,req.user!.id,version,cleanText(req.body?.evidenceReference,500),audit);res.json({success:true,result});return;}
  const result=await postgresFinanceWorkbookRepository.approve(kind,id,financeWorkbookActor(req),audit,reason,version);res.json({success:true,result});
 }catch(error){
  if(error instanceof FinanceReviewConflict||error instanceof ExpenseImmutableError||error instanceof ExpenseVersionConflictError){res.status(409).json({success:false,error:error.message});return;}
  if(error instanceof ExpenseNotFoundError){res.status(404).json({success:false,error:error.message});return;}
  if(kind==='quotation'){quotationWorkflowError(res,error);return;}
  if(kind==='vendor-agreement'){vendorWorkflowError(error,res);return;}
  if(kind==='expense'){res.status(400).json({success:false,error:error instanceof Error?error.message:'Expense approval failed.'});return;}
  financeWorkbookError(res,error);
 }
});

apiRouter.post('/finance/expenses/:id/approve',requireAuth,requireFinanceApprovalOwner,async(req:AuthenticatedRequest,res:Response):Promise<void>=>{
  if(!ensureFinanceWorkbookPostgres(res))return;
  try{
    const expense=await postgresExpenseRepository.approve(req.params.id,req.user!.id,Number(req.body?.version),cleanText(req.body?.evidenceReference,500),makeAuditEntry(req,'EXPENSE_APPROVED','Independently approved expense '+req.params.id+'.','warning'));
    res.json({success:true,expense});
  }catch(error){
    res.status(error instanceof ExpenseNotFoundError?404:error instanceof ExpenseImmutableError||error instanceof ExpenseVersionConflictError?409:400).json({success:false,error:error instanceof Error?error.message:'Expense approval failed.'});
  }
});

apiRouter.post('/finance/expenses/:id/payments', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const body = req.body || {};
  const amount = Number(body.amount);
  if(getDataSourceMode()==='postgres'){try{minorUnits(body.amount);}catch(error){res.status(400).json({success:false,error:'Payment amount precision is invalid.'});return;}}
  const date = cleanText(body.date, 10);
  const method = cleanText(body.method, 30).toLowerCase();
  const paymentAccountCode = cleanText(body.paymentAccountCode, 4);
  const paymentId = cleanText(body.id, 160) || crypto.randomUUID();
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000_000) {
    res.status(400).json({ success: false, error: 'Payment amount must be a valid positive amount.' });
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date + 'T00:00:00Z').getTime()) || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) {
    res.status(400).json({ success: false, error: 'A valid actual payment date is required.' });
    return;
  }
  if (date > financeToday()) {
    res.status(400).json({ success: false, error: 'Actual payment date cannot be in the future.' });
    return;
  }
  if (!['bank_transfer', 'credit_card', 'cash', 'other'].includes(method)) {
    res.status(400).json({ success: false, error: 'Payment method is not supported.' });
    return;
  }
  if (['bank_transfer', 'cash'].includes(method) && !['1000', '1100', '1200'].includes(paymentAccountCode)) {
    res.status(400).json({ success: false, error: 'Select the actual cash, bank, or emergency-fund account used for payment.' });
    return;
  }
  if (method === 'credit_card' && paymentAccountCode) {
    res.status(400).json({ success: false, error: 'Credit-card payments use Credit Card Payable, not a cash-account code.' });
    return;
  }
  const payment = {
    id: paymentId, amount: Math.round(amount * 100) / 100, date, method,
    paymentAccountCode: paymentAccountCode || undefined,
    reference: cleanText(body.reference, 160),
    notes: cleanText(body.notes, 500),
    recordedBy: req.user!.name || req.user!.username,
    expectedVersion: Number.isFinite(Number(body.version)) ? Number(body.version) : undefined
  };
  if (getDataSourceMode() === 'postgres') {
    try {
      const expense = await postgresExpenseRepository.recordPayment(req.params.id, payment, makeAuditEntry(req, 'EXPENSE_PAYMENT_RECORDED', 'Recorded expense settlement ' + payment.reference + ' for ' + req.params.id + '.', 'warning'));
      const replayed = expense.__idempotentReplay === true;
      if (replayed) delete expense.__idempotentReplay;
      res.json({ success: true, expense, replayed });
    } catch (error) {
      if (error instanceof ExpenseNotFoundError) { res.status(404).json({ success: false, error: error.message }); return; }
      if (error instanceof ExpenseVersionConflictError || error instanceof ExpenseImmutableError) { res.status(409).json({ success: false, error: error.message, code: error.code }); return; }
      const message = error instanceof Error ? error.message : 'Expense payment could not be recorded.';
      res.status(message.startsWith('FINANCE_PERIOD_CLOSED:') ? 409 : 400).json({ success: false, error: message });
    }
    return;
  }
  const db = getDatabase();
  const expense = (db.expenses || []).find((item: any) => String(item.id) === String(req.params.id));
  if (!expense || expense.status === 'voided') { res.status(404).json({ success: false, error: 'Active expense not found.' }); return; }
  const metadata = expense.metadata && typeof expense.metadata === 'object' ? expense.metadata : {};
  const payments = Array.isArray(metadata.payments) ? metadata.payments : [];
  const oldPayment = payments.find((item: any) => String(item.id) === paymentId);
  if (oldPayment) {
    const samePayment = Number(oldPayment.amount) === payment.amount
      && String(oldPayment.date || '') === date
      && String(oldPayment.method || '') === method
      && String(oldPayment.paymentAccountCode || '') === String(payment.paymentAccountCode || '')
      && String(oldPayment.reference || '') === payment.reference
      && String(oldPayment.notes || '') === payment.notes;
    if (!samePayment) {
      res.status(409).json({ success: false, error: 'Payment ID has already been used with different payment details.' });
      return;
    }
    res.json({ success: true, expense, replayed: true }); return;
  }
  const paidBefore = payments.reduce((sum: number, item: any) => sum + Math.max(0, Number(item.amount) || 0), 0);
  if (paidBefore + payment.amount > Number(expense.amount || 0) + 0.01) { res.status(409).json({ success: false, error: 'Total expense payments cannot exceed the recorded expense amount.' }); return; }
  const nextPayments = [...payments, payment];
  const paidTotal = Math.round(nextPayments.reduce((sum: number, item: any) => sum + Math.max(0, Number(item.amount) || 0), 0) * 100) / 100;
  const nextStatus = paidTotal >= Number(expense.amount || 0) - 0.01 ? 'paid' : 'partially_paid';
  expense.metadata = { ...metadata, payments: nextPayments, paymentStatus: nextStatus, paidDate: date, paymentMethod: method, paymentAccountCode: payment.paymentAccountCode };
  expense.payments = nextPayments;
  expense.paymentStatus = nextStatus;
  expense.paidDate = date;
  expense.paymentMethod = method;
  expense.paymentAccountCode = payment.paymentAccountCode;
  expense.version = Number(expense.version || 1) + 1;
  saveDatabase(db);
  recordAuditLog({ action: 'EXPENSE_PAYMENT_RECORDED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Recorded expense settlement for "' + expense.description + '".', severity: 'warning' });
  res.json({ success: true, expense });
});

apiRouter.delete('/finance/expenses/:id', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const {id}=req.params;
  const expectedVersion=req.body?.version!==undefined?Number(req.body.version):undefined;
  if(getDataSourceMode()==='postgres'){
    try{
      const expense=await postgresExpenseRepository.void(id,Number.isFinite(expectedVersion)?expectedVersion:undefined,makeAuditEntry(req,'EXPENSE_VOIDED',`Voided expense "${id}".`,'warning'));
      res.json({success:true,message:'Expense voided.',expense});
    }catch(error){
      if(error instanceof ExpenseNotFoundError){res.status(404).json({success:false,error:error.message});return;}
      if(error instanceof ExpenseVersionConflictError){res.status(409).json({success:false,error:error.message,code:error.code});return;}
      if(error instanceof ExpenseImmutableError){res.status(409).json({success:false,error:error.message,code:error.code});return;}
      res.status(400).json({success:false,error:error instanceof Error?error.message:'Expense could not be voided.'});
    }
    return;
  }
  const db=getDatabase(),expense=db.expenses.find((item:any)=>item.id===id);
  if(!expense){res.status(404).json({success:false,error:'Expense not found.'});return;}
  if(expense.status==='voided'){res.status(409).json({success:false,error:'Expense is already voided.'});return;}
  if(expectedVersion!==undefined&&Number(expense.version||1)!==expectedVersion){res.status(409).json({success:false,error:'Expense was modified by another user.',code:'EXPENSE_VERSION_CONFLICT'});return;}
  expense.status='voided';expense.version=Number(expense.version||1)+1;expense.archivedAt=new Date().toISOString();expense.voidedAt=expense.archivedAt;expense.updatedAt=expense.archivedAt;saveDatabase(db);
  recordAuditLog({action:'EXPENSE_VOIDED',actor:req.user!.username,actorRole:req.user!.role,ip:req.ip,userAgent:req.headers['user-agent'] as string,details:`Voided expense "${expense.description || id}" (${expense.currency || 'IDR'} ${expense.amount || 0}).`,severity:'warning'});
  res.json({success:true,message:'Expense voided.',expense});
});

// Financial Metrics (Authoritative server-calculated metrics)
apiRouter.get('/finance/project-profitability', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const user = req.user!;
  const isProjectManager = isProjectManagerRole(user);
  if (!isProjectManager && !canViewConfidentialVendorRates(user)) {
    res.status(403).json({ success: false, error: 'You do not have permission to view project profitability.' });
    return;
  }
  if (isProjectManager && !user.permissions?.canManageProjects) {
    res.status(403).json({ success: false, error: 'Project-management permission is required for aggregate project profitability.' });
    return;
  }

  try {
    const projects = getDataSourceMode() === 'postgres'
      ? await postgresProjectRepository.list()
      : (Array.isArray(getDatabase().projects) ? getDatabase().projects : []);
    const invoices = getDataSourceMode() === 'postgres'
      ? await postgresInvoiceRepository.list()
      : (Array.isArray(getDatabase().invoices) ? getDatabase().invoices : []);
    const expenses = getDataSourceMode() === 'postgres'
      ? await postgresExpenseRepository.list()
      : (Array.isArray(getDatabase().expenses) ? getDatabase().expenses : []);
    type Aggregate = {
      projectId: string;
      projectName: string;
      clientName: string;
      projectStatus: string;
      currency: string;
      budget: number | null;
      invoiced: number;
      collected: number;
      outstanding: number;
      recordedCosts: number;
    };
    const aggregates = new Map<string, Aggregate>();
    const getAggregate = (projectId: string, currencyValue: unknown): Aggregate | null => {
      if (!projectId) return null;
      const currencyCandidate = String(currencyValue || 'IDR').trim().toUpperCase();
      const currency = /^[A-Z]{3}$/.test(currencyCandidate) ? currencyCandidate : 'IDR';
      const project = projects.find((item: any) => String(item?.id || '') === projectId);
      if (!project) return null;
      const key = projectId + '::' + currency;
      let aggregate = aggregates.get(key);
      if (!aggregate) {
        aggregate = {
          projectId,
          projectName: String(project.name || project.title || 'Untitled project'),
          clientName: String(project.clientCompany || project.clientName || ''),
          projectStatus: String(project.status || 'planning'),
          currency,
          budget: currency === 'IDR' ? Math.max(0, Number(project.budget) || 0) : null,
          invoiced: 0,
          collected: 0,
          outstanding: 0,
          recordedCosts: 0
        };
        aggregates.set(key, aggregate);
      }
      return aggregate;
    };

    for (const invoice of invoices as any[]) {
      if (!isIssuedInvoice(invoice)) continue;
      const aggregate = getAggregate(String(invoice.projectId || invoice.project_id || ''), invoice.currency);
      if (!aggregate) continue;
      aggregate.invoiced += Math.max(0, Number(invoice.total) || 0);
      aggregate.collected += getInvoiceCollected(invoice);
      aggregate.outstanding += getInvoiceOutstanding(invoice);
    }

    if(getDataSourceMode()==='postgres'){
      for(const project of projects as any[]){
        const costs=await postgresFinanceWorkbookRepository.projectCostRollup(String(project.id));
        for(const [nativeCurrency,amount] of Object.entries(costs.actualCostsByCurrency)){const aggregate=getAggregate(String(project.id),nativeCurrency);if(aggregate)aggregate.recordedCosts=Number(amount);}
      }
    }else for (const expense of expenses as any[]) {
      if (!isRecordedExpense(expense)) continue;
      const aggregate = getAggregate(String(expense.projectId || expense.project_id || ''), expense.currency);
      if (!aggregate) continue;
      aggregate.recordedCosts += Math.max(0, Number(expense.amount) || 0);
    }

    for (const project of projects as any[]) {
      const projectId = String(project?.id || '');
      const hasRows = [...aggregates.values()].some((item) => item.projectId === projectId);
      if (!hasRows) getAggregate(projectId, 'IDR');
    }

    const result = Array.from(aggregates.values())
      .map((aggregate) => {
        const contribution = aggregate.collected - aggregate.recordedCosts;
        return {
          ...aggregate,
          contribution,
          marginPercent: aggregate.collected > 0 ? Math.round((contribution / aggregate.collected) * 10000) / 100 : null
        };
      })
      .sort((a, b) => a.projectName.localeCompare(b.projectName) || a.currency.localeCompare(b.currency));

    // Only project/currency-level aggregates are returned; invoice, expense,
    // vendor and employee-level rows/rates are never serialized to this view.
    res.json({ success: true, projects: result });
  } catch (error) {
    console.error('[Project Profitability] Aggregate report failed:', safeErrorDiagnostic(error));
    res.status(503).json({ success: false, error: 'Project profitability is temporarily unavailable.' });
  }
});

apiRouter.get('/system/display-reference',requireAuth,async(_req,res)=>{
 res.set('Cache-Control','no-store');
 try{const snapshot=getDataSourceMode()==='postgres'?await readReviewedReference():UNAVAILABLE_REFERENCE;res.json({success:true,snapshot,status:referenceRateStatus(snapshot)});}
 catch(error){console.error('[Display Reference] Read failed:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Display reference unavailable.'});}
});
apiRouter.post('/system/display-reference',requireAuth,requirePermission('canAccessServerAndApi'),async(req:AuthenticatedRequest,res)=>{
 res.set('Cache-Control','no-store');
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Display reference storage is unavailable.'});return;}
 try{const snapshot=await storeReviewedReference(req.body?.xml,req.body?.reviewed,{action:'DISPLAY_REFERENCE_RECORDED',actor:req.user!.name,actorRole:req.user!.role,actorUserId:req.user!.id,details:'Reviewed display reference',ip:req.ip});res.json({success:true,snapshot,status:referenceRateStatus(snapshot)});}
 catch(error){const code=error instanceof Error?error.message:'';if(code.startsWith('DISPLAY_REFERENCE_')){res.status(code==='DISPLAY_REFERENCE_INVALID'?400:409).json({success:false,error:code==='DISPLAY_REFERENCE_INVALID'?'Choose a fresh daily ECB XML and confirm review.':'A newer or conflicting reviewed reference already exists.'});return;}
 console.error('[Display Reference] Write failed:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Display reference could not be confirmed. Check the current reference before retrying.'});}
});

apiRouter.get('/finance/metrics', requireAuth, requirePermission('canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const usePostgres = getDataSourceMode() === 'postgres';
    const invoices = usePostgres ? await postgresInvoiceRepository.list() : getDatabase().invoices;
    const expenses = usePostgres
      ? await postgresExpenseRepository.list()
      : getDatabase().expenses.filter((expense: any) => expense.status !== 'voided');

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const byCurrency = new Map<string, any>();
    const getBucket = (value: unknown) => {
      const currency = String(value || 'IDR').toUpperCase();
      if (!byCurrency.has(currency)) {
        byCurrency.set(currency, {
          currency,
          totalRevenueCollected: 0,
          totalBilled: 0,
          totalOutstanding: 0,
          totalOverdue: 0,
          totalExpense: 0,
          operatingExpense: 0,
          paidCount: 0,
          partiallyPaidCount: 0,
          overdueCount: 0,
          draftCount: 0
        });
      }
      return byCurrency.get(currency);
    };

    for(const inv of invoices){
      if(String(inv.type||'invoice').toLowerCase()!=='invoice')continue;
      const bucket=getBucket(inv.currency);
      const {issued,total,paid,balance,overdue}=nativeInvoiceAmounts(inv,jakartaDate());
      if(!issued){if(inv.status==='draft')bucket.draftCount++;continue;}
      bucket.totalBilled+=total;bucket.totalOutstanding+=balance;bucket.totalRevenueCollected+=paid;
      if(balance<=0&&total>0)bucket.paidCount++;
      else if(paid>0)bucket.partiallyPaidCount++;
      if(overdue){bucket.overdueCount++;bucket.totalOverdue+=balance;}
    }

    for (const exp of expenses) {
      if(!isRecordedExpense(exp))continue;
      const bucket = getBucket(exp.currency);
      const amount = Math.max(0, Number(exp.amount) || 0);
      bucket.totalExpense += amount;
      if (String(exp.type || 'OpEx') !== 'CapEx') bucket.operatingExpense += amount;
    }

    const currency = String(req.query.currency || 'IDR').toUpperCase();
    const primary = byCurrency.get(currency) || getBucket(currency);
    const netProfit = primary.totalRevenueCollected - primary.totalExpense;
    const operatingProfit = primary.totalRevenueCollected - primary.operatingExpense;
    const profitMargin = primary.totalRevenueCollected > 0
      ? ((netProfit / primary.totalRevenueCollected) * 100).toFixed(1)
      : '0';
    const operatingMargin = primary.totalRevenueCollected > 0
      ? ((operatingProfit / primary.totalRevenueCollected) * 100).toFixed(1)
      : '0';

    const byCurrencyMetrics = Array.from(byCurrency.values()).map((bucket: any) => ({
      ...bucket,
      netProfit: bucket.totalRevenueCollected - bucket.totalExpense,
      cashNetProfit: bucket.totalRevenueCollected - bucket.totalExpense,
      operatingProfit: bucket.totalRevenueCollected - bucket.operatingExpense,
      profitMargin: bucket.totalRevenueCollected > 0
        ? (((bucket.totalRevenueCollected - bucket.totalExpense) / bucket.totalRevenueCollected) * 100).toFixed(1)
        : '0',
      operatingMargin: bucket.totalRevenueCollected > 0
        ? (((bucket.totalRevenueCollected - bucket.operatingExpense) / bucket.totalRevenueCollected) * 100).toFixed(1)
        : '0'
    }));

    res.json({
      success: true,
      metrics: {
        currency,
        totalRevenueCollected: primary.totalRevenueCollected,
        totalBilled: primary.totalBilled,
        totalOutstanding: primary.totalOutstanding,
        totalOverdue: primary.totalOverdue,
        totalExpense: primary.totalExpense,
        operatingExpense: primary.operatingExpense,
        netProfit,
        cashNetProfit: netProfit,
        operatingProfit,
        profitMargin,
        operatingMargin,
        totalInvoicesCount: invoices.filter((invoice: any) => String(invoice.currency || 'IDR').toUpperCase() === currency && String(invoice.type||'invoice').toLowerCase()==='invoice').length,
        issuedInvoiceCount: invoices.filter((invoice: any) => String(invoice.currency || 'IDR').toUpperCase() === currency && isIssuedInvoice(invoice)).length,
        paidCount: primary.paidCount,
        partiallyPaidCount: primary.partiallyPaidCount,
        overdueCount: primary.overdueCount,
        draftCount: primary.draftCount,
        byCurrency: byCurrencyMetrics
      }
    });
  } catch (error) {
    console.error('[Finance Metrics] Failed:', safeErrorDiagnostic(error));
    res.status(503).json({ success: false, error: 'Financial metrics are temporarily unavailable.' });
  }
});

// ----------------------------------------------------
// Excel-aligned Finance workbook registers
// These support the supplementary registers that do not belong in the existing invoice/expense store.
// ----------------------------------------------------

function financeWorkbookError(res: Response, error: unknown): void {
  if (error instanceof FinanceWorkbookNotFoundError) {
    res.status(404).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof FinanceWorkbookConflictError) {
    res.status(409).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof FinanceWorkbookPeriodClosedError) {
    res.status(423).json({ success: false, error: error.message });
    return;
  }
  if (error instanceof FinanceWorkbookValidationError) {
    res.status(400).json({ success: false, error: error.message });
    return;
  }
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '') : '';
  if (code === '23505') {
    res.status(409).json({ success: false, error: 'A Finance record with the same business reference already exists.' });
    return;
  }
  console.error('[Finance Workbook] Request failed:', safeErrorDiagnostic(error));
  res.status(503).json({ success: false, error: 'Finance workbook service is temporarily unavailable.' });
}

function financeWorkbookActor(req: AuthenticatedRequest) {
  return {
    id: req.user!.id,
    name: req.user!.name || req.user!.username,
    username: req.user!.username,
    role: req.user!.role
  };
}

function financeWorkbookAudit(req: AuthenticatedRequest, action: string, details: string, severity: 'info' | 'warning' | 'critical' = 'info') {
  return makeAuditEntry(req, action, details, severity);
}

function ensureFinanceWorkbookPostgres(res: Response): boolean {
  if (getDataSourceMode() === 'postgres') return true;
  res.status(503).json({
    success: false,
    error: 'Excel-aligned Finance registers require the configured PostgreSQL data source. No browser/local-only financial persistence is used.'
  });
  return false;
}

apiRouter.get('/finance/workbook-snapshot',requireAuth,requirePermission('canViewFinancials'),async(req:AuthenticatedRequest,res)=>{
 if(!ensureFinanceWorkbookPostgres(res))return;
 const types=['chart-of-accounts','cash-bank-opening','cash-bank-transaction','cash-reconciliation','petty-cash-voucher','vendor-bill','vendor-bill-payment','operational-budget','project-finance','team-fee','project-allocation','journal-entry','monthly-closing','balance-sheet-opening','monthly-closing-lock'] as const;
 const result:Record<string,{records?:unknown[];error?:string}>={};
 // A bounded batch of three instead of fifteen independent HTTP requests.
 for(let i=0;i<types.length;i+=3)await Promise.all(types.slice(i,i+3).map(async type=>{
  if(type==='team-fee'&&isProjectManagerRole(req.user!)){result[type]={error:'Individual team fees are restricted to Finance.'};return;}
  try{result[type]={records:await postgresFinanceWorkbookRepository.list(type)};}catch(error){console.error('[Finance Snapshot]',safeErrorDiagnostic(error));result[type]={error:'Source temporarily unavailable.'};}
 }));
 res.json({success:true,sources:result});
});
apiRouter.get('/finance/workbook/:type', requireAuth, requirePermission('canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(req.params.type==='team-fee'&&isProjectManagerRole(req.user!)){res.status(403).json({success:false,error:'Individual team fees are restricted to Finance. Project managers may view project-level aggregates.'});return;}
  if (!postgresFinanceWorkbookRepository.isRecordType(req.params.type)) {
    res.status(400).json({ success: false, error: 'Unsupported Finance workbook register.' });
    return;
  }
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    const records = await postgresFinanceWorkbookRepository.list(req.params.type, {
      period: typeof req.query.period === 'string' ? req.query.period : undefined,
      projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
      includeArchived: req.query.includeArchived === 'true' && Boolean(req.user?.permissions?.canViewSecurityAuditLogs)
    });
    res.json({ success: true, records });
  } catch (error) {
    financeWorkbookError(res, error);
  }
});

apiRouter.post('/finance/workbook/periods/:period/close', requireAuth, requireFinanceApprovalOwner, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    const period = String(req.params.period || '').slice(0, 7);
    const sourcePreflight = async (): Promise<string[]> => {
      const [invoices, expenses, transfers, vendorBills, vendorBillPayments, existingJournals, chartAccounts, cashBankOpenings, balanceSheetOpenings, cashReconciliations] = await Promise.all([
        postgresInvoiceRepository.list(),
        postgresExpenseRepository.list(),
        postgresFinanceWorkbookRepository.list('cash-bank-transaction'),
        postgresFinanceWorkbookRepository.list('vendor-bill'),
        postgresFinanceWorkbookRepository.list('vendor-bill-payment'),
        postgresFinanceWorkbookRepository.list('journal-entry'),
        postgresFinanceWorkbookRepository.list('chart-of-accounts'),
        postgresFinanceWorkbookRepository.list('cash-bank-opening'),
        postgresFinanceWorkbookRepository.list('balance-sheet-opening'),
        postgresFinanceWorkbookRepository.list('cash-reconciliation')
      ]);
      const plan = buildFinanceSourceJournalDrafts(
        invoices as any[],
        expenses as any[],
        transfers.map((item) => ({ id: item.id, status: item.status, payload: item.payload })),
        vendorBills.map((item) => ({ id: item.id, recordKey: item.recordKey, projectId: item.projectId, payload: item.payload })),
        vendorBillPayments.map((item) => ({ id: item.id, status: item.status, payload: item.payload })),
        chartAccounts.map((item) => ({ code: String(item.payload.code || item.recordKey), name: String(item.payload.name || ''), accountType: String(item.payload.accountType || ''), active: item.payload.active !== false })),
        [
          ...cashBankOpenings.map((item) => ({ id: item.id, recordType: 'cash-bank-opening' as const, recordKey: item.recordKey, status: item.status, payload: item.payload })),
          ...balanceSheetOpenings.map((item) => ({ id: item.id, recordType: 'balance-sheet-opening' as const, recordKey: item.recordKey, status: item.status, payload: item.payload }))
        ]
      );
      const postedSources = new Map<string, (typeof existingJournals)[number]>();
      for (const item of existingJournals) {
        const sourceType = String(item.payload.sourceType || '');
        const sourceId = String(item.payload.sourceId || '');
        if (sourceType && sourceId) postedSources.set(sourceType + '|' + sourceId, item);
      }
      const sourceSnapshot=financeSourceAccountingSnapshot;
      const issues: string[] = [];
      for (const draft of plan.drafts) {
        if (String(draft.date || '').slice(0, 7) !== period) continue;
        const key = String(draft.sourceType || '') + '|' + String(draft.sourceId || '');
        const existing = postedSources.get(key);
        const context = (draft.reference || draft.description || draft.sourceId) + ' (' + draft.sourceType + ')';
        if (!existing || existing.status !== 'posted') {
          issues.push(context + ' is not posted to the General Journal');
        } else if (sourceSnapshot(existing.payload) !== sourceSnapshot(draft)) {
          issues.push(context + ' differs from its posted journal. Resolve with an approved reversal or adjustment before closing.');
        }
      }
      for (const skipped of plan.skipped) {
        const sourcePeriod = String(skipped.date || '').slice(0, 7);
        if (sourcePeriod && sourcePeriod !== period) continue;
        issues.push((skipped.reference || skipped.description || skipped.sourceId) + ': ' + skipped.reason);
      }
      const monthEnd = new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10);
      for(const exception of financeReconciliationExceptions(plan,existingJournals,monthEnd)){
        if(exception.kind==='orphan_posted'||exception.reason.startsWith('Multiple journal'))issues.push(exception.reference+': '+exception.reason);
      }
      const postedThroughMonth=existingJournals.filter(j=>j.status==='posted'&&String(j.payload.date||'')<=monthEnd);
      for(const code of ['1300','2000']){
        const lineBalance=(lines:unknown)=>Array.isArray(lines)?lines.filter(l=>String(l.accountCode)===code).reduce((sum,l)=>sum+minorUnits(l.debit||0)-minorUnits(l.credit||0),0):0;
        const actual=postedThroughMonth.reduce((sum,j)=>sum+lineBalance(j.payload.lines),0);
        const expected=plan.drafts.filter(d=>String(d.date||'')<=monthEnd).reduce((sum,d)=>sum+lineBalance(d.lines),0);
        if(actual!==expected)issues.push((code==='1300'?'Accounts Receivable':'Accounts Payable')+' ledger differs against reconciled source obligations by '+((actual-expected)/100).toFixed(2)+' IDR.');
      }
      const reconciliationByAccount = new Map<string,(typeof cashReconciliations)[number]>();
      for (const record of cashReconciliations) {
        if (String(record.payload.reconciliationMonth || record.periodKey || '') !== period) continue;
        reconciliationByAccount.set(String(record.payload.accountCode || ''),record);
      }
      const reconcilable = new Set(['1000','1010','1100','1200']);
      const requiredAccounts = new Set<string>(['1000']);
      const posted = existingJournals.filter((record) => record.status === 'posted');
      for (const journal of posted) {
        const date = String(journal.payload.date || '').slice(0,10);
        if (date.slice(0,7) !== period) continue;
        const journalLines = Array.isArray(journal.payload.lines) ? journal.payload.lines as Array<Record<string,any>> : [];
        for (const line of journalLines) {
          const code = String(line.accountCode || '');
          if (reconcilable.has(code)) requiredAccounts.add(code);
        }
      }
      const postedBalanceAsOf = (accountCode: string, asOfDate: string) => {
        let balance = 0;
        for (const journal of posted) {
          const date = String(journal.payload.date || '').slice(0,10);
          if (!date || date > asOfDate) continue;
          const journalLines = Array.isArray(journal.payload.lines) ? journal.payload.lines as Array<Record<string,any>> : [];
          for (const line of journalLines) if (String(line.accountCode || '') === accountCode) {
            balance += (Number(line.debit) || 0) - (Number(line.credit) || 0);
          }
        }
        return Math.round(balance*100)/100;
      };
      for (const code of reconcilable) if (Math.abs(postedBalanceAsOf(code,monthEnd)) > 0) requiredAccounts.add(code);
      const bankOpening = cashBankOpenings.find((record) => record.status==='active'&&String(record.payload.accountCode || '') === '1000');
      if (!bankOpening) {
        issues.push('Cash & Bank opening balance (account 1000) is missing; record an opening balance before month-end reconciliation.');
      } else if (String(bankOpening.payload.openingDate || '') > monthEnd) {
        issues.push('Cash & Bank opening balance date is after the month being closed; a valid opening balance must exist on or before '+monthEnd+'.');
      }
      for (const code of requiredAccounts) {
        const record = reconciliationByAccount.get(code);
        const accountName = code === '1000' ? 'Cash & Bank' : code === '1010' ? 'Card Settlement Clearing' : code === '1100' ? 'Petty Cash Reserve' : code === '1200' ? 'Emergency Fund' : code;
        if (!record) {
          issues.push(accountName+' ('+code+') has no month-end statement/count reconciliation for '+period+'.');
          continue;
        }
        const statementDate = String(record.payload.statementDate || '');
        if (statementDate !== monthEnd) {
          issues.push(accountName+' ('+code+') reconciliation must be dated '+monthEnd+'.');
          continue;
        }
        const statementReference = String(record.payload.statementReference || '').trim();
        if (!statementReference) issues.push(accountName+' ('+code+') reconciliation is missing its statement/count reference.');
        const statementBalance = Number(record.payload.statementBalance);
        const ledgerBalance = postedBalanceAsOf(code,statementDate);
        const difference = Math.round((ledgerBalance-statementBalance)*100)/100;
        if (record.payload.verificationState!=='verified') issues.push(accountName+' ('+code+') needs current independent reconciliation review.');
        if (Math.abs(difference) > 0) {
          issues.push(accountName+' ('+code+') differs from the posted GL by '+difference.toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})+' IDR. Resolve outstanding transactions or correct the reconciliation.');
        }
      }
      return [...new Set(issues)];
    };
    const record = await postgresFinanceWorkbookRepository.closePeriod(
      period,
      financeWorkbookActor(req),
      financeWorkbookAudit(req, 'FINANCE_PERIOD_CLOSED', 'Closed Excel-aligned Finance period ' + period + '.', 'warning'),
      sourcePreflight
    );
    res.json({ success: true, record });
  } catch (error) {
    financeWorkbookError(res, error);
  }
});

apiRouter.post('/finance/workbook/journal-drafts/sync', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    const [invoices, expenses, transfers, vendorBills, vendorBillPayments, existingJournals, chartAccounts, cashBankOpenings, balanceSheetOpenings] = await Promise.all([
      postgresInvoiceRepository.list(),
      postgresExpenseRepository.list(),
      postgresFinanceWorkbookRepository.list('cash-bank-transaction'),
      postgresFinanceWorkbookRepository.list('vendor-bill'),
      postgresFinanceWorkbookRepository.list('vendor-bill-payment'),
      postgresFinanceWorkbookRepository.list('journal-entry'),
      postgresFinanceWorkbookRepository.list('chart-of-accounts'),
      postgresFinanceWorkbookRepository.list('cash-bank-opening'),
      postgresFinanceWorkbookRepository.list('balance-sheet-opening'),
    ]);
    const plan = buildFinanceSourceJournalDrafts(
      invoices as any[],
      expenses as any[],
      transfers.map((record) => ({ id: record.id, status: record.status, payload: record.payload })),
      vendorBills.map((record) => ({ id: record.id, recordKey: record.recordKey, projectId: record.projectId, payload: record.payload })),
      vendorBillPayments.map((record) => ({ id: record.id, status: record.status, payload: record.payload })),
      chartAccounts.map((record) => ({ code: String(record.payload.code || record.recordKey), name: String(record.payload.name || ''), accountType: String(record.payload.accountType || ''), active: record.payload.active !== false })),
      [
        ...cashBankOpenings.map((record) => ({ id: record.id, recordType: 'cash-bank-opening' as const, recordKey: record.recordKey, status: record.status, payload: record.payload })),
        ...balanceSheetOpenings.map((record) => ({ id: record.id, recordType: 'balance-sheet-opening' as const, recordKey: record.recordKey, status: record.status, payload: record.payload }))
      ]
    );
    const existingSourceRecords = new Map<string, (typeof existingJournals)[number]>();
    for (const record of existingJournals) {
      const type = String(record.payload.sourceType || '');
      const id = String(record.payload.sourceId || '');
      if (type && id) existingSourceRecords.set(type + '|' + id, record);
    }
    const snapshot=financeSourceAccountingSnapshot;
    let created = 0;
    let updated = 0;
    let alreadyPresent = 0;
    let closedPeriodSkipped = 0;
    const failed: Array<{ sourceType: string; sourceId: string; reason: string }> = [];
    const actor = financeWorkbookActor(req);
    for (const draft of plan.drafts) {
      const sourceKey = draft.sourceType + '|' + draft.sourceId;
      const existing = existingSourceRecords.get(sourceKey);
      if (existing) {
        const sourceIsUnchanged = snapshot(existing.payload) === snapshot(draft);
        if (existing.status === 'posted') {
          if (!sourceIsUnchanged) {
            failed.push({
              sourceType: draft.sourceType,
              sourceId: draft.sourceId,
              reason: 'The source differs from an already posted journal. The posted journal is immutable; review supporting evidence and create an approved reversal or adjustment instead of auto-overwriting it.'
            });
          } else {
            alreadyPresent++;
          }
          continue;
        }
        if (sourceIsUnchanged) {
          alreadyPresent++;
          continue;
        }
        try {
          const refreshed = await postgresFinanceWorkbookRepository.update(
            'journal-entry',
            existing.id,
            { ...draft, status: 'draft' },
            existing.version,
            actor,
            financeWorkbookAudit(
              req,
              'FINANCE_SOURCE_JOURNAL_DRAFT_REFRESHED',
              'Refreshed an unposted journal draft from ' + draft.sourceType + ' source ' + draft.sourceId + '.'
            )
          );
          existingSourceRecords.set(sourceKey, refreshed);
          updated++;
        } catch (error) {
          if (error instanceof FinanceWorkbookPeriodClosedError) {
            closedPeriodSkipped++;
            continue;
          }
          failed.push({
            sourceType: draft.sourceType,
            sourceId: draft.sourceId,
            reason: error instanceof Error ? error.message : 'Unknown journal draft refresh error.'
          });
        }
        continue;
      }
      try {
        const createdRecord = await postgresFinanceWorkbookRepository.create(
          'journal-entry',
          { ...draft, status: 'draft' },
          actor,
          financeWorkbookAudit(
            req,
            'FINANCE_SOURCE_JOURNAL_DRAFT_CREATED',
            'Created a draft journal from ' + draft.sourceType + ' source ' + draft.sourceId + '.'
          )
        );
        existingSourceRecords.set(sourceKey, createdRecord);
        created++;
        // This endpoint creates/refreshes drafts only; it never approves or posts a journal.
      } catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '') : '';
        if (error instanceof FinanceWorkbookPeriodClosedError) {
          closedPeriodSkipped++;
          continue;
        }
        if (code === '23505') {
          alreadyPresent++;
          continue;
        }
        failed.push({
          sourceType: draft.sourceType,
          sourceId: draft.sourceId,
          reason: error instanceof Error ? error.message : 'Unknown journal draft error.'
        });
      }
    }
    res.json({
      success: true,
      summary: {
        created,
        updated,
        alreadyPresent,
        skipped: plan.skipped.length + closedPeriodSkipped,
        closedPeriodSkipped,
        failed: failed.length,
        candidates: plan.drafts.length
      },
      skippedSources: plan.skipped.slice(0, 30),
      failedSources: failed.slice(0, 10)
    });
  } catch (error) {
    console.error('[Finance Source Journal Drafts] Sync failed:', safeErrorDiagnostic(error));
    res.status(503).json({ success: false, error: 'Source journal drafts could not be generated. Check the connected Finance sources and retry.' });
  }
});

apiRouter.post('/finance/workbook/:type', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(req.params.type==='team-fee'&&isProjectManagerRole(req.user!)){res.status(403).json({success:false,error:'Individual team fees are restricted to Finance. Project managers may view project-level aggregates.'});return;}
  if (!postgresFinanceWorkbookRepository.isRecordType(req.params.type) || req.params.type === 'monthly-closing-lock') {
    res.status(400).json({ success: false, error: 'Unsupported Finance workbook register.' });
    return;
  }
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    let payload=req.body?.payload??req.body,draft:FinanceInputBinding|undefined;
    if(req.body?.financeDraft){const staged=await loadFinanceInputSubmission(req.body.financeDraft,req.user!.id,'workbook:'+req.params.type);if(staged){payload=staged.payload;draft=staged.binding;}}
    const record = await postgresFinanceWorkbookRepository.create(
      req.params.type,
      payload,
      financeWorkbookActor(req),
      financeWorkbookAudit(req, 'FINANCE_WORKBOOK_RECORD_CREATED', 'Created ' + req.params.type + ' record in the Excel-aligned Finance workflow.'),false,draft
    );
    res.status(201).json({ success: true, record });
  } catch (error) {
    if(error instanceof Error&&error.message.startsWith('FINANCE_INPUT_DRAFT_')){financeInputDraftError(res,error);return;}
    financeWorkbookError(res, error);
  }
});

apiRouter.put('/finance/workbook/:type/:id', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(req.params.type==='team-fee'&&isProjectManagerRole(req.user!)){res.status(403).json({success:false,error:'Individual team fees are restricted to Finance. Project managers may view project-level aggregates.'});return;}
  if (!postgresFinanceWorkbookRepository.isRecordType(req.params.type) || req.params.type === 'monthly-closing-lock') {
    res.status(400).json({ success: false, error: 'Unsupported Finance workbook register.' });
    return;
  }
  if (!ensureFinanceWorkbookPostgres(res)) return;
  const version = Number(req.body?.version);
  try {
    const record = await postgresFinanceWorkbookRepository.update(
      req.params.type,
      req.params.id,
      req.body?.payload ?? req.body,
      version,
      financeWorkbookActor(req),
      financeWorkbookAudit(req, 'FINANCE_WORKBOOK_RECORD_UPDATED', 'Updated ' + req.params.type + ' record ' + req.params.id + '.')
    );
    res.json({ success: true, record });
  } catch (error) {
    financeWorkbookError(res, error);
  }
});

apiRouter.post('/finance/workbook/journal-entry/:id/reversal',requireAuth,requirePermission('canManageInvoices'),async(req:AuthenticatedRequest,res:Response):Promise<void>=>{
  if(!ensureFinanceWorkbookPostgres(res))return;
  try{
    const record=await postgresFinanceWorkbookRepository.createReversal(req.params.id,req.body,financeWorkbookActor(req),financeWorkbookAudit(req,'FINANCE_JOURNAL_REVERSAL_DRAFT','Created reversal draft for '+req.params.id+'.','warning'));
    res.json({success:true,record});
  }catch(error){financeWorkbookError(res,error);}
});

apiRouter.post('/finance/workbook/:type/:id/approve', requireAuth, requireFinanceApprovalOwner, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (!postgresFinanceWorkbookRepository.isRecordType(req.params.type) || !['petty-cash-voucher','journal-entry','monthly-closing','vendor-bill','cash-bank-opening','cash-reconciliation','operational-budget'].includes(req.params.type)) {
    res.status(400).json({ success: false, error: 'This Finance record type does not support approval.' });
    return;
  }
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    const existing = await postgresFinanceWorkbookRepository.get(req.params.type, req.params.id);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Finance workbook record was not found.' });
      return;
    }
    if (existing.createdByUserId && existing.createdByUserId === req.user!.id) {
      res.status(403).json({ success: false, error: 'Maker-checker rule: the record creator cannot approve or post their own Finance record.' });
      return;
    }
    const action = String(req.body?.action || 'approve');
    if (action === 'post' && req.params.type !== 'petty-cash-voucher') {
      res.status(400).json({ success: false, error: 'Only an approved petty cash voucher supports this posting action.' });
      return;
    }
    const record = action === 'post'
      ? await postgresFinanceWorkbookRepository.postPettyCashVoucher(
          req.params.id,
          financeWorkbookActor(req),
          financeWorkbookAudit(req, 'FINANCE_PETTY_CASH_VOUCHER_POSTED', 'Posted petty cash voucher ' + req.params.id + '.', 'warning'),
          typeof req.body?.notes === 'string' ? req.body.notes : ''
        )
      : await postgresFinanceWorkbookRepository.approve(
          req.params.type,
          req.params.id,
          financeWorkbookActor(req),
          financeWorkbookAudit(req, 'FINANCE_WORKBOOK_RECORD_APPROVED', 'Approved ' + req.params.type + ' record ' + req.params.id + '.', 'warning'),
          typeof req.body?.notes === 'string' ? req.body.notes : '',
          ['vendor-bill','cash-bank-opening','cash-reconciliation','operational-budget'].includes(req.params.type)?Number(req.body?.version):undefined
        );
    res.json({ success: true, record });
  } catch (error) {
    financeWorkbookError(res, error);
  }
});

apiRouter.delete('/finance/workbook/:type/:id', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(req.params.type==='team-fee'&&isProjectManagerRole(req.user!)){res.status(403).json({success:false,error:'Individual team fees are restricted to Finance. Project managers may view project-level aggregates.'});return;}
  if (!postgresFinanceWorkbookRepository.isRecordType(req.params.type) || req.params.type === 'monthly-closing-lock') {
    res.status(400).json({ success: false, error: 'Unsupported Finance workbook register.' });
    return;
  }
  if (!ensureFinanceWorkbookPostgres(res)) return;
  try {
    const record = await postgresFinanceWorkbookRepository.archive(
      req.params.type,
      req.params.id,
      Number(req.body?.version),
      financeWorkbookActor(req),
      financeWorkbookAudit(req, 'FINANCE_WORKBOOK_RECORD_ARCHIVED', 'Archived ' + req.params.type + ' record ' + req.params.id + '.', 'warning')
    );
    res.json({ success: true, record });
  } catch (error) {
    financeWorkbookError(res, error);
  }
});

// ----------------------------------------------------
// 7. Vendors
function isProjectManagerRole(user: StoredUser): boolean {
  const role = String(user.role || '').trim().toLowerCase();
  return role === 'pm' || role.includes('project manager');
}

function canViewConfidentialVendorRates(user: StoredUser): boolean {
  if (isMasterAdministrator(user)) return true;
  if (isProjectManagerRole(user)) return false;
  return Boolean(user.permissions?.canViewFinancials);
}
function requireVendorCommercial(req:AuthenticatedRequest,res:Response,next:express.NextFunction){if(req.user?.accessLevel==='Admin'&&req.method!=='GET'){res.status(403).json({success:false,error:'Operational administrators have read-only financial access.'});return;}if(!canViewConfidentialVendorRates(req.user!)||!isMasterAdministrator(req.user!)&&!req.user!.permissions?.canManageVendors&&!isFinanceMaker(req.user)){res.status(403).json({success:false,error:'Confidential vendor agreement access denied.'});return;}if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Vendor workflow requires PostgreSQL.'});return;}next();}
function requireVendorEngagement(req:AuthenticatedRequest,res:Response,next:express.NextFunction){if(!canManageProjectPortfolio(req.user)&&!(canViewConfidentialVendorRates(req.user!)&&req.user!.permissions?.canManageVendors)){res.status(403).json({success:false,error:'Vendor engagement access denied.'});return;}if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Vendor workflow requires PostgreSQL.'});return;}next();}
function vendorWorkflowError(e:unknown,res:Response){if(e instanceof VendorAgreementConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
apiRouter.get('/vendor-agreements',requireAuth,requireVendorCommercial,async(_req,res)=>res.json({success:true,agreements:await withHistoryUsernames(await postgresVendorEngagements.agreements())}));
apiRouter.get('/vendor-agreements/vendors',requireAuth,requireVendorCommercial,async(_req,res)=>res.json({success:true,vendors:(await getPostgresPool().query("SELECT id,name FROM vendors WHERE status='active' ORDER BY name,id")).rows}));
apiRouter.post('/vendor-agreements',requireAuth,requireVendorCommercial,async(req:AuthenticatedRequest,res)=>{try{res.status(201).json({success:true,agreement:await postgresVendorEngagements.createAgreement(req.body||{},makeAuditEntry(req,'VENDOR_AGREEMENT_CREATED','Restricted vendor agreement drafted.'))});}catch(e){vendorWorkflowError(e,res);}});
apiRouter.post('/vendor-agreements/:id/action',requireAuth,requireVendorCommercial,async(req:AuthenticatedRequest,res)=>{try{if(['approve','activate','return'].includes(String(req.body?.action||''))&&!isFinanceApprovalOwner(req.user)){res.status(403).json({success:false,error:'Financial vendor approval requires the designated owner.'});return;}res.json({success:true,agreement:await postgresVendorEngagements.agreementAction(req.params.id,req.body||{},makeAuditEntry(req,'VENDOR_AGREEMENT_UPDATED','Restricted vendor agreement state changed.'))});}catch(e){vendorWorkflowError(e,res);}});
apiRouter.get('/vendor-engagements/options',requireAuth,requireVendorEngagement,async(_req,res)=>res.json({success:true,...await postgresVendorEngagements.engagementOptions()}));
apiRouter.get('/vendor-engagements',requireAuth,requireVendorEngagement,async(_req,res)=>res.json({success:true,engagements:await withHistoryUsernames(await postgresVendorEngagements.engagements())}));
apiRouter.post('/vendor-engagements',requireAuth,requireVendorEngagement,async(req:AuthenticatedRequest,res)=>{try{res.status(201).json({success:true,engagement:await postgresVendorEngagements.createEngagement(req.body||{},makeAuditEntry(req,'VENDOR_ENGAGEMENT_CREATED','Vendor engagement drafted.'))});}catch(e){vendorWorkflowError(e,res);}});
apiRouter.post('/vendor-engagements/:id/action',requireAuth,requireVendorEngagement,async(req:AuthenticatedRequest,res)=>{try{res.json({success:true,engagement:await postgresVendorEngagements.engagementAction(req.params.id,req.body||{},makeAuditEntry(req,'VENDOR_ENGAGEMENT_UPDATED','Operational engagement state changed.'))});}catch(e){vendorWorkflowError(e,res);}});

const CONFIDENTIAL_VENDOR_RATE_FIELDS = new Set([
  'hourlyrate', 'hourly_rate', 'costrate', 'cost_rate',
  'employeecostrate', 'employee_cost_rate', 'vendorrate', 'vendor_rate',
  'contractrate', 'contract_rate', 'rateperhour', 'rate_per_hour',
  'payrate', 'pay_rate', 'costperhour', 'cost_per_hour', 'rate'
]);

function redactConfidentialVendorRateFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactConfidentialVendorRateFields);
  if (!value || typeof value !== 'object') return value;
  const sanitized: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.toLowerCase().replace(/[\\s-]/g, '_');
    const compactKey = normalizedKey.replace(/_/g, '');
    if (CONFIDENTIAL_VENDOR_RATE_FIELDS.has(normalizedKey) || CONFIDENTIAL_VENDOR_RATE_FIELDS.has(compactKey)) continue;
    sanitized[key] = redactConfidentialVendorRateFields(field);
  }
  return sanitized;
}

apiRouter.get('/vendors', requireAuth, requireAnyPermission('canManageVendors', 'canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const vendors = getDataSourceMode() === 'postgres' ? await postgresVendorRepository.list() : getDatabase().vendors;
  if (canViewConfidentialVendorRates(req.user!)) {
    res.json({ success: true, vendors });
    return;
  }
  const sanitized = (Array.isArray(vendors) ? vendors : []).map((vendor: any) => ({
    ...redactConfidentialVendorRateFields(vendor) as Record<string, unknown>,
    rateMasked: true
  }));
  res.json({ success: true, vendors: sanitized });
});

apiRouter.post('/vendors', requireAuth, requirePermission('canManageVendors'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (isProjectManagerRole(req.user!)||req.user!.accessLevel==='Admin') {
    res.status(403).json({ success: false, error: 'Operational roles cannot create confidential vendor rate records.' });
    return;
  }
  const vendorData = req.body || {};
  const hourlyRate = Number(vendorData.hourlyRate);
  if (!Number.isFinite(hourlyRate) || hourlyRate < 0 || hourlyRate > 10_000_000_000) {
    res.status(400).json({ success: false, error: 'Vendor hourly rate must be a valid non-negative amount.' });
    return;
  }
  const rating = Number(vendorData.rating);
  const now = new Date().toISOString();
  const newVendor = {
    id: `ven_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    name: cleanText(vendorData.name, 160),
    companyName: cleanText(vendorData.companyName, 200),
    email: cleanText(vendorData.email, 254).toLowerCase(),
    phone: cleanText(vendorData.phone, 40),
    type: ['freelancer','agency_partner','contractor','saas_vendor'].includes(String(vendorData.type)) ? String(vendorData.type) : 'contractor',
    primaryCategory: cleanText(vendorData.primaryCategory, 120),
    skills: Array.isArray(vendorData.skills) ? vendorData.skills.slice(0,100).map((v: unknown) => cleanText(v,120)) : [],
    hourlyRate,
    currency: vendorData.currency === 'USD' ? 'USD' : 'IDR',
    rating: Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0,
    completedProjectsCount: Math.max(0, Math.floor(Number(vendorData.completedProjectsCount) || 0)),
    status: ['active','under_review','inactive','blacklisted'].includes(String(vendorData.status)) ? String(vendorData.status) : 'under_review',
    isVetted: Boolean(vendorData.isVetted),
    location: cleanText(vendorData.location, 160),
    portfolioUrl: cleanOptionalUrl(vendorData.portfolioUrl),
    githubUrl: cleanOptionalUrl(vendorData.githubUrl),
    contracts: Array.isArray(vendorData.contracts) ? vendorData.contracts.slice(0,50) : [],
    notes: cleanText(vendorData.notes, 3000),
    createdAt: now,
    updatedAt: now
  };
  if (getDataSourceMode() === 'postgres') {
    const vendor = await postgresVendorRepository.create(newVendor as any, makeAuditEntry(req, 'VENDOR_CREATED', `Created vendor "${newVendor.name}".`, 'info'));
    res.json({ success: true, vendor });
    return;
  }
  const db = getDatabase();
  db.vendors.unshift(newVendor);
  saveDatabase(db);
  recordAuditLog({
    action: 'VENDOR_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created vendor "${newVendor.name}".`,
    severity: 'info'
  });
  res.json({ success: true, vendor: newVendor });
});

apiRouter.put('/vendors/:id', requireAuth, requirePermission('canManageVendors'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  if (isProjectManagerRole(req.user!)||req.user!.accessLevel==='Admin') {
    const sensitiveKeys = Object.keys(updates as Record<string, unknown>).map((key) => key.toLowerCase().replace(/[\\s-]/g, '_'));
    const sensitiveCompactKeys = sensitiveKeys.map((key) => key.replace(/_/g, ''));
    if (sensitiveKeys.some((key) => CONFIDENTIAL_VENDOR_RATE_FIELDS.has(key)) || sensitiveCompactKeys.some((key) => CONFIDENTIAL_VENDOR_RATE_FIELDS.has(key)) || ['contracts','currency','monthlySpend','paymentTerms'].some(key=>key in updates)) {
      res.status(403).json({ success: false, error: 'Project managers cannot modify confidential vendor rates or contracts.' });
      return;
    }
  }
  if (getDataSourceMode() === 'postgres') {
    const patch = pickFields(updates, ['name','companyName','email','phone','type','primaryCategory','skills','hourlyRate','currency','rating','completedProjectsCount','status','isVetted','location','portfolioUrl','githubUrl','contracts','notes','updatedAt']);
    if (patch.email !== undefined) {
      patch.email = cleanText(patch.email, 254).toLowerCase();
      if (patch.email && !isValidEmail(patch.email)) { res.status(400).json({ success: false, error: 'Invalid vendor email address.' }); return; }
    }
    if (patch.status !== undefined && !['active','under_review','inactive','blacklisted'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid vendor status.' }); return; }
    if (patch.hourlyRate !== undefined) {
      const numeric = normalizeNumber(patch.hourlyRate, 0, MAX_MONEY);
      if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid vendor hourly rate.' }); return; }
      patch.hourlyRate = numeric;
    }
    if (patch.rating !== undefined) {
      const numeric = normalizeNumber(patch.rating, 0, 5);
      if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid vendor rating.' }); return; }
      patch.rating = numeric;
    }
    if (patch.completedProjectsCount !== undefined) {
      const numeric = normalizeNumber(patch.completedProjectsCount, 0, 1_000_000);
      if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid vendor project count.' }); return; }
      patch.completedProjectsCount = Math.floor(numeric);
    }
    for (const key of ['name','companyName','phone','primaryCategory','location','notes'] as const) if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 200);
    for (const key of ['portfolioUrl','githubUrl'] as const) if (patch[key] !== undefined) patch[key] = cleanOptionalUrl(patch[key]);
    if (patch.skills !== undefined) patch.skills = normalizeStringArray(patch.skills, 100, 120);
    if (patch.contracts !== undefined) patch.contracts = Array.isArray(patch.contracts) ? patch.contracts.slice(0, 50) : [];
    try {
      const vendor = await postgresVendorRepository.update(id, patch as any, makeAuditEntry(req, 'VENDOR_UPDATED', `Updated vendor ${id}.`, 'info'));
      if (!vendor) { res.status(404).json({ success: false, error: 'Vendor not found.' }); return; }
      res.json({ success: true, vendor });
    } catch (error) { throw error; }
    return;
  }
  const db = getDatabase();
  const idx = db.vendors.findIndex(v => v.id === id);
  if (idx === -1) { res.status(404).json({ success: false, error: 'Vendor not found.' }); return; }
  const patch = pickFields(updates || {}, ['name', 'category', 'contactPerson', 'email', 'phone', 'website', 'paymentTerms', 'status', 'monthlySpend', 'notes', 'portfolioUrl', 'githubUrl', 'contracts']);
  if (patch.email !== undefined) { patch.email = cleanText(patch.email, 254).toLowerCase(); if (patch.email && !isValidEmail(patch.email)) { res.status(400).json({ success: false, error: 'Invalid vendor email address.' }); return; } }
  for (const key of ['website','portfolioUrl','githubUrl'] as const) if (patch[key] !== undefined) patch[key] = cleanOptionalUrl(patch[key]);
  if (patch.status !== undefined && !['active','under_review','inactive','blacklisted'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid vendor status.' }); return; }
  if (patch.monthlySpend !== undefined) { const numeric = normalizeNumber(patch.monthlySpend, 0, MAX_MONEY); if (numeric === null) { res.status(400).json({ success: false, error: 'Invalid vendor monthly spend.' }); return; } patch.monthlySpend = numeric; }
  for (const key of ['name','category','contactPerson','phone','paymentTerms','notes'] as const) if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 200);
  if (patch.contracts !== undefined) patch.contracts = Array.isArray(patch.contracts) ? patch.contracts.slice(0, 50) : [];
  db.vendors[idx] = { ...db.vendors[idx], ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'VENDOR_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated vendor ${id}.`, severity: 'info' });
  res.json({ success: true, vendor: db.vendors[idx] });
});

apiRouter.delete('/vendors/:id', requireAuth, requirePermission('canManageVendors'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (isProjectManagerRole(req.user!)||req.user!.accessLevel==='Admin') {
    res.status(403).json({ success: false, error: 'Operational roles cannot delete confidential vendor rate or contract records.' });
    return;
  }
  if (getDataSourceMode() === 'postgres') {
    const vendor = await postgresVendorRepository.findById(id);
    if (!vendor) { res.status(404).json({ success: false, error: 'Vendor not found.' }); return; }
    try {
      const deleted = await postgresVendorRepository.delete(id, makeAuditEntry(req, 'VENDOR_DELETED', `Deleted vendor "${vendor.name}".`, 'warning'));
      if (!deleted) { res.status(404).json({ success: false, error: 'Vendor not found.' }); return; }
      res.json({ success: true, message: 'Vendor deleted.' });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === '23503') {
        res.status(409).json({ success: false, error: 'Vendor has linked financial records and cannot be deleted.' });
        return;
      }
      console.error('[Vendors] Failed to delete vendor:', safeErrorDiagnostic(error));
      res.status(503).json({ success: false, error: 'Vendor could not be deleted right now.' });
    }
    return;
  }
  const db = getDatabase();
  const vendor = db.vendors.find((item: any) => item.id === id);
  if (!vendor) { res.status(404).json({ success: false, error: 'Vendor not found.' }); return; }
  db.vendors = db.vendors.filter(v => v.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'VENDOR_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted vendor "${vendor.name || id}".`, severity: 'warning' });
  res.json({ success: true, message: 'Vendor deleted.' });
});

// ----------------------------------------------------
// 8. CMS (Services, Projects, Testimonials, Settings)
// ----------------------------------------------------
// The editorial lifecycle requires atomic PostgreSQL records. Legacy JSON remains readable.
apiRouter.use((req:AuthenticatedRequest,res:Response,next:express.NextFunction)=>{
 if(getDataSourceMode()!=='postgres'&&['POST','PUT','PATCH','DELETE'].includes(req.method)&&/^\/cms\/(services|projects|testimonials|insights|careers)(?:\/[^/]+)?\/?$/.test(req.path)&&!req.path.startsWith('/cms/careers/applicants')){res.status(503).json({success:false,error:'Editorial changes require PostgreSQL.'});return;}
 next();
});
function requireCaseStudyAuthor(req:AuthenticatedRequest,res:Response,next:express.NextFunction){
 if(isFinanceMaker(req.user)&&(req.path.startsWith('/cms/projects')||req.params.kind==='project')){
   if(req.method==='DELETE'||req.path.startsWith('/cms/editorial')&&req.method==='POST'&&req.body?.action!=='submit'){res.status(403).json({success:false,error:'Draft author cannot review, publish or delete content.'});return;}
   if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Scoped editorial author access requires PostgreSQL.'});return;}
   next();return;
 }
 return requirePermission('canManageCmsContent')(req,res,next);
}
apiRouter.get('/cms/editorial/:kind/:id',requireAuth,requireCaseStudyAuthor,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Editorial workflow requires PostgreSQL.'});return;}
 if(!editorialKinds.includes(req.params.kind as EditorialKind)){res.status(400).json({success:false,error:'Invalid content kind.'});return;}
 const state=await postgresCmsEditorial.read(req.params.kind as EditorialKind,req.params.id,req.user!.id,isFinanceMaker(req.user),mayCeoSelfApproveCms(req.user));
 if(!state){res.status(404).json({success:false,error:'Content not found.'});return;}res.json({success:true,state});
});
apiRouter.post('/cms/editorial/:kind/:id',requireAuth,requireCaseStudyAuthor,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Editorial workflow requires PostgreSQL.'});return;}
 if(!editorialKinds.includes(req.params.kind as EditorialKind)){res.status(400).json({success:false,error:'Invalid content kind.'});return;}
 try{const state=await postgresCmsEditorial.transition(req.params.kind as EditorialKind,req.params.id,String(req.body?.action||''),req.body?.version,cleanText(req.body?.reason,1000),makeAuditEntry(req,'CMS_EDITORIAL_TRANSITION','Editorial state changed.'),isFinanceMaker(req.user),mayCeoSelfApproveCms(req.user));if(!state){res.status(404).json({success:false,error:'Content not found.'});return;}res.json({success:true,state});}catch(error){if(error instanceof EditorialConflict){res.status(409).json({success:false,error:error.message});return;}throw error;}
});
registerInsightRoutes(apiRouter);

// CMS Services (Public GET for published services, protected for drafts)
apiRouter.get('/cms/services', rateLimitPublic(), async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const canManage = Boolean(user && (isMasterAdministrator(user) || user.permissions?.canManageCmsContent));
  const source = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.list('service')
    : getDatabase().cmsServices;
  // Public requests only receive explicitly published records. Missing status is not consent to publish.
  const services = canManage
    ? (getDataSourceMode()==='postgres'?await adminEditorialStages('service',source):source)
    : source.filter((item: any) =>
        item.isPublished === true
        && String(item.slug || item.id || '').replace(/^seed_srv_/, '') !== 'mobile-app-design'
      );
  res.json({ success: true, services });
});

apiRouter.post('/cms/services', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const item = req.body || {};
  const title = cleanText(item.title, 200);
  if (!title) {
    res.status(400).json({ success: false, error: 'Service title is required.' });
    return;
  }
  const category = cleanText(item.category, 60) || 'Development';
  if (!['Solutions', 'Branding', 'Design', 'Development'].includes(category)) {
    res.status(400).json({ success: false, error: 'Invalid service category.' });
    return;
  }
  const serviceType = cleanText(item.type, 30) || 'service';
  if (!['service', 'solution'].includes(serviceType)) {
    res.status(400).json({ success: false, error: 'Invalid service type.' });
    return;
  }
  const slug = await resolveCmsServiceSlug(item.slug, title);
  if (!slug) {
    res.status(400).json({ success: false, error: 'A valid service slug could not be generated.' });
    return;
  }
  const now = new Date().toISOString();
  const newService = {
    id: `srv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    ...pickFields(item, [
      'navSubtitle','navSubtitleId','heroHeadline','heroHeadlineId',
      'heroSubtitle','heroSubtitleId','badge','badgeId','metrics','capabilities','technologies',
      'deliverables','testimonial','featured'
    ]),
    slug,
    type: serviceType,
    category,
    title,
    // New records enter editorial review as drafts.
    isPublished: false,
    createdAt: now,
    updatedAt: now
  };
  if (getDataSourceMode() === 'postgres') {
    const service = await postgresCmsRepository.create('service', newService, makeAuditEntry(req, 'CMS_SERVICE_CREATED', `Created CMS service "${newService.title}".`, 'info'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_SERVICE_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS service "${service.title || newService.title}".`, severity: 'info' });
    res.json({ success: true, service });
    return;
  }
  const db = getDatabase();
  db.cmsServices.unshift(newService);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_SERVICE_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS service "${newService.title}".`, severity: 'info' });
  res.json({ success: true, service: newService });
});

apiRouter.put('/cms/services/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const item = req.body || {};
  const patch = pickFields(item, ['slug','type','category','title','navSubtitle','navSubtitleId','heroHeadline','heroHeadlineId','heroSubtitle','heroSubtitleId','badge','badgeId','metrics','capabilities','technologies','deliverables','testimonial','featured','isPublished']);
  if (patch.title !== undefined) {
    patch.title = cleanText(patch.title, 200);
    if (!patch.title) {
      res.status(400).json({ success: false, error: 'Service title cannot be empty.' });
      return;
    }
  }
  if (patch.category !== undefined) {
    patch.category = cleanText(patch.category, 60);
    if (!['Solutions', 'Branding', 'Design', 'Development'].includes(String(patch.category))) {
      res.status(400).json({ success: false, error: 'Invalid service category.' });
      return;
    }
  }
  if (patch.type !== undefined) {
    patch.type = cleanText(patch.type, 30);
    if (!['service', 'solution'].includes(String(patch.type))) {
      res.status(400).json({ success: false, error: 'Invalid service type.' });
      return;
    }
  }
  if (patch.isPublished !== undefined) patch.isPublished = patch.isPublished === true;
  if (patch.slug !== undefined || patch.title !== undefined) {
    const current = getDataSourceMode() === 'postgres'
      ? await postgresCmsRepository.findById('service', id)
      : getDatabase().cmsServices.find((service: any) => String(service?.id || '') === id);
    const slug = await resolveCmsServiceSlug(
      patch.slug !== undefined ? patch.slug : current?.slug,
      patch.title !== undefined ? patch.title : current?.title,
      id
    );
    if (!slug) {
      res.status(400).json({ success: false, error: 'A valid service slug could not be generated.' });
      return;
    }
    patch.slug = slug;
  }
  if (getDataSourceMode() === 'postgres') {
    const service = await postgresCmsRepository.update('service', id, patch, makeAuditEntry(req, 'CMS_SERVICE_UPDATED', `Updated CMS service "${patch.title || id}".`, 'info'));
    if (!service) { res.status(404).json({ success: false, error: 'Service not found.' }); return; }
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_SERVICE_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS service "${service.title || id}".`, severity: 'info' });
    res.json({ success: true, service });
    return;
  }
  const db = getDatabase();
  const idx = db.cmsServices.findIndex(s => s.id === id);
  if (idx === -1) { res.status(404).json({ success: false, error: 'Service not found.' }); return; }
  db.cmsServices[idx] = { ...db.cmsServices[idx], ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_SERVICE_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS service "${db.cmsServices[idx].title || id}".`, severity: 'info' });
  res.json({ success: true, service: db.cmsServices[idx] });
});

apiRouter.delete('/cms/services/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const service = await postgresCmsRepository.findById('service', req.params.id);
    if (!service) { res.status(404).json({ success: false, error: 'Service not found.' }); return; }
    await postgresCmsRepository.delete('service', req.params.id, makeAuditEntry(req, 'CMS_SERVICE_DELETED', `Deleted CMS service "${service.title || service.name || id}".`, 'warning'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_SERVICE_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS service "${service.title || service.name || id}".`, severity: 'warning' });
    res.json({ success: true, message: 'Service deleted.' });
    return;
  }
  const db = getDatabase();
  const service = db.cmsServices.find((item: any) => item.id === id);
  if (!service) { res.status(404).json({ success: false, error: 'Service not found.' }); return; }
  db.cmsServices = db.cmsServices.filter(s => s.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_SERVICE_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS service "${service.title || id}".`, severity: 'warning' });
  res.json({ success: true, message: 'Service deleted.' });
});

// CMS Projects
apiRouter.get('/cms/projects', rateLimitPublic(), async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const canManage = Boolean(user && (isMasterAdministrator(user) || user.permissions?.canManageCmsContent));
  const source = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.list('project')
    : getDatabase().cmsProjects;
  // Treat records without the newer flag as legacy content. Explicit drafts stay private.
  if(isFinanceMaker(user)&&getDataSourceMode()==='postgres'){
    const {rows}=await getPostgresPool().query("SELECT record_id FROM cms_editorial_reviews WHERE kind='project' AND author_id=$1",[user!.id]);
    const allowed=new Set(rows.map(row=>row.record_id));
    res.json({success:true,projects:await adminEditorialStages('project',source.filter(item=>allowed.has(item.id)))});return;
  }
  const projects = canManage ? (getDataSourceMode()==='postgres'?await adminEditorialStages('project',source):source) : source.filter((item: any) => item.isPublished !== false);
  res.json({ success: true, projects });
});

apiRouter.get('/cms/projects/source-options',requireAuth,requireCaseStudyAuthor,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Linked project source unavailable.'});return;}
 const scope=await projectRecordScope(req.user!),projects=await postgresProjectRepository.list();
 res.json({success:true,projects:projects.filter(p=>canReadProjectRecord(p,scope)).map(p=>({id:p.id,name:p.name,clientCompany:p.clientCompany,serviceCategory:p.serviceCategory}))});
});
apiRouter.post('/cms/projects/from-project',requireAuth,requireCaseStudyAuthor,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Linked project source unavailable.'});return;}
 try{const result=await postgresCmsRepository.createFromAgencyProject(cleanText(req.body?.projectId,120),await projectRecordScope(req.user!),isFinanceMaker(req.user),makeAuditEntry(req,'CMS_PROJECT_CREATED','Created linked case study editorial draft.'));res.status(result.replayed?200:201).json({success:true,...result});}
 catch(error){const code=error instanceof Error?error.message:'';res.status(code==='CMS_SOURCE_PROJECT_NOT_FOUND'?404:code==='CMS_SOURCE_PROJECT_ALREADY_LINKED'?409:503).json({success:false,error:code==='CMS_SOURCE_PROJECT_NOT_FOUND'?'Authorized project not found.':code==='CMS_SOURCE_PROJECT_ALREADY_LINKED'?'A linked case study already exists. Contact its author.':'Case study draft unavailable.'});}
});
apiRouter.post('/cms/projects', requireAuth, requireCaseStudyAuthor, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const item = req.body || {};
  let newProj: Record<string, any>;
  try {
    const normalized = normalizeCmsProjectPatch(item);
    const title = cleanText(item.title, 240);
    if (!title) {
      res.status(400).json({ success: false, error: 'Case study title is required.' });
      return;
    }
    const slug = await resolveCmsProjectSlug(normalized.slug, title);
    if (!slug) {
      res.status(400).json({ success: false, error: 'A valid case study slug could not be generated.' });
      return;
    }
    const now = new Date().toISOString();
    newProj = {
      id: `proj_cms_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ...normalized,
      slug,
      title,
      // New projects start as drafts; legacy records without a flag remain compatible above.
      isPublished: false,
      createdAt: now,
      updatedAt: now
    };
  } catch (error) {
    res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid case study data.' });
    return;
  }

  if (getDataSourceMode() === 'postgres') {
    const project = await postgresCmsRepository.create('project', newProj, makeAuditEntry(req, 'CMS_PROJECT_CREATED', `Created CMS project "${newProj.title}".`, 'info'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_PROJECT_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS project "${project.title || newProj.title}".`, severity: 'info' });
    res.json({ success: true, project });
    return;
  }
  const db = getDatabase();
  db.cmsProjects.unshift(newProj);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_PROJECT_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS project "${newProj.title}".`, severity: 'info' });
  res.json({ success: true, project: newProj });
});

apiRouter.put('/cms/projects/:id', requireAuth, requireCaseStudyAuthor, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  let patch: Record<string, unknown>;
  try {
    patch = normalizeCmsProjectPatch(req.body || {});
  } catch (error) {
    res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid case study data.' });
    return;
  }

  if (patch.title !== undefined && !String(patch.title).trim()) {
    res.status(400).json({ success: false, error: 'Case study title cannot be empty.' });
    return;
  }

  if (patch.slug !== undefined || patch.title !== undefined) {
    patch.slug = await resolveCmsProjectSlug(patch.slug, patch.title, id);
  }
  if (getDataSourceMode() === 'postgres') {
    const project = await postgresCmsRepository.update('project', id, patch, makeAuditEntry(req, 'CMS_PROJECT_UPDATED', `Updated CMS project "${patch.title || id}".`, 'info'),isFinanceMaker(req.user));
    if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_PROJECT_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS project "${project.title || id}".`, severity: 'info' });
    res.json({ success: true, project });
    return;
  }
  const db = getDatabase();
  const idx = db.cmsProjects.findIndex(p => p.id === id);
  if (idx === -1) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
  db.cmsProjects[idx] = { ...db.cmsProjects[idx], ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_PROJECT_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS project "${db.cmsProjects[idx].title || id}".`, severity: 'info' });
  res.json({ success: true, project: db.cmsProjects[idx] });
});

apiRouter.delete('/cms/projects/:id', requireAuth, requireCaseStudyAuthor, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const project = await postgresCmsRepository.findById('project', req.params.id);
    if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
    await postgresCmsRepository.delete('project', req.params.id, makeAuditEntry(req, 'CMS_PROJECT_DELETED', `Deleted CMS project "${project.title || project.name || id}".`, 'warning'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_PROJECT_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS project "${project.title || project.name || id}".`, severity: 'warning' });
    res.json({ success: true, message: 'Project deleted.' });
    return;
  }
  const db = getDatabase();
  const project = db.cmsProjects.find((item: any) => item.id === id);
  if (!project) { res.status(404).json({ success: false, error: 'Project not found.' }); return; }
  db.cmsProjects = db.cmsProjects.filter(p => p.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_PROJECT_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS project "${project.title || id}".`, severity: 'warning' });
  res.json({ success: true, message: 'Project deleted.' });
});

// CMS Testimonials
apiRouter.get('/cms/testimonials', rateLimitPublic(), async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const canManage = Boolean(user && (isMasterAdministrator(user) || user.permissions?.canManageCmsContent));
  const source = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.list('testimonial')
    : getDatabase().cmsTestimonials;
  // Older testimonials may predate the publication flag; only explicit drafts stay private.
  const testimonials = canManage ? (getDataSourceMode()==='postgres'?await adminEditorialStages('testimonial',source):source) : source.filter((item: any) => item.isPublished !== false);
  res.json({ success: true, testimonials });
});

apiRouter.post('/cms/testimonials', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const item = req.body || {};
  const rating = Number(item.rating);
  const now = new Date().toISOString();
  const newTestimonial = {
    id: `test_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    quote: cleanText(item.quote, 2000),
    quoteId: cleanText(item.quoteId, 2000),
    author: cleanText(item.author, 160),
    name: cleanText(item.author, 160),
    role: cleanText(item.role, 160),
    company: cleanText(item.company, 200),
    location: cleanText(item.location, 160),
    rating: Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 5,
    avatar: cleanOptionalUrl(item.avatar),
    // New testimonials remain private until editorial approval and publication.
    isPublished: false,
    createdAt: now,
    updatedAt: now
  };
  if (getDataSourceMode() === 'postgres') {
    const testimonial = await postgresCmsRepository.create('testimonial', newTestimonial, makeAuditEntry(req, 'CMS_TESTIMONIAL_CREATED', `Created CMS testimonial "${newTestimonial.author}".`, 'info'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_TESTIMONIAL_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS testimonial "${testimonial.author || testimonial.name}".`, severity: 'info' });
    res.json({ success: true, testimonial });
    return;
  }
  const db = getDatabase();
  db.cmsTestimonials.unshift(newTestimonial);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_TESTIMONIAL_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created CMS testimonial "${newTestimonial.author}".`, severity: 'info' });
  res.json({ success: true, testimonial: newTestimonial });
});

apiRouter.put('/cms/testimonials/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const patch = pickFields(req.body || {}, ['quote','quoteId','author','role','company','location','rating','avatar','isPublished']);
  if (getDataSourceMode() === 'postgres') {
    const testimonial = await postgresCmsRepository.update('testimonial', id, patch, makeAuditEntry(req, 'CMS_TESTIMONIAL_UPDATED', `Updated CMS testimonial "${patch.author || patch.name || id}".`, 'info'));
    if (!testimonial) { res.status(404).json({ success: false, error: 'Testimonial not found.' }); return; }
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_TESTIMONIAL_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS testimonial "${testimonial.author || id}".`, severity: 'info' });
    res.json({ success: true, testimonial });
    return;
  }
  const db = getDatabase();
  const idx = db.cmsTestimonials.findIndex(t => t.id === id);
  if (idx === -1) { res.status(404).json({ success: false, error: 'Testimonial not found.' }); return; }
  db.cmsTestimonials[idx] = { ...db.cmsTestimonials[idx], ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_TESTIMONIAL_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated CMS testimonial "${db.cmsTestimonials[idx].author || id}".`, severity: 'info' });
  res.json({ success: true, testimonial: db.cmsTestimonials[idx] });
});

apiRouter.delete('/cms/testimonials/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const testimonial = await postgresCmsRepository.findById('testimonial', req.params.id);
    if (!testimonial) { res.status(404).json({ success: false, error: 'Testimonial not found.' }); return; }
    await postgresCmsRepository.delete('testimonial', req.params.id, makeAuditEntry(req, 'CMS_TESTIMONIAL_DELETED', `Deleted CMS testimonial "${testimonial.author || testimonial.name || id}".`, 'warning'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_TESTIMONIAL_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS testimonial "${testimonial.author || testimonial.name || id}".`, severity: 'warning' });
    res.json({ success: true, message: 'Testimonial deleted.' });
    return;
  }
  const db = getDatabase();
  const testimonial = db.cmsTestimonials.find((item: any) => item.id === id);
  if (!testimonial) { res.status(404).json({ success: false, error: 'Testimonial not found.' }); return; }
  db.cmsTestimonials = db.cmsTestimonials.filter(t => t.id !== id);
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_TESTIMONIAL_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted CMS testimonial "${testimonial.author || id}".`, severity: 'warning' });
  res.json({ success: true, message: 'Testimonial deleted.' });
});

// CMS Careers: the persisted editorial source is authoritative, including a valid empty registry.
async function readCmsCareerPositions(): Promise<CareerPosition[]> {
  const settings = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.getSettings()
    : getDatabase().cmsSettings;
  const stored = settings?.careerPositions;
  const source = Array.isArray(stored) ? stored : [];
  return source.map((item: unknown) => normalizeCareerPosition(item));
}

async function writeCmsCareerPositions(
  req: AuthenticatedRequest,
  expected: CareerPosition[],
  positions: CareerPosition[],
  action: string,
  details: string,
  severity: 'info' | 'warning' = 'info'
): Promise<void> {
  const patch = { careerPositions: positions };
  if (getDataSourceMode() === 'postgres') {
    await postgresCmsRepository.updateCareerPositions(expected,positions,makeAuditEntry(req, action, details, severity));
    return;
  }

  const db = getDatabase();
  db.cmsSettings = { ...db.cmsSettings, ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({
    action,
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details,
    severity
  });
}

function uniqueCareerSlug(candidate: string, positions: CareerPosition[], excludeId?: string): string {
  const base = slugifyCareerPosition(candidate);
  if (!base) return '';
  const used = new Set(positions.filter(item => item.id !== excludeId).map(item => item.slug));
  let slug = base;
  let suffix = 2;
  while (used.has(slug)) {
    const tail = '-' + suffix;
    slug = base.slice(0, Math.max(1, 120 - tail.length)) + tail;
    suffix += 1;
  }
  return slug;
}

apiRouter.get('/cms/careers', rateLimitPublic(), async (req: Request, res: Response): Promise<void> => {
  const user = (req as AuthenticatedRequest).user;
  const canManage = Boolean(user && (isMasterAdministrator(user) || user.permissions?.canManageCmsContent));
  const positions = canManage ? await readCmsCareerPositions() : (getDataSourceMode()==='postgres'?await postgresCmsRepository.getSettings():getDatabase().cmsSettings)?.careerPositions;
  const publicPositions=Array.isArray(positions)?positions.filter(p=>p.isPublished===true).map(item=>normalizeCareerPosition(item)):[];
  res.json({
    success: true,
    positions: canManage ? (getDataSourceMode()==='postgres'?await adminEditorialStages('career',positions):positions) : publicPositions
  });
});

apiRouter.post('/cms/careers', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const current = await readCmsCareerPositions();
  const now = new Date().toISOString();
  let position = normalizeCareerPosition({
    ...(req.body || {}),
    isPublished: false,
    id: `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    createdAt: now,
    updatedAt: now
  });
  if (!position.title || !position.titleId || !position.department || !position.departmentId) {
    res.status(400).json({ success: false, error: 'Job title and department are required in English and Indonesian.' });
    return;
  }
  position = { ...position, slug: uniqueCareerSlug(position.slug || position.title, current) };
  if (!position.slug) {
    res.status(400).json({ success: false, error: 'A valid job slug could not be generated.' });
    return;
  }
  const next = [position, ...current];
  await writeCmsCareerPositions(req, current, next, 'CMS_CAREER_CREATED', `Created career position "${position.title}".`);
  res.status(201).json({ success: true, position });
});

apiRouter.put('/cms/careers/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const current = await readCmsCareerPositions();
  const existing = current.find(position => position.id === req.params.id);
  if (!existing) {
    res.status(404).json({ success: false, error: 'Career position not found.' });
    return;
  }

  let position = normalizeCareerPosition(req.body || {}, existing);
  if (!position.title || !position.titleId || !position.department || !position.departmentId) {
    res.status(400).json({ success: false, error: 'Job title and department are required in English and Indonesian.' });
    return;
  }
  position = {
    ...position,
    isPublished: false,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
    slug: uniqueCareerSlug(position.slug || position.title, current, existing.id)
  };
  if (!position.slug) {
    res.status(400).json({ success: false, error: 'A valid job slug could not be generated.' });
    return;
  }

  const next = current.map(item => item.id === existing.id ? position : item);
  await writeCmsCareerPositions(req, current, next, 'CMS_CAREER_UPDATED', `Updated career position "${position.title}".`);
  res.json({ success: true, position });
});

apiRouter.delete('/cms/careers/:id', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const current = await readCmsCareerPositions();
  const position = current.find(item => item.id === req.params.id);
  if (!position) {
    res.status(404).json({ success: false, error: 'Career position not found.' });
    return;
  }
  const next = current.filter(item => item.id !== position.id);
  await writeCmsCareerPositions(req, current, next, 'CMS_CAREER_DELETED', `Deleted career position "${position.title}".`, 'warning');
  res.json({ success: true, message: 'Career position deleted.' });
});

// Public CMS metadata. Only non-sensitive presentation fields are exposed.
apiRouter.get('/cms/public-settings', rateLimitPublic(), async (_req: Request, res: Response): Promise<void> => {
  const settings = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.getSettings()
    : getDatabase().cmsSettings;

  res.json({
    success: true,
    settings: {
      siteTitle: cleanText(settings?.siteTitle || 'Kapitech Agency', 160),
      siteDescription: cleanText(settings?.siteDescription || '', 320),
      defaultLanguage: settings?.defaultLanguage === 'en' ? 'en' : 'id',
      maintenanceMode: Boolean(settings?.maintenanceMode)
    }
  });
});

// CMS Settings
apiRouter.get('/cms/settings', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const settings = getDataSourceMode() === 'postgres'
    ? await postgresCmsRepository.getSettings()
    : getDatabase().cmsSettings;
  res.json({ success: true, settings });
});

apiRouter.put('/cms/settings', requireAuth, requirePermission('canManageCmsContent'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const patch = pickFields(req.body || {}, ['siteTitle','siteDescription','contactReceiverEmail','defaultLanguage','enableLiveChat','enableSoundAlerts','maintenanceMode']);
  if (getDataSourceMode() === 'postgres') {
    const settings = await postgresCmsRepository.updateSettings(patch, makeAuditEntry(req, 'CMS_SETTINGS_UPDATED', 'Updated CMS settings.', 'info'));
    if (getDataSourceMode() === 'json') recordAuditLog({ action: 'CMS_SETTINGS_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Updated CMS settings.', severity: 'info' });
    res.json({ success: true, settings });
    return;
  }
  const db = getDatabase();
  db.cmsSettings = { ...db.cmsSettings, ...patch, updatedAt: new Date().toISOString() };
  saveDatabase(db);
  recordAuditLog({ action: 'CMS_SETTINGS_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Updated CMS settings.', severity: 'info' });
  res.json({ success: true, settings: db.cmsSettings });
});
// ----------------------------------------------------
// 9. AUDIT LOGS (Server-Side, Tamper-Resistant)
// ----------------------------------------------------

apiRouter.get('/audit-logs', requireAuth, requirePermission('canViewSecurityAuditLogs'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const logs = getDataSourceMode() === 'postgres'
    ? await postgresAuditLogRepository.list()
    : getDatabase().auditLogs;
  res.json({ success: true, logs });
});

apiRouter.get('/audit-logs/integrity', requireAuth, requirePermission('canViewSecurityAuditLogs'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const integrity = getDataSourceMode() === 'postgres'
    ? await postgresAuditLogRepository.verifyChain()
    : verifyAuditLogChain(getDatabase());
  res.status(integrity.valid ? 200 : 409).json({
    success: integrity.valid,
    integrity
  });
});

// ----------------------------------------------------
// 10. NOTIFICATION SETTINGS (Secrets kept strictly on server)
// ----------------------------------------------------

apiRouter.get('/notifications/delivery-history',requireAuth,requirePermission('canAccessServerAndApi'),async(req:AuthenticatedRequest,res:Response):Promise<void>=>{
  if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery history requires PostgreSQL.'});return;}
  try{res.set('Cache-Control','no-store');res.json({success:true,...await notificationDeliveryHistory({status:String(req.query.status||''),limit:Number(req.query.limit),offset:Number(req.query.offset)})});}
  catch{res.status(503).json({success:false,error:'Delivery history unavailable.'});}
});
apiRouter.post('/notifications/delivery-history/:id/review',requireAuth,requirePermission('canAccessServerAndApi'),async(req:AuthenticatedRequest,res:Response):Promise<void>=>{
  if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Delivery review requires PostgreSQL.'});return;}
  try{await reviewNotificationDelivery(req.params.id,cleanText(req.body?.note,500),makeAuditEntry(req,'INTERNAL_NOTIFICATION_DELIVERY_REVIEWED','Reviewed unsuccessful notification delivery '+req.params.id+'.','warning'));res.json({success:true});}
  catch{res.status(409).json({success:false,error:'Only failed or uncertain delivery may be reviewed with a note. Review does not resend.'});}
});
apiRouter.get('/notifications/settings', requireAuth, requirePermission('canAccessServerAndApi'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const postgresMode = getDataSourceMode() === 'postgres';
  const jsonNotificationSettings = postgresMode ? undefined : getDatabase().notificationSettings;
  const s = postgresMode
    ? await postgresNotificationSettingsRepository.get()
    : jsonNotificationSettings!;
  const hasTelegramToken = postgresMode
    ? Boolean(process.env.KAPITECH_TELEGRAM_BOT_TOKEN?.trim())
    : Boolean(jsonNotificationSettings?.telegramBotToken?.trim());

  res.json({
    success: true,
    settings: {
      targetEmail: s.targetEmail,
      formspreeEndpoint: s.formspreeEndpoint,
      telegramChatId: s.telegramChatId,
      isEmailActive: s.isEmailActive && externalProviderEnabled('email'),
      isTelegramActive: s.isTelegramActive && externalProviderEnabled('telegram'),
      hasTelegramToken
    }
  });
});

apiRouter.put('/notifications/settings', requireAuth, requirePermission('canAccessServerAndApi'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { targetEmail, formspreeEndpoint, telegramChatId, isEmailActive, isTelegramActive } = req.body;
  if(isEmailActive===true||isTelegramActive===true){res.status(409).json({success:false,error:'External notification channels are disabled for the initial release.'});return;}
  if (getDataSourceMode() === 'postgres') {
    const current = await postgresNotificationSettingsRepository.get();
    const nextTargetEmail = targetEmail !== undefined ? cleanText(targetEmail, 254).toLowerCase() : current.targetEmail;
    const nextFormspreeEndpoint = formspreeEndpoint !== undefined ? cleanOptionalUrl(formspreeEndpoint) : current.formspreeEndpoint;
    const nextTelegramChatId = telegramChatId !== undefined ? cleanText(telegramChatId, 120) : current.telegramChatId;
    if (nextTargetEmail && !isValidEmail(nextTargetEmail)) { res.status(400).json({ success: false, error: 'Invalid notification target email address.' }); return; }
    if (nextFormspreeEndpoint && !/^https:\/\/(?:www\.)?formspree\.io\//i.test(nextFormspreeEndpoint)) { res.status(400).json({ success: false, error: 'Only Formspree HTTPS endpoints are allowed.' }); return; }
    const settings = await postgresNotificationSettingsRepository.update({
      targetEmail: nextTargetEmail,
      formspreeEndpoint: nextFormspreeEndpoint,
      telegramChatId: nextTelegramChatId,
      isEmailActive: false,
      isTelegramActive: false
    }, makeAuditEntry(req, 'SETTINGS_UPDATED', 'Updated notification and dispatch channel settings.', 'info'));

    res.json({ success: true, message: 'Notification settings saved.' });
    return;
  }

  const db = getDatabase();
  const current = db.notificationSettings;
  const nextTargetEmail = targetEmail !== undefined ? cleanText(targetEmail, 254).toLowerCase() : current.targetEmail;
  const nextFormspreeEndpoint = formspreeEndpoint !== undefined ? cleanOptionalUrl(formspreeEndpoint) : current.formspreeEndpoint;
  const nextTelegramChatId = telegramChatId !== undefined ? cleanText(telegramChatId, 120) : current.telegramChatId;
  if (nextTargetEmail && !isValidEmail(nextTargetEmail)) { res.status(400).json({ success: false, error: 'Invalid notification target email address.' }); return; }
  if (nextFormspreeEndpoint && !/^https:\/\/(?:www\.)?formspree\.io\//i.test(nextFormspreeEndpoint)) { res.status(400).json({ success: false, error: 'Only Formspree HTTPS endpoints are allowed.' }); return; }
  db.notificationSettings = {
    targetEmail: nextTargetEmail,
    formspreeEndpoint: nextFormspreeEndpoint,
    telegramBotToken: current.telegramBotToken,
    telegramChatId: nextTelegramChatId,
    isEmailActive: false,
    isTelegramActive: false,
    updatedAt: new Date().toISOString()
  };
  saveDatabase(db);
  recordAuditLog({ action: 'SETTINGS_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: 'Updated notification and dispatch channel settings.', severity: 'info' });
  res.json({ success: true, message: 'Notification settings saved.' });
});
// ----------------------------------------------------
// 11. SERVER-SIDE GEMINI INTEGRATION (Key never exposed to browser)
// ----------------------------------------------------

apiRouter.post('/ai/generate', requireAuth, requirePermission('canAccessServerAndApi'), rateLimitAuthenticated(10, 60 * 1000), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { prompt, context } = req.body;
  if (!prompt || typeof prompt !== 'string' || prompt.length > 4000) {
    res.status(400).json({ success: false, error: 'Prompt is required and must be 4000 characters or fewer.' });
    return;
  }

  if(!externalProviderEnabled('gemini')){res.status(503).json({success:false,error:'Gemini is disabled for the initial release.'});return;}
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(503).json({
      success: false,
      error: 'Gemini AI service is not configured on server. Please set GEMINI_API_KEY.'
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    const safePrompt = redactSensitiveAiInput(prompt, 4000);
    const safeContext = redactSensitiveAiInput(
      typeof context === 'string' ? context : 'General Agency Operations',
      4000
    );

    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `You are the executive AI copilot for Kapitech Agency Management System. Context: ${safeContext}. Request: ${safePrompt}`
                  }
                ]
              }
            ]
          }),
          redirect:'error',
          signal: controller.signal
        }
      );

      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        console.error('[AI] Gemini API returned HTTP', response.status);
        res.status(502).json({ success: false, error: 'AI service request failed. Please try again later.' });
        return;
      }

      const outputText = Array.isArray(payload?.candidates?.[0]?.content?.parts)
        ? payload.candidates[0].content.parts
            .map((part: { text?: string }) => typeof part.text === 'string' ? part.text : '')
            .join('')
        : '';

      if (!outputText) {
        res.status(502).json({ success: false, error: 'AI service returned an empty response. Please try again later.' });
        return;
      }

      await writeAuditLog({
        action: 'AI_GENERATION_REQUESTED',
        actor: req.user!.username,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.headers['user-agent'] as string,
        details: 'Generated an AI copilot response without persisting prompt or generated content.',
        severity: 'info'
      });

      res.json({ success: true, result: outputText });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err: any) {
    console.error('Server Gemini API call failed:', err);
    res.status(502).json({ success: false, error: 'AI service request failed. Please try again later.' });
  }
});

// ----------------------------------------------------
// 12. DATA MIGRATION: IMPORT FROM LEGACY LOCALSTORAGE
// ----------------------------------------------------

apiRouter.post('/migration/import-local', requireAuth, requirePermission('canRunDataMigration'), (req: AuthenticatedRequest, res: Response): void => {
  if (getDataSourceMode() === 'postgres') {
    res.status(409).json({ success: false, error: 'Legacy JSON import is disabled while PostgreSQL is the active datasource. Use the relational migration pipeline.' });
    return;
  }
  const { leads, clients, projects, invoices, expenses, vendors, cmsServices, cmsProjects, cmsTestimonials } = req.body;
  const db = getDatabase();
  let importedCount = 0;

  if (Array.isArray(leads) && leads.length > 0) {
    for (const lead of leads) {
      if (!db.leads.some(l => l.id === lead.id || l.email === lead.email)) {
        db.leads.push(lead);
        importedCount++;
      }
    }
  }

  if (Array.isArray(clients) && clients.length > 0) {
    for (const client of clients) {
      if (!db.clients.some(c => c.id === client.id)) {
        db.clients.push(client);
        importedCount++;
      }
    }
  }

  if (Array.isArray(projects) && projects.length > 0) {
    for (const project of projects) {
      if (!db.projects.some(p => p.id === project.id)) {
        db.projects.push(project);
        importedCount++;
      }
    }
  }

  if (Array.isArray(invoices) && invoices.length > 0) {
    for (const invoice of invoices) {
      if (!db.invoices.some(i => i.id === invoice.id || i.invoiceNumber === invoice.invoiceNumber)) {
        db.invoices.push(invoice);
        importedCount++;
      }
    }
  }

  if (Array.isArray(expenses) && expenses.length > 0) {
    for (const expense of expenses) {
      if (!db.expenses.some(e => e.id === expense.id)) {
        db.expenses.push(expense);
        importedCount++;
      }
    }
  }

  if (Array.isArray(vendors) && vendors.length > 0) {
    for (const vendor of vendors) {
      if (!db.vendors.some(v => v.id === vendor.id)) {
        db.vendors.push(vendor);
        importedCount++;
      }
    }
  }

  if (Array.isArray(cmsServices) && cmsServices.length > 0) {
    for (const srv of cmsServices) {
      if (!db.cmsServices.some(s => s.id === srv.id || s.slug === srv.slug)) {
        db.cmsServices.push(srv);
        importedCount++;
      }
    }
  }

  if (Array.isArray(cmsProjects) && cmsProjects.length > 0) {
    for (const proj of cmsProjects) {
      if (!db.cmsProjects.some(p => p.id === proj.id || p.slug === proj.slug)) {
        db.cmsProjects.push(proj);
        importedCount++;
      }
    }
  }

  if (Array.isArray(cmsTestimonials) && cmsTestimonials.length > 0) {
    for (const t of cmsTestimonials) {
      if (!db.cmsTestimonials.some(existing => existing.id === t.id)) {
        db.cmsTestimonials.push(t);
        importedCount++;
      }
    }
  }

  saveDatabase(db);

  recordAuditLog({
    action: 'DATA_MIGRATION',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Imported and synchronized ${importedCount} records from legacy client storage into persistent database.`,
    severity: 'info'
  });

  res.json({
    success: true,
    importedCount,
    message: `Successfully migrated ${importedCount} records into the server database.`
  });
});

// ----------------------------------------------------
// 13. PROPOSALS & QUOTATIONS (PART 12)
// ----------------------------------------------------

function quotationWorkflowError(res:Response,error:unknown){
 const code=error instanceof Error?error.message:'';
 const known=/^(QUOTATION_|QUALIFICATION_|PROPOSAL_)[A-Z_]+$/.test(code);
 const status=code==='QUOTATION_NOT_FOUND'?404:known?409:503;
 res.status(status).json({success:false,code:known?code:'QUOTATION_UNAVAILABLE',error:known?'Quotation or inquiry workflow requires validation. '+code:'Quotation workflow is unavailable.'});
}
apiRouter.get('/leads/:id/qualification',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Qualification source unavailable.'});return;}
 try{const lead=await postgresLeadRepository.findById(req.params.id);if(!lead||lead.type&&lead.type!=='inquiry'){res.status(404).json({success:false,error:'Inquiry not found.'});return;}
 res.json({success:true,qualification:await postgresQualificationRepository.get(req.params.id)});}catch(error){quotationWorkflowError(res,error);}
});
apiRouter.put('/leads/:id/qualification',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Qualification source unavailable.'});return;}
 const b=req.body||{};try{const qualification=await postgresQualificationRepository.save(req.params.id,{decision:cleanText(b.decision,30),need:cleanText(b.need,2000),scope:cleanText(b.scope,3000),nextStep:cleanText(b.nextStep,1000),version:Number(b.version)},req.user!.id,makeAuditEntry(req,'INQUIRY_QUALIFICATION','Recorded inquiry qualification.'));
 res.json({success:true,qualification});}catch(error){quotationWorkflowError(res,error);}
});
apiRouter.post('/crm/proposals/:id/transition',requireAuth,requirePermission('canManageCrm'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Quotation workflow source unavailable.'});return;}
 const b=req.body||{};
 if(['approve','return'].includes(b.action)&&!isFinanceApprovalOwner(req.user)){res.status(403).json({success:false,error:'Financial quotation approval requires the designated owner.'});return;}
 try{const proposal=await postgresProposalRepository.transition(req.params.id,{action:b.action,version:Number(b.version),reference:cleanText(b.reference,500)},makeAuditEntry(req,'QUOTATION_TRANSITION','Recorded authorized quotation workflow action.'));res.json({success:true,proposal});}catch(error){quotationWorkflowError(res,error);}
});

apiRouter.get('/crm/proposals', requireAuth, requireScopedCrmRead, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (getDataSourceMode() === 'postgres') { const proposals = await postgresProposalRepository.list(); const scope=isFinanceMaker(req.user)?await financeMakerClientIds(req.user!):null;res.json({success:true,proposals:scope?proposals.filter(p=>scope.has(String(p.clientId||''))):proposals});return; }
  const db = getDatabase();
  res.json({ success: true, proposals: db.proposals || [] });
});

apiRouter.post('/crm/proposals', requireAuth, requirePermission('canManageCrm'), createQuotationDraft);
apiRouter.post('/sales/quotations',requireAuth,requireScopedSales,createQuotationDraft);
apiRouter.post('/sales/quotations/:id/submit',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 try{const proposal=await postgresProposalRepository.transition(req.params.id,{action:'submit',version:Number(req.body?.version)},makeAuditEntry(req,'QUOTATION_TRANSITION','Submitted assigned quotation draft for independent review.'),req.user!.id);res.json({success:true,proposal});}catch(error){quotationWorkflowError(res,error);}
});
apiRouter.post('/sales/quotations/:id/transition',requireAuth,requireScopedSales,async(req:AuthenticatedRequest,res)=>{
 const action=req.body?.action;if(!['record_sent','accept','reject'].includes(action)){res.status(403).json({success:false,error:'Independent review is not delegated to Sales.'});return;}
 try{const proposal=await postgresProposalRepository.transition(req.params.id,{action,version:Number(req.body?.version),reference:cleanText(req.body?.reference,500)},makeAuditEntry(req,'QUOTATION_TRANSITION','Recorded assigned quotation customer evidence.'),req.user!.id);res.json({success:true,proposal});}catch(error){quotationWorkflowError(res,error);}
});
async function createQuotationDraft(req: AuthenticatedRequest, res: Response): Promise<void> {
  const scoped=req.path==='/sales/quotations';
  const data = req.body||{};
  if(scoped&&(!data.requestId||!data.sourceLeadId||!data.clientId||!data.dealId||data.projectId||getDataSourceMode()!=='postgres')){res.status(400).json({success:false,error:'Assigned inquiry, linked client and deal, and request ID required.'});return;}
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items = rawItems.slice(0, 100).map((item: any) => ({
    id: cleanText(item?.id || crypto.randomBytes(4).toString('hex'), 80),
    description: cleanText(item?.description, 500),
    quantity: normalizeNumber(item?.quantity ?? 1, 0.01, 100000, 1) || 1,
    unitPrice: normalizeNumber(item?.unitPrice ?? 0, 0, MAX_MONEY, 0) || 0
  })).filter((item: any) => item.description && item.quantity > 0);
  if (!items.length) {
    res.status(400).json({ success: false, error: 'Proposal requires at least one valid line item.' });
    return;
  }
  const subtotal = items.reduce((sum: number, it: any) => sum + (it.quantity * it.unitPrice), 0);
  const discount = Math.min(subtotal, Math.max(0, Number(data.discount) || 0));
  const taxPercent = explicitTaxPercent(data.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this quotation.'});return;}
  const taxableAmount = Math.max(0, subtotal - discount);
  const tax = Math.round(taxableAmount * (taxPercent / 100));
  const total = taxableAmount + tax;
  const requestedStatus = String(data.status || 'Draft');
  const statusValues = new Set(['Draft']);
  if (!statusValues.has(requestedStatus)) {
    res.status(requestedStatus === 'Approved' || requestedStatus === 'Rejected' ? 403 : 409).json({
      success: false,
      error: requestedStatus === 'Accepted'
        ? 'Customer acceptance must use the evidence-backed quotation workflow.'
        : 'Proposal approval status must use the approval workflow.'
    });
    return;
  }
  const status = requestedStatus;
  const currency = data.currency === 'USD' ? 'USD' : 'IDR';
  const requestId=cleanText(data.requestId,100);
  if(requestId&&!/^prop_[a-zA-Z0-9_-]{16,90}$/.test(requestId)){res.status(400).json({success:false,error:'Invalid quotation request ID.'});return;}
  const newProposal = {
    id: requestId||`prop_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    slug: slugifyFinanceRecord(data.slug || ((data.company || data.clientName || 'proposal') + '-' + (data.title || data.proposalNumber || 'record'))),
    proposalNumber: cleanText(data.proposalNumber || `PROP-KAPI-${new Date().getFullYear()}-${crypto.randomInt(1000, 1000000)}`, 80),
    title: cleanText(data.title || 'Digital Engineering Proposal', 240),
    clientId:cleanText(data.clientId,120),
    sourceLeadId:cleanText(data.sourceLeadId,120),
    clientName: cleanText(data.clientName || 'Prospective Client', 160),
    company: cleanText(data.company, 200),
    dealId: cleanText(data.dealId, 120),
    projectId: cleanText(data.projectId, 120),
    items,
    subtotal,
    discount,
    taxPercent,
    tax,
    total,
    currency,
    validityPeriod: cleanText(data.validityPeriod || '30 Days', 80),
    paymentTerms: cleanText(data.paymentTerms || '50% Upfront, 50% on Delivery', 300),
    owner: req.user!.name || req.user!.username,
    status,
    notes: cleanText(data.notes, 3000),
    createdDate: new Date().toISOString().split('T')[0],
    sentDate: data.sentDate || null,
    approvedDate: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if(getDataSourceMode()==='postgres'){try{const proposal=await postgresProposalRepository.create(newProposal,makeAuditEntry(req,'PROPOSAL_CREATED','Created quotation draft.'),scoped?req.user!.id:undefined);res.json({success:true,proposal});}catch(error){quotationWorkflowError(res,error);}return;}

  if (!db?.proposals) db!.proposals = [];
  db!.proposals.unshift(newProposal);
  saveDatabase(db!);

  recordAuditLog({
    action: 'PROPOSAL_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created proposal ${newProposal.proposalNumber} for ${newProposal.clientName} (Total: ${newProposal.total}).`,
    severity: 'info'
  });

  res.json({ success: true, proposal: newProposal });
}

apiRouter.get('/sales/quotations/:id',requireAuth,requireSalesManagementOrOfficer,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Quotation source unavailable.'});return;}
 const officer=hasAssignedSales(req.user);
 const proposal=officer?await postgresProposalRepository.findBySalesOwner(req.params.id,req.user!.id):await postgresProposalRepository.findById(req.params.id);
 if(!proposal){res.status(404).json({success:false,error:'Quotation not found.'});return;}res.json({success:true,proposal});
});
apiRouter.put('/crm/proposals/:id', requireAuth, requirePermission('canManageCrm'), updateQuotationDraft);
apiRouter.put('/sales/quotations/:id',requireAuth,requireScopedSales,updateQuotationDraft);
async function updateQuotationDraft(req: AuthenticatedRequest,res:Response):Promise<void>{
  const scoped=req.path.startsWith('/sales/quotations/');
  const { id } = req.params;
  const updates = req.body || {};
  const db = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  const idx = db?.proposals?.findIndex(p => p.id === id) ?? -1;

  if (getDataSourceMode() === 'postgres') {
    const existing = scoped?await postgresProposalRepository.findBySalesOwner(id,req.user!.id):await postgresProposalRepository.findById(id);
    if (!existing) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }
    const items = Array.isArray(updates.items) ? updates.items.slice(0, 100).map((item: any) => ({
      id: cleanText(item?.id || crypto.randomBytes(4).toString('hex'), 80),
      description: cleanText(item?.description, 500),
      quantity: Math.min(100000, Math.max(0, Number(item?.quantity) || 0)),
      unitPrice: Math.min(10_000_000_000, Math.max(0, Number(item?.unitPrice) || 0))
    })).filter((item: any) => item.description && item.quantity > 0) : existing.items;
    if (!items.length) { res.status(400).json({ success: false, error: 'Proposal requires at least one valid line item.' }); return; }
    const subtotal = items.reduce((sum: number, it: any) => sum + Number(it.quantity) * Number(it.unitPrice), 0);
    const discount = updates.discount !== undefined ? Math.min(subtotal, Math.max(0, Number(updates.discount) || 0)) : existing.discount;
    const taxPercent = explicitTaxPercent(updates.taxPercent !== undefined ? updates.taxPercent : existing.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this quotation.'});return;}
    const taxableAmount = Math.max(0, subtotal - discount);
    const tax = Math.round(taxableAmount * (taxPercent / 100));
    const total = taxableAmount + tax;
    const patch = pickFields(updates, scoped?['title','currency','validityPeriod','paymentTerms','notes']:['proposalNumber','title','clientName','company','dealId','projectId','currency','validityPeriod','paymentTerms','status','notes','sentDate']);
    if (patch.proposalNumber !== undefined && !/^[A-Za-z0-9._/-]{1,80}$/.test(String(patch.proposalNumber))) { res.status(400).json({ success: false, error: 'Invalid proposal number.' }); return; }
    for (const key of ['title','clientName','company','dealId','projectId','validityPeriod','paymentTerms','notes'] as const) if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 300);
    if (patch.currency !== undefined && !['IDR','USD'].includes(String(patch.currency))) { res.status(400).json({ success: false, error: 'Invalid proposal currency.' }); return; }
    if (patch.status !== undefined && !['Draft','Internal Review','Sent','Approved','Rejected','Accepted'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid proposal status.' }); return; }
    if (['Approved', 'Rejected'].includes(String(patch.status)) && !Boolean(req.user!.permissions?.canApproveBudgets) && req.user!.stakeholderType !== 'Master' && !isMasterAdministrator(req.user)) {
      res.status(403).json({ success: false, error: 'Proposal approval status requires approval permission.' });
      return;
    }
    if (patch.status === 'Accepted' && String(existing.status) !== 'Accepted') {
      res.status(409).json({ success: false, error: 'Customer acceptance must use the evidence-backed quotation workflow.' });
      return;
    }
    if (patch.sentDate !== undefined && patch.sentDate !== null && !isValidDate(patch.sentDate)) { res.status(400).json({ success: false, error: 'Invalid proposal sent date.' }); return; }
    let proposal;
    try {
      proposal = await postgresProposalRepository.update(id, { ...patch, expectedVersion:Number(updates.expectedVersion), items, subtotal, discount, taxPercent, tax, total }, makeAuditEntry(req, 'PROPOSAL_UPDATED', `Updated proposal ${id}.`),scoped?req.user!.id:undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Proposal could not be updated.';
      if (message === 'ACCEPTED_PROPOSAL_IMMUTABLE') { res.status(409).json({ success: false, error: 'Accepted proposals cannot be reopened or moved to another status.' }); return; }
      if (message === 'ACCEPTED_PROPOSAL_WORKFLOW_ONLY') { res.status(409).json({ success: false, error: 'Customer acceptance must use the evidence-backed quotation workflow.' }); return; }
      quotationWorkflowError(res,error);return;
    }
    res.json({ success: true, proposal }); return;
  }

  if (idx === -1) {
    res.status(404).json({ success: false, error: 'Proposal not found.' });
    return;
  }

  const existing = db!.proposals[idx];

  if (updates.status !== undefined) {
    const requestedStatus = String(updates.status);
    if (!['Draft','Internal Review','Sent','Approved','Rejected','Accepted'].includes(requestedStatus)) {
      res.status(400).json({ success: false, error: 'Invalid proposal status.' });
      return;
    }
    if (['Approved', 'Rejected'].includes(requestedStatus) && !isMasterAdministrator(req.user) && !req.user!.permissions?.canApproveBudgets) {
      res.status(403).json({ success: false, error: 'Proposal approval status requires approval permission.' });
      return;
    }
    if (requestedStatus === 'Accepted' && String(existing.status) !== 'Accepted') {
      res.status(409).json({ success: false, error: 'Customer acceptance must use the evidence-backed quotation workflow.' });
      return;
    }
    if (String(existing.status) === 'Accepted' && requestedStatus !== 'Accepted') {
      res.status(409).json({ success: false, error: 'Accepted proposals cannot be reopened or moved to another status.' });
      return;
    }
    if (['Approved','Rejected'].includes(requestedStatus) && String(existing.status) === requestedStatus) {
      res.status(409).json({ success: false, error: 'Proposal is already in the requested approval state.' });
      return;
    }
    if (['Approved','Rejected'].includes(requestedStatus) && !['Draft','Internal Review','Sent'].includes(String(existing.status))) {
      res.status(409).json({ success: false, error: 'Invalid proposal approval transition.' });
      return;
    }
  }

  const items = Array.isArray(updates.items) ? updates.items.slice(0, 100).map((item: any) => ({
    id: cleanText(item?.id || crypto.randomBytes(4).toString('hex'), 80),
    description: cleanText(item?.description, 500),
    quantity: Math.min(100000, Math.max(0, Number(item?.quantity) || 0)),
    unitPrice: Math.min(10_000_000_000, Math.max(0, Number(item?.unitPrice) || 0))
  })).filter((item: any) => item.description && item.quantity > 0) : existing.items;
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ success: false, error: 'Proposal requires at least one valid line item.' });
    return;
  }
  const subtotal = items.reduce((sum: number, it: any) => sum + (Number(it.quantity) * Number(it.unitPrice)), 0);
  const discount = updates.discount !== undefined ? Math.min(subtotal, Math.max(0, Number(updates.discount) || 0)) : (existing.discount || 0);
  const taxPercent = explicitTaxPercent(updates.taxPercent !== undefined ? updates.taxPercent : existing.taxPercent);
  if(taxPercent===null){res.status(400).json({success:false,error:'Enter an explicit tax percentage (0–100) for this quotation.'});return;}
  const taxableAmount = Math.max(0, subtotal - discount);
  const tax = Math.round(taxableAmount * (taxPercent / 100));
  const total = taxableAmount + tax;
  const patch = pickFields(updates, ['proposalNumber','title','clientName','company','dealId','projectId','currency','validityPeriod','paymentTerms','status','notes','sentDate']);
  if (patch.proposalNumber !== undefined && !/^[A-Za-z0-9._/-]{1,80}$/.test(String(patch.proposalNumber))) {
    res.status(400).json({ success: false, error: 'Invalid proposal number.' });
    return;
  }
  for (const key of ['title','clientName','company','dealId','projectId','validityPeriod','paymentTerms','notes'] as const) {
    if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'notes' ? 3000 : 300);
  }
  if (patch.currency !== undefined && !['IDR','USD'].includes(String(patch.currency))) {
    res.status(400).json({ success: false, error: 'Invalid proposal currency.' });
    return;
  }
  if (patch.status !== undefined && !['Draft','Internal Review','Sent','Approved','Rejected','Accepted'].includes(String(patch.status))) {
    res.status(400).json({ success: false, error: 'Invalid proposal status.' });
    return;
  }
  if (patch.status === 'Accepted' && String(existing.status) !== 'Accepted') {
    res.status(409).json({ success: false, error: 'Customer acceptance must use the evidence-backed quotation workflow.' });
    return;
  }
  if (['Approved', 'Rejected'].includes(String(patch.status)) && !Boolean(req.user!.permissions?.canApproveBudgets) && !isMasterAdministrator(req.user)) {
    res.status(403).json({ success: false, error: 'Proposal approval status requires approval permission.' });
    return;
  }
  if (patch.sentDate !== undefined && patch.sentDate !== null && !isValidDate(patch.sentDate)) {
    res.status(400).json({ success: false, error: 'Invalid proposal sent date.' });
    return;
  }
  db!.proposals[idx] = {
    ...existing,
    ...patch,
    items,
    subtotal,
    discount,
    taxPercent,
    tax,
    total,
    updatedAt: new Date().toISOString()
  };

  saveDatabase(db!);
  recordAuditLog({
    action: 'PROPOSAL_UPDATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Updated proposal ${db!.proposals[idx].proposalNumber}.`,
    severity: 'info'
  });
  res.json({ success: true, proposal: db!.proposals[idx] });
}

apiRouter.post('/crm/proposals/:id/approve', requireAuth, requireFinanceApprovalOwner, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    try{const approved=await postgresProposalRepository.approve(id,makeAuditEntry(req,'PROPOSAL_APPROVED','Approved reviewed quotation.'),Number(req.body?.version));res.json({success:true,proposal:approved});}catch(error){quotationWorkflowError(res,error);}return;
  }
  const db = getDatabase();
  const prop = (db.proposals || []).find(p => p.id === id);
  if (!prop) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }

  if (!['Draft','Internal Review','Sent'].includes(String(prop.status))) {
    res.status(409).json({ success: false, error: 'Only draft, internal review, or sent proposals can be approved.' });
    return;
  }
  prop.status = 'Approved';
  prop.approvedDate = new Date().toISOString().split('T')[0];
  prop.updatedAt = new Date().toISOString();
  saveDatabase(db);

  recordAuditLog({
    action: 'PROPOSAL_APPROVED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Approved proposal ${prop.proposalNumber}.`,
    severity: 'info'
  });

  res.json({ success: true, proposal: prop });
});

apiRouter.post('/crm/proposals/:id/convert-to-invoice', requireAuth, requirePermission('canManageInvoices'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const current = await postgresProposalRepository.findById(id);
    if (!current) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }
    try {
      const invoice = await postgresProposalRepository.convertToInvoice(id, makeAuditEntry(req, 'PROPOSAL_CONVERTED_TO_INVOICE', `Converted proposal ${current.proposalNumber} to invoice.`, 'info'));

      res.json({ success: true, invoice, proposal: await postgresProposalRepository.findById(id) });
    } catch (error) {
      res.status(409).json({ success: false, error: error instanceof Error ? error.message : 'Proposal could not be converted to invoice.' });
    }
    return;
  }
  const db = getDatabase();
  const prop = (db.proposals || []).find(p => p.id === id);
  if (!prop) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }
  if (!['Draft','Internal Review','Sent','Approved'].includes(String(prop.status))) {
    res.status(409).json({ success: false, error: 'Proposal cannot be converted to an invoice in its current status.' });
    return;
  }
  const proposalClientId = String(prop.clientId || '').trim();
  const proposalProjectId = String(prop.projectId || '').trim();
  if (proposalClientId && !(db.clients || []).some((client: any) => String(client.id) === proposalClientId)) {
    res.status(409).json({ success: false, error: 'Proposal client not found.' });
    return;
  }
  if (proposalProjectId) {
    const proposalProject = (db.projects || []).find((project: any) => String(project.id) === proposalProjectId);
    if (!proposalProject) { res.status(409).json({ success: false, error: 'Proposal project not found.' }); return; }
    const projectClientId = String(proposalProject.clientId || '').trim();
    if (proposalClientId && projectClientId && proposalClientId !== projectClientId) {
      res.status(409).json({ success: false, error: 'Proposal project does not belong to the selected client.' });
      return;
    }
  }

  const year = new Date().getFullYear();
  let invoiceNumber = `INV-KAPI-${year}-${crypto.randomInt(1000, 1000000)}`;
  while (db.invoices.some((invoice: any) => invoice.invoiceNumber === invoiceNumber)) {
    invoiceNumber = `INV-KAPI-${year}-${crypto.randomInt(1000, 1000000)}`;
  }
  const newInvoice = {
    id: `inv_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    invoiceNumber,
    clientName: prop.clientName,
    clientCompany: prop.company || prop.clientName,
    clientEmail: '',
    issueDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'draft',
    items: prop.items,
    subtotal: prop.subtotal,
    taxPercent: prop.taxPercent,
    taxAmount: prop.tax,
    total: prop.total,
    amountPaid: 0,
    balanceDue: prop.total,
    payments: [],
    notes: `Generated from Proposal ${prop.proposalNumber}. Terms: ${prop.paymentTerms}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.invoices.unshift(newInvoice);
  prop.status = 'Accepted';
  prop.updatedAt = new Date().toISOString();
  saveDatabase(db);

  recordAuditLog({
    action: 'PROPOSAL_CONVERTED_TO_INVOICE',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Converted proposal ${prop.proposalNumber} to invoice ${newInvoice.invoiceNumber}.`,
    severity: 'info'
  });

  res.json({ success: true, invoice: newInvoice, proposal: prop });
});

apiRouter.delete('/crm/proposals/:id', requireAuth, requirePermission('canManageCrm'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const existing = await postgresProposalRepository.findById(id);
    if (!existing) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }
    let deleted: boolean;
    try {
      deleted = await postgresProposalRepository.delete(id, makeAuditEntry(req, 'PROPOSAL_DELETED', `Deleted proposal ${existing.proposalNumber}.`, 'warning'));
    } catch (error) {
      if (error instanceof Error && error.message === 'PROPOSAL_DELETE_RESTRICTED') {
        res.status(409).json({ success: false, error: 'Only Draft proposals can be deleted.' });
        return;
      }
      throw error;
    }
    if (!deleted) { res.status(404).json({ success: false, error: 'Proposal not found.' }); return; }
        res.json({ success: true, message: 'Proposal deleted.' });
    return;
  }
  const db = getDatabase();
  db.proposals = (db.proposals || []).filter(p => p.id !== id);
  saveDatabase(db);
  res.json({ success: true, message: 'Proposal deleted.' });
});

// ----------------------------------------------------
// 14. PROJECT TASKS & TIME TRACKING (PARTS 16, 17, 18)
// ----------------------------------------------------

// JSON data mode historically stored some tasks inside projects and others in the
// top-level task register. Keep both old and new records readable while new writes
// synchronize both representations. PostgreSQL already uses the tasks table as the
// canonical source and joins it into projects through the repositories.
function mergeJsonProjectTasks(project: any, globalTasks: any[]): any[] {
  const projectId = String(project?.id || '');
  const projectName = String(project?.name || project?.title || 'Untitled project');
  const clientName = String(project?.clientCompany || project?.clientName || '');
  const byId = new Map<string, any>();
  const nested = Array.isArray(project?.tasks) ? project.tasks : [];
  nested.forEach((task: any) => {
    const id = String(task?.id || '');
    if (!id) return;
    byId.set(id, {
      ...task,
      projectId: projectId,
      projectName: String(task?.projectName || projectName),
      clientName: String(task?.clientName || clientName),
      assignee: String(task?.assignee || task?.assignedTo || ''),
      assignedTo: String(task?.assignedTo || task?.assignee || ''),
    });
  });
  globalTasks.filter((task: any) => String(task?.projectId || '') === projectId).forEach((task: any) => {
    const id = String(task?.id || '');
    if (!id) return;
    byId.set(id, {
      ...(byId.get(id) || {}),
      ...task,
      projectId,
      projectName: String(task?.projectName || projectName),
      clientName: String(task?.clientName || clientName),
      assignee: String(task?.assignee || task?.assignedTo || byId.get(id)?.assignee || ''),
      assignedTo: String(task?.assignedTo || task?.assignee || byId.get(id)?.assignedTo || ''),
    });
  });
  return Array.from(byId.values());
}

function mergeJsonTaskCollection(db: any): any[] {
  const projects = Array.isArray(db?.projects) ? db.projects : [];
  const globalTasks = Array.isArray(db?.tasks) ? db.tasks : [];
  const byId = new Map<string, any>();
  projects.forEach((project: any) => {
    mergeJsonProjectTasks(project, globalTasks).forEach((task: any) => {
      const id = String(task?.id || '');
      if (id) byId.set(id, task);
    });
  });
  globalTasks.filter((task: any) => !String(task?.projectId || '')).forEach((task: any) => {
    const id = String(task?.id || '');
    if (id) byId.set(id, { ...(byId.get(id) || {}), ...task });
  });
  return Array.from(byId.values()).sort((a: any, b: any) =>
    String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''))
  );
}

function canManageTimeLogsAcrossProjects(user:StoredUser):boolean{return canManageProjectPortfolio(user);}

async function listProjectsForTimeLogOptions(): Promise<any[]> {
  if (getDataSourceMode() === 'postgres') return await postgresProjectRepository.list();
  const db = getDatabase();
  const globalTasks = Array.isArray(db.tasks) ? db.tasks : [];
  return (Array.isArray(db.projects) ? db.projects : []).map((project: any) => ({
    ...project,
    tasks: mergeJsonProjectTasks(project, globalTasks),
  }));
}

function removeJsonProjectTask(db: any, taskId: string, exceptProjectId = ''): void {
  (Array.isArray(db?.projects) ? db.projects : []).forEach((project: any) => {
    const projectId = String(project?.id || '');
    if (projectId === exceptProjectId || !Array.isArray(project?.tasks)) return;
    const next = project.tasks.filter((task: any) => String(task?.id || '') !== taskId);
    if (next.length !== project.tasks.length) {
      project.tasks = next;
      project.updatedAt = new Date().toISOString();
    }
  });
}

function upsertJsonProjectTask(db: any, input: any, previousProjectId = ''): void {
  const taskId = String(input?.id || '');
  const projectId = String(input?.projectId || '');
  if (!taskId) return;
  if (previousProjectId && previousProjectId !== projectId) removeJsonProjectTask(db, taskId, projectId);
  const project = (Array.isArray(db?.projects) ? db.projects : []).find((item: any) => String(item?.id || '') === projectId);
  if (!project) return;
  if (!Array.isArray(project.tasks)) project.tasks = [];
  const index = project.tasks.findIndex((task: any) => String(task?.id || '') === taskId);
  const linked = {
    ...(index >= 0 ? project.tasks[index] : {}),
    ...input,
    projectId,
    projectName: String(input?.projectName || project.name || project.title || ''),
    clientName: String(input?.clientName || project.clientCompany || project.clientName || ''),
    assignedTo: String(input?.assignedTo || input?.assignee || ''),
  };
  if (index >= 0) project.tasks[index] = linked;
  else project.tasks.push(linked);
  project.updatedAt = String(input?.updatedAt || new Date().toISOString());
}

apiRouter.get('/projects/tasks', requireAuth, requireAnyPermission('canManageKanbanTasks', 'canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const tasks = getDataSourceMode() === 'postgres'
    ? await postgresTaskRepository.list()
    : mergeJsonTaskCollection(getDatabase());
  res.json({success:true,tasks:filterTaskRecords(tasks,await projectRecordScope(req.user!))});
});

apiRouter.post('/projects/tasks', requireAuth, requirePermission('canManageKanbanTasks'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const taskData = req.body || {};
  const scope=await projectRecordScope(req.user!);
  const dueDate = String(taskData.dueDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const estimatedHours = normalizeNumber(taskData.estimatedHours ?? 8, 0, 10000, 8);
  const actualHours = normalizeNumber(taskData.actualHours ?? 0, 0, 10000, 0);
  const priority = validTaskPriority(String(taskData.priority)) ? String(taskData.priority) : 'medium';
  const status = ['todo','in_progress','review','done'].includes(String(taskData.status)) ? String(taskData.status) : 'todo';
  if (!taskData.title || !isValidDate(dueDate) || estimatedHours === null || actualHours === null) {
    res.status(400).json({ success: false, error: 'Task title, due date, and valid hour values are required.' }); return;
  }
  const requestId=cleanText(taskData.requestId,120);
  if(requestId&&!/^[A-Za-z0-9_-]{12,120}$/.test(requestId)){res.status(400).json({success:false,error:'Invalid task request ID.'});return;}
  if(taskData.dependencyIds!==undefined&&(!Array.isArray(taskData.dependencyIds)||taskData.dependencyIds.length>50)){res.status(400).json({success:false,error:'Invalid task dependencies.'});return;}
  const newTask = {
    id: requestId?'task_'+crypto.createHash('sha256').update(req.user!.id+'|'+requestId).digest('hex').slice(0,40):`task_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    requestId:requestId||undefined,executionVersion:1,dependencyIds:taskData.dependencyIds||[],milestoneId:cleanText(taskData.milestoneId,120),
    title: cleanText(taskData.title, 240),
    projectId: cleanText(taskData.projectId, 120),
    projectName: cleanText(taskData.projectName || 'General Delivery', 200),
    assignee: cleanText(taskData.assignee || req.user!.name || req.user!.username, 160),
    reporter: req.user!.name || req.user!.username,
    priority, status, dueDate, estimatedHours, actualHours,
    tags: normalizeStringArray(Array.isArray(taskData.tags) && taskData.tags.length ? taskData.tags : ['Sprint'], 30, 80),
    subtasks: Array.isArray(taskData.subtasks) ? taskData.subtasks.slice(0, 50) : [],
    description: cleanText(taskData.description, 3000),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (getDataSourceMode() === 'postgres') {
    try {
      const task = await postgresTaskRepository.create(newTask, makeAuditEntry(req, 'TASK_CREATED', `Created task "${newTask.title}".`),scope);
      res.json({ success: true, task: scope.all?task:scopedTaskRecord(task) }); return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Task could not be created.';
      res.status(message === 'Project not found.' ? 404 : message === 'ASSIGNEE_NOT_FOUND' ? 400 : ['PROJECT_SCOPE_DENIED','TASK_SCOPE_DENIED'].includes(message)?403:409).json({ success: false, error: message }); return;
    }
  }
  const db = getDatabase();
  const taskProjectId = String(newTask.projectId || '');
  const taskProject = taskProjectId
    ? (Array.isArray(db.projects) ? db.projects : []).find((project: any) => String(project?.id || '') === taskProjectId)
    : undefined;
  if(!scope.all&&(!taskProject||!canReadProjectRecord({...taskProject,tasks:mergeJsonProjectTasks(taskProject,db.tasks||[])},scope)||!scope.identities.includes(newTask.assignee.trim().toLowerCase()))){res.status(403).json({success:false,error:'Task creation restricted to your assigned projects and account.'});return;}
  if (taskProjectId && !taskProject) {
    res.status(404).json({ success: false, error: 'Project not found.' });
    return;
  }
  if (!Array.isArray(db.tasks)) db.tasks = [];
  db.tasks.unshift(newTask);
  if (taskProject) {
    upsertJsonProjectTask(db, { ...newTask, assignedTo: newTask.assignee }, '');
  }
  saveDatabase(db);
  recordAuditLog({ action: 'TASK_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created task "${newTask.title}".`, severity: 'info' });
  res.json({ success: true, task: newTask });
});

apiRouter.put('/projects/tasks/:id', requireAuth, requirePermission('canManageKanbanTasks'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates = req.body || {};
  const scope=await projectRecordScope(req.user!);
  const patch = pickFields(updates, ['title','description','projectId','projectName','assignee','priority','status','dueDate','estimatedHours','actualHours','tags','subtasks','updatedAt','dependencyIds','milestoneId']);
  for (const key of ['title','description','projectId','projectName','assignee'] as const) if (patch[key] !== undefined) patch[key] = cleanText(patch[key], key === 'description' ? 3000 : 240);
  if (patch.status !== undefined && !['todo','in_progress','review','done'].includes(String(patch.status))) { res.status(400).json({ success: false, error: 'Invalid task status.' }); return; }
  if (patch.priority !== undefined && !validTaskPriority(String(patch.priority))) { res.status(400).json({ success: false, error: 'Invalid task priority.' }); return; }
  if (patch.dueDate !== undefined && !isValidDate(patch.dueDate)) { res.status(400).json({ success: false, error: 'Invalid task due date.' }); return; }
  for (const key of ['estimatedHours','actualHours'] as const) {
    if (patch[key] !== undefined) { const numeric = normalizeNumber(patch[key], 0, 10000); if (numeric === null) { res.status(400).json({ success: false, error: `Invalid task hours for ${key}.` }); return; } patch[key] = numeric; }
  }
  if(patch.dependencyIds!==undefined&&(!Array.isArray(patch.dependencyIds)||patch.dependencyIds.length>50)){res.status(400).json({success:false,error:'Invalid task dependencies.'});return;}
  if(patch.milestoneId!==undefined)patch.milestoneId=cleanText(patch.milestoneId,120);
  if (patch.tags !== undefined) patch.tags = normalizeStringArray(patch.tags, 30, 80);
  if (patch.subtasks !== undefined) patch.subtasks = Array.isArray(patch.subtasks) ? patch.subtasks.slice(0, 50) : [];
  if (getDataSourceMode() === 'postgres') {
    try {
      const task = await postgresTaskRepository.update(id, patch, makeAuditEntry(req, 'TASK_UPDATED', `Updated task ${id}.`),scope,{required:Boolean(req.user!.accessLevel),input:updates.inlineTime,actorId:req.user!.id});
      if (!task) { res.status(404).json({ success: false, error: 'Task not found.' }); return; }
      res.json({ success: true, task: scope.all?task:scopedTaskRecord(task) }); return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Task could not be updated.';
      res.status(message.includes('modified since') ? 409 : message.endsWith('not found.') ? 404 : ['TASK_SCOPE_DENIED','TASK_MOVE_SCOPE_DENIED'].includes(message)?403:409).json({ success: false, error: message }); return;
    }
  }
  const db = getDatabase();
  if (!Array.isArray(db.tasks)) db.tasks = [];
  const globalIndex = db.tasks.findIndex((task: any) => String(task?.id || '') === id);
  let embeddedTask: any = null;
  let embeddedProjectId = '';
  for (const project of (Array.isArray(db.projects) ? db.projects : [])) {
    const matched = (Array.isArray(project?.tasks) ? project.tasks : []).find((task: any) => String(task?.id || '') === id);
    if (matched) {
      embeddedTask = { ...matched, projectId: String(project.id || ''), projectName: String(project.name || project.title || '') };
      embeddedProjectId = String(project.id || '');
      break;
    }
  }
  const existingTask = globalIndex >= 0 ? db.tasks[globalIndex] : embeddedTask;
  if (!existingTask) { res.status(404).json({ success: false, error: 'Task not found.' }); return; }
  if(!scope.all&&!isTaskAssignedToScope(existingTask,scope)){res.status(404).json({success:false,error:'Task not found.'});return;}
  if(!scope.all&&((patch.projectId!==undefined&&patch.projectId!==existingTask.projectId)||(patch.assignee!==undefined&&!scope.identities.includes(String(patch.assignee).trim().toLowerCase())))){res.status(403).json({success:false,error:'Task cannot be moved or reassigned.'});return;}
  const previousProjectId = String(existingTask.projectId || embeddedProjectId || '');
  const nextProjectId = String(patch.projectId !== undefined ? patch.projectId : previousProjectId);
  if (nextProjectId && !(Array.isArray(db.projects) ? db.projects : []).some((project: any) => String(project?.id || '') === nextProjectId)) {
    res.status(404).json({ success: false, error: 'Project not found.' });
    return;
  }
  const nextTask = {
    ...existingTask,
    ...patch,
    projectId: nextProjectId,
    projectName: String(patch.projectName || existingTask.projectName || (Array.isArray(db.projects) ? db.projects : []).find((project: any) => String(project?.id || '') === nextProjectId)?.name || ''),
    updatedAt: new Date().toISOString(),
  };
  if (globalIndex >= 0) db.tasks[globalIndex] = nextTask;
  else db.tasks.unshift(nextTask);
  upsertJsonProjectTask(db, { ...nextTask, assignedTo: String(nextTask.assignedTo || nextTask.assignee || '') }, previousProjectId);
  saveDatabase(db);
  recordAuditLog({ action: 'TASK_UPDATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Updated task ${id}.`, severity: 'info' });
  res.json({ success: true, task: nextTask });
});

apiRouter.delete('/projects/tasks/:id', requireAuth, requirePermission('canManageKanbanTasks'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!canRemoveProjectTask(req.user)){res.status(403).json({success:false,error:'Only authorized project management can remove tasks.'});return;}
  const { id } = req.params;
  const scope=await projectRecordScope(req.user!);
  if (getDataSourceMode() === 'postgres') {
    try {
      const deleted = await postgresTaskRepository.delete(id, makeAuditEntry(req, 'TASK_DELETED', `Deleted task ${id}.`, 'warning'),scope);
      if (!deleted) { res.status(404).json({ success: false, error: 'Task not found.' }); return; }
    } catch (error) {
      if (error instanceof Error && ['TASK_HAS_TIME_LOGS','TASK_DEPENDENCY_IN_USE','TASK_PROJECT_REVIEW_LOCKED'].includes(error.message)) {
        res.status(409).json({ success: false, error: error.message==='TASK_DEPENDENCY_IN_USE'?'Task is a prerequisite for another task.':error.message==='TASK_PROJECT_REVIEW_LOCKED'?'This project is locked during review or closure.':'Task has time logs and cannot be deleted.' });
        return;
      }
      throw error;
    }
    res.json({ success: true, message: 'Task deleted.' }); return;
  }
  const db = getDatabase();
  if(!scope.all&&!mergeJsonTaskCollection(db).some((task:any)=>String(task.id)===id&&isTaskAssignedToScope(task,scope))){res.status(404).json({success:false,error:'Task not found.'});return;}
  const existsGlobally = (Array.isArray(db.tasks) ? db.tasks : []).some((task: any) => String(task?.id || '') === id);
  const existsInProject = (Array.isArray(db.projects) ? db.projects : []).some((project: any) =>
    (Array.isArray(project?.tasks) ? project.tasks : []).some((task: any) => String(task?.id || '') === id)
  );
  if (!existsGlobally && !existsInProject) { res.status(404).json({ success: false, error: 'Task not found.' }); return; }
  if ((Array.isArray(db.timeLogs) ? db.timeLogs : []).some((log: any) => String(log?.taskId || '') === id)) {
    res.status(409).json({ success: false, error: 'Task has time logs and cannot be deleted.' });
    return;
  }
  db.tasks = (Array.isArray(db.tasks) ? db.tasks : []).filter((task: any) => String(task?.id || '') !== id);
  removeJsonProjectTask(db, id);
  saveDatabase(db);
  recordAuditLog({ action: 'TASK_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted task ${id}.`, severity: 'warning' });
  res.json({ success: true, message: 'Task deleted.' });
});

// Time Tracking
apiRouter.get('/projects/timelog-options', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const scope=await projectRecordScope(req.user!);
  const canSeeAllProjects = scope.all;
  const projects = await listProjectsForTimeLogOptions();
  const options = projects.flatMap((project: any) => {
    const tasks = Array.isArray(project?.tasks) ? project.tasks : [];
    const visibleTasks = canSeeAllProjects
      ? tasks
      : tasks.filter((task: any) => isTaskAssignedToScope(task,scope));
    if (!canSeeAllProjects && visibleTasks.length === 0) return [];
    return [{
      id: String(project.id || ''),
      name: String(project.name || project.title || 'Untitled project'),
      tasks: visibleTasks.map((task: any) => ({
        id: String(task.id || ''),
        title: String(task.title || 'Untitled task'),
      })).filter((task: { id: string; title: string }) => task.id),
    }];
  });
  res.json({ success: true, projects: options });
});

function requireTimesheetSource(_req:AuthenticatedRequest,res:Response,next:express.NextFunction){if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Timesheet workflow requires PostgreSQL.'});return;}next();}
function requireTimesheetReviewer(req:AuthenticatedRequest,res:Response,next:express.NextFunction){if(!canManageProjectPortfolio(req.user)){res.status(403).json({success:false,error:'Timesheet reviewer access denied.'});return;}next();}
function timesheetError(e:unknown,res:Response){if(e instanceof TimesheetConflict){res.status(409).json({success:false,error:e.message});return;}throw e;}
apiRouter.get('/timesheets/my',requireAuth,requireTimesheetSource,async(req:AuthenticatedRequest,res)=>{try{res.json({success:true,...await postgresTimesheetRepository.read(req.user!.id,req.query.week)});}catch(e){timesheetError(e,res);}});
apiRouter.post('/timesheets/my/submit',requireAuth,requireTimesheetSource,async(req:AuthenticatedRequest,res)=>{try{const sheet=await postgresTimesheetRepository.submit(req.user!.id,req.body?.week,req.body?.version,makeAuditEntry(req,'TIMESHEET_SUBMITTED','Weekly timesheet submitted.'));res.json({success:true,sheet});}catch(e){timesheetError(e,res);}});
apiRouter.get('/timesheets/control',requireAuth,requireTimesheetSource,requireTimesheetReviewer,async(req:AuthenticatedRequest,res)=>{try{res.json({success:true,sheets:await withHistoryUsernames(await postgresTimesheetRepository.list(req.query.week))});}catch(e){timesheetError(e,res);}});
apiRouter.get('/timesheets/control/:member',requireAuth,requireTimesheetSource,requireTimesheetReviewer,async(req:AuthenticatedRequest,res)=>{try{const result=await postgresTimesheetRepository.read(req.params.member,req.query.week);if(!result.sheet){res.status(404).json({success:false,error:'Timesheet has not been submitted.'});return;}res.json({success:true,...result,sheet:(await withHistoryUsernames([result.sheet]))[0]});}catch(e){timesheetError(e,res);}});
apiRouter.post('/timesheets/control/:member/review',requireAuth,requireTimesheetSource,requireTimesheetReviewer,async(req:AuthenticatedRequest,res)=>{try{res.json({success:true,sheet:await postgresTimesheetRepository.review(req.params.member,req.body?.week,req.body||{},makeAuditEntry(req,'TIMESHEET_REVIEWED','Weekly timesheet reviewed.'))});}catch(e){timesheetError(e,res);}});
apiRouter.get('/projects/time-handoffs/my',requireAuth,requireAnyPermission('canManageKanbanTasks','canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Task time source unavailable.'});return;}
 res.json({success:true,items:await listDeferredTaskTime(req.user!.id)});
});
apiRouter.put('/projects/time-handoffs/:id',requireAuth,requireAnyPermission('canManageKanbanTasks','canManageProjects'),async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Task time source unavailable.'});return;}
 try{res.json({success:true,...await resolveDeferredTaskTime(req.params.id,req.user!.id,req.body||{},makeAuditEntry(req,'TASK_DEFERRED_TIME_RESOLVED','Resolved assigned task time.'))});}catch(error){const code=error instanceof Error?error.message:'';res.status(code==='TASK_TIME_NOT_FOUND'?404:409).json({success:false,error:code==='TIMESHEET_PERIOD_PROTECTED'?'Timesheet is submitted or locked. Use the correction workflow.':code.startsWith('TASK_TIME_')?code:'Time entry could not be confirmed.'});}
});
apiRouter.get('/projects/timelogs', requireAuth, requireAnyPermission('canManageKanbanTasks', 'canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const timeLogs = getDataSourceMode() === 'postgres' ? await postgresTimeLogRepository.list() : getDatabase().timeLogs || [];
  res.json({success:true,timeLogs:filterTimeLogRecords(timeLogs,await projectRecordScope(req.user!))});
});

apiRouter.post('/projects/timelogs', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const logData = req.body || {};
  const durationMinutes = normalizeNumber(logData.durationMinutes ?? 60, 1, 1440, 60);
  const date = String(logData.date || new Date().toISOString().slice(0, 10));
  if (durationMinutes === null || !isValidDate(date)) {
    res.status(400).json({ success: false, error: 'Valid duration and date are required for a time entry.' });
    return;
  }

  const scope=await projectRecordScope(req.user!);
  const canLogAnyProject=scope.all;
  let taskId = cleanText(logData.taskId, 120);
  let projectId = cleanText(logData.projectId, 120);
  let projectName = cleanText(logData.projectName || 'General', 200);

  if (!canLogAnyProject && !taskId) {
    res.status(403).json({ success: false, error: 'Select a task assigned to your account before logging work time.' });
    return;
  }

  if (taskId) {
    const task = getDataSourceMode() === 'postgres'
      ? await postgresTaskRepository.findById(taskId)
      : mergeJsonTaskCollection(getDatabase()).find((item: any) => String(item?.id || '') === taskId);
    if (!task) {
      res.status(404).json({ success: false, error: 'Task not found.' });
      return;
    }
    const taskProjectId = String((task as any).projectId || (task as any).project_id || '');
    if (projectId && !taskProjectId) {
      res.status(400).json({ success: false, error: 'A task without a project cannot be logged against a different project.' });
      return;
    }
    if (projectId && taskProjectId !== projectId) {
      res.status(400).json({ success: false, error: 'Task does not belong to the selected project.' });
      return;
    }
    if (!canLogAnyProject && !taskProjectId) {
      res.status(403).json({ success: false, error: 'Only assigned project tasks can be tracked for your account.' });
      return;
    }
    if (!canLogAnyProject && !isTaskAssignedToScope(task,scope)) {
      res.status(403).json({ success: false, error: 'You can only log time against tasks assigned to your account.' });
      return;
    }
    if (!projectId) projectId = taskProjectId;
    if (!projectName || projectName === 'General') {
      projectName = String((task as any).projectName || 'Project');
    }
    if (!String((task as any).projectName || '').trim() && taskProjectId) {
      const project = getDataSourceMode() === 'postgres'
        ? await postgresProjectRepository.findById(taskProjectId)
        : (Array.isArray(getDatabase().projects) ? getDatabase().projects : []).find((item: any) => String(item?.id || '') === taskProjectId);
      if (project) projectName = String((project as any).name || (project as any).title || projectName);
    }
  }

  if (!projectId) {
    res.status(400).json({ success: false, error: 'A valid project or task is required for a time entry.' });
    return;
  }

  const newLog = {
    id: `tim_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    projectId,
    projectName,
    taskId,
    taskTitle: cleanText(logData.taskTitle, 240),
    user: req.user!.name || req.user!.username,
    userId: req.user!.id,
    durationMinutes,
    billable: logData.billable !== undefined ? Boolean(logData.billable) : true,
    date,
    notes: cleanText(logData.notes, 2000),
    createdAt: new Date().toISOString()
  };

  if (getDataSourceMode() === 'postgres') {
    try {
      const timeLog = await postgresTimeLogRepository.create(newLog, makeAuditEntry(req, 'TIMELOG_CREATED', `Created ${durationMinutes} minute time entry for ${newLog.projectName}.`, 'info'),scope.all?undefined:scope.userId);
      res.json({ success: true, timeLog }); return;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Time entry could not be created.';
      res.status(message.endsWith('not found.') ? 404 : message==='TIMELOG_SCOPE_DENIED'?403:409).json({ success: false, error: message }); return;
    }
  }
  const db = getDatabase();
  if (!db.timeLogs) db.timeLogs = []; db.timeLogs.unshift(newLog); saveDatabase(db);
  recordAuditLog({ action: 'TIMELOG_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created ${durationMinutes} minute time entry for ${newLog.projectName}.`, severity: 'info' });
  res.json({ success: true, timeLog: newLog });
});

apiRouter.delete('/projects/timelogs/:id', requireAuth, requireAnyPermission('canManageKanbanTasks', 'canManageProjects'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const canManageAllTimeLogs=canManageProjectPortfolio(req.user);
  const hasMasterTimeLogAuthority = isMasterAdministrator(req.user);
  if (getDataSourceMode() === 'postgres') {
    const existing = await postgresTimeLogRepository.findById(id);
    if (!existing) { res.status(404).json({ success: false, error: 'Time entry not found.' }); return; }
    if (!canManageAllTimeLogs && !hasMasterTimeLogAuthority && String(existing.userId || '') !== String(req.user!.id)) {
      res.status(403).json({ success: false, error: 'You can only delete your own time entries.' });
      return;
    }
    let deleted:boolean;try{deleted=await postgresTimeLogRepository.delete(id, makeAuditEntry(req, 'TIMELOG_DELETED', `Deleted time entry ${id}.`, 'warning'),canManageAllTimeLogs?undefined:req.user!.id);}catch(e){if((e as any)?.message==='TIMESHEET_PERIOD_PROTECTED'){res.status(409).json({success:false,error:'Submitted, approved or locked timesheet entries cannot be deleted.'});return;}throw e;}
    if (!deleted) { res.status(404).json({ success: false, error: 'Time entry not found.' }); return; }
    res.json({ success: true, message: 'Time entry deleted.' }); return;
  }
  const db = getDatabase(); const existing = (db.timeLogs || []).find(t => t.id === id);
  if (!existing) { res.status(404).json({ success: false, error: 'Time entry not found.' }); return; }
  if (!canManageAllTimeLogs && String(existing.userId || '') !== String(req.user!.id)) {
    res.status(403).json({ success: false, error: 'You can only delete your own time entries.' });
    return;
  }
  db.timeLogs = (db.timeLogs || []).filter(t => t.id !== id); saveDatabase(db);
  recordAuditLog({ action: 'TIMELOG_DELETED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Deleted time entry ${id}.`, severity: 'warning' });
  res.json({ success: true, message: 'Time entry deleted.' });
});

// ----------------------------------------------------
// 15. APPROVALS CENTER (PART 24)
// ----------------------------------------------------

apiRouter.get('/approvals', requireAuth, requireAnyPermission('canApproveBudgets', 'canManageProjects', 'canViewFinancials'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!canManageProjectPortfolio(req.user)&&!req.user!.permissions?.canApproveBudgets&&!req.user!.permissions?.canViewFinancials){res.status(403).json({success:false,error:'Approval access denied.'});return;}
  if (getDataSourceMode() === 'postgres') {
    const approvals = await postgresApprovalRepository.list();
    res.json({ success: true, approvals:approvals.filter(item=>isMasterAdministrator(req.user)||req.user!.permissions?.canViewFinancials||!['Invoice','Expense'].includes(String(item.type))) });
    return;
  }
  const db = getDatabase();
  res.json({ success: true, approvals: (db.approvals || []).filter(item=>isMasterAdministrator(req.user)||req.user!.permissions?.canViewFinancials||!['Invoice','Expense'].includes(String(item.type))) });
});

apiRouter.post('/approvals', requireAuth, requireAnyPermission('canManageProjects', 'canApproveBudgets'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(!canManageProjectPortfolio(req.user)&&!req.user!.permissions?.canApproveBudgets&&!req.user!.permissions?.canViewFinancials){res.status(403).json({success:false,error:'Approval access denied.'});return;}
  const data = req.body || {};
  const type = String(data.type || 'Invoice').trim();
  if (!['Invoice','Proposal','Project','Expense'].includes(type)) {
    res.status(400).json({ success: false, error: 'Unsupported approval type.' });
    return;
  }
  if (['Invoice','Expense'].includes(type) && !mayRecordFinance(req.user)) {res.status(403).json({success:false,error:'Finance recording access required.'});return;}
  const referenceId = String(data.referenceId || '').trim().slice(0, 120);
  const title = String(data.title || 'Approval Request').trim().slice(0, 200);
  const reason = String(data.reason || 'Standard operational review').trim().slice(0, 2000);
  const riskLevel = ['Low', 'Medium', 'High', 'Critical'].includes(String(data.riskLevel)) ? String(data.riskLevel) : 'Low';
  const value = Number(data.value);
  if (!title || !reason || !Number.isFinite(value) || value < 0) {
    res.status(400).json({ success: false, error: 'Approval title, reason, and a valid non-negative value are required.' });
    return;
  }
  const referenceTableByType: Record<string, string> = {
    Invoice: 'invoices', Proposal: 'proposals', Project: 'projects', Expense: 'expenses'
  };
  const referenceTable = referenceTableByType[type];
  const jsonDb = getDataSourceMode() === 'json' ? getDatabase() : undefined;
  if (jsonDb) {
    const referenceRows = (jsonDb as any)?.[referenceTable] || [];
    if (!referenceRows.some((row: any) => String(row.id) === referenceId)) {
      res.status(409).json({ success: false, error: 'Approval reference not found.' });
      return;
    }
  }

  const newApproval = {
    id: `appr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    type, referenceId, title,
    requesterId: req.user!.id,
    requester: req.user!.name || req.user!.username,
    requesterRole: req.user!.role,
    value, date: new Date().toISOString().split('T')[0],
    reason, riskLevel, status: 'Pending', createdAt: new Date().toISOString()
  };
  if (getDataSourceMode() === 'postgres') {
    let approval;
    try {
      approval = await postgresApprovalRepository.create(newApproval, makeAuditEntry(req, 'APPROVAL_CREATED', `Created approval request "${title}" for ${value}.`, riskLevel === 'Critical' ? 'critical' : riskLevel === 'High' ? 'warning' : 'info'));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Approval request could not be created.';
      if (message.includes('reference is required') || message.includes('reference not found')) {
        res.status(409).json({ success: false, error: message });
        return;
      }
      throw error;
    }
    // The approval transaction has queued the internal notification.

    res.status(201).json({ success: true, approval });
    return;
  }
  const db = getDatabase();
  if (!db.approvals) db.approvals = [];
  db.approvals.unshift(newApproval);
  pushNotification(db, { title: 'Approval request pending', message: `${newApproval.title} requires an independent review.`, type: 'approval', severity: riskLevel === 'Critical' ? 'critical' : riskLevel === 'High' ? 'warning' : 'info', linkUrl: '/admin/approvals' });
  saveDatabase(db);
  recordAuditLog({ action: 'APPROVAL_CREATED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Created approval request "${title}" for ${value}.`, severity: riskLevel === 'Critical' ? 'critical' : riskLevel === 'High' ? 'warning' : 'info' });
  res.status(201).json({ success: true, approval: newApproval });
});

apiRouter.post('/approvals/:id/action', requireAuth, requirePermission('canApproveBudgets'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const action = String(req.body?.action || '');
  const notes = String(req.body?.notes || '').trim().slice(0, 2000);
  const allowedActions = new Set(['Approve', 'Reject', 'Request Changes']);
  if (!allowedActions.has(action)) {
    res.status(400).json({ success: false, error: 'Invalid approval action.' });
    return;
  }
  if (getDataSourceMode() === 'postgres') {
    const item = await postgresApprovalRepository.findById(id);
    if (!item) { res.status(404).json({ success: false, error: 'Approval item not found.' }); return; }
    if (item.status !== 'Pending') { res.status(409).json({ success: false, error: 'This approval request has already been resolved.' }); return; }
    if (['Invoice','Expense'].includes(String(item.type)) && !isFinanceApprovalOwner(req.user)) {res.status(403).json({success:false,error:'Finance approval owner required.'});return;}
    if (item.requesterId === req.user!.id) {
      await writeAuditLog(makeAuditEntry(req, 'APPROVAL_SELF_ACTION_BLOCKED', `Blocked self-approval action "${action}" on approval item "${item.title}".`, 'warning'));
      res.status(403).json({ success: false, error: 'Maker-checker control: the requester cannot approve or reject their own request.' });
      return;
    }
    const status = action === 'Approve' ? 'Approved' : action === 'Reject' ? 'Rejected' : 'Changes Requested';
    let updated;
    try {
      updated = await postgresApprovalRepository.action(id, status, req.user!, notes, makeAuditEntry(req, `APPROVAL_${action.toUpperCase().replace(/ /g, '_')}`, `${action} decision executed for approval item "${item.title}".`, action === 'Reject' ? 'warning' : 'info'));
    } catch (error) {
      if (error instanceof Error && error.message === 'APPROVAL_SELF_ACTION_BLOCKED') {
        await writeAuditLog(makeAuditEntry(
          req,
          'APPROVAL_SELF_ACTION_BLOCKED',
          'Blocked self-approval action "' + action + '" on approval item "' + item.title + '".',
          'warning'
        ));
        res.status(403).json({ success: false, error: 'Maker-checker control: the requester cannot approve or reject their own request.' });
        return;
      }
      throw error;
    }

    res.json({ success: true, approval: updated });
    return;
  }
  const db = getDatabase();
  const item = (db.approvals || []).find(a => a.id === id);
  if (!item) { res.status(404).json({ success: false, error: 'Approval item not found.' }); return; }
  if (item.status !== 'Pending') { res.status(409).json({ success: false, error: 'This approval request has already been resolved.' }); return; }
    if (['Invoice','Expense'].includes(String(item.type)) && !isFinanceApprovalOwner(req.user)) {res.status(403).json({success:false,error:'Finance approval owner required.'});return;}
  let requesterId = item.requesterId;
  if (!requesterId && item.requester) {
    const legacyRequester = db.users.find(u => u.name === item.requester || u.username === item.requester);
    requesterId = legacyRequester?.id;
  }
  if (requesterId && requesterId === req.user!.id) {
    recordAuditLog({ action: 'APPROVAL_SELF_ACTION_BLOCKED', actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `Blocked self-approval action "${action}" on approval item "${item.title}".`, severity: 'warning' });
    res.status(403).json({ success: false, error: 'Maker-checker control: the requester cannot approve or reject their own request.' });
    return;
  }
  if (requesterId) item.requesterId = requesterId;
  item.status = action === 'Approve' ? 'Approved' : action === 'Reject' ? 'Rejected' : 'Changes Requested';
  item.reviewedById = req.user!.id; item.reviewedBy = req.user!.name || req.user!.username; item.reviewedAt = new Date().toISOString(); item.reviewNotes = notes;
  saveDatabase(db);
  recordAuditLog({ action: `APPROVAL_${action.toUpperCase().replace(/ /g, '_')}`, actor: req.user!.username, actorRole: req.user!.role, ip: req.ip, userAgent: req.headers['user-agent'] as string, details: `${action} decision executed for approval item "${item.title}".`, severity: action === 'Reject' ? 'warning' : 'info' });
  res.json({ success: true, approval: item });
});
// ----------------------------------------------------
// 16. DOCUMENTS & ASSET VAULT
// ----------------------------------------------------

const PRIVATE_DOCUMENT_DIR = process.env.KAPITECH_DATA_DIR
  ? path.join(path.resolve(process.env.KAPITECH_DATA_DIR), 'private-documents')
  : path.join(process.env.HOME || process.cwd(), '.kapitech-ams-data', 'private-documents');

const DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/zip',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'
]);

function humanFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function publicDocument(document: any): any {
  const { storageKey, ownerUserId, accessUserIds, ...safeDocument } = document || {};
  if (safeDocument.sourceType === 'private_file' && safeDocument.status === 'ready') {
    safeDocument.downloadUrl = `/api/documents/${encodeURIComponent(String(safeDocument.id))}/content`;
  }
  return safeDocument;
}

function canAccessDocument(req: AuthenticatedRequest, document: any, projectIds: ReadonlySet<string>): boolean {
  if (!req.user) return false;
  if (isMasterAdministrator(req.user))return true;
  if(document?.relatedEntity==='Vendor'&&!canViewConfidentialVendorRates(req.user))return false;
  if(isRecruitmentDocument(document)&&!canManageApplicants(req.user))return false;
  if(document?.relatedEntity==='Project'&&!canManageProjectPortfolio(req.user)&&!projectIds.has(String(document.relatedId||'')))return false;

  // Publicly uploaded documents contain client/candidate-submitted data and must
  // never inherit the broad legacy document fallback. Restrict them to CRM or
  // technical administrators unless an explicit ACL grants access.
  if (isPublicLeadUpload(document)&&!isRecruitmentDocument(document)) {
    if (!req.user.permissions?.canManageCrm && !req.user.permissions?.canAccessServerAndApi) return false;
  }

  const ownerUserId = String(document?.ownerUserId || '');
  const accessUserIds = Array.isArray(document?.accessUserIds)
    ? document.accessUserIds.map((id: unknown) => String(id))
    : [];

  if(req.user.accessLevel&&['Head of Finance','Creative Staff','IT Development Staff','Associate Project Manager','Creative Director','Designer','Developer'].includes(req.user.businessRole||'')){
    if(ownerUserId===req.user.id||accessUserIds.includes(req.user.id))return true;
    return document?.relatedEntity==='Project'&&projectIds.has(String(document.relatedId||''))&&!ownerUserId&&accessUserIds.length===0;
  }
  // Legacy records without an explicit access list keep module-permission access.
  if (!ownerUserId && accessUserIds.length === 0) return (document?.relatedEntity==='Project'&&projectIds.has(String(document.relatedId||'')))||canManageProjectPortfolio(req.user)||Boolean(req.user.permissions?.canManageCrm||req.user.permissions?.canViewFinancials||req.user.permissions?.canAccessServerAndApi);

  return ownerUserId === req.user.id || accessUserIds.includes(req.user.id);
}

export function redactSensitiveAiInput(value: unknown, maxLength = 4000): string {
  let text = String(value ?? '').slice(0, maxLength);

  text = text.replace(
    /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/gi,
    '[REDACTED PRIVATE KEY]'
  );
  text = text.replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, '[REDACTED API TOKEN]');
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, '[REDACTED GOOGLE KEY]');
  text = text.replace(/\b(?:ghp|github_pat)_[A-Za-z0-9_]{20,}\b/g, '[REDACTED GITHUB TOKEN]');
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, 'Bearer [REDACTED TOKEN]');
  text = text.replace(/\b(?:postgres(?:ql)?|mysql):\/\/[^\s]+/gi, '[REDACTED DATABASE URL]');
  text = text.replace(/\b(password|passwd|pwd|secret|token|api[_ -]?key)\s*[:=]\s*[^\s,;]{8,}/gi, '$1=[REDACTED]');
  return text;
}

async function documentProjectIds(req:AuthenticatedRequest):Promise<ReadonlySet<string>>{
  if(!req.user||canManageProjectPortfolio(req.user))return new Set();
  const scope=await projectRecordScope(req.user);
  return new Set((await listProjectsForTimeLogOptions()).filter((p:any)=>canReadProjectRecord(p,scope)).map((p:any)=>String(p.id)));
}
async function requireDocumentObjectAccess(req: AuthenticatedRequest, res: Response, document?: any): Promise<boolean> {
  if (!document) return true;

  if (!canAccessDocument(req, document,await documentProjectIds(req))) {
    void writeAuditLog({
      action: 'DOCUMENT_ACCESS_DENIED',
      actor: req.user?.username || 'anonymous',
      actorRole: req.user?.role || 'visitor',
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: 'Object-level document access denied.',
      severity: 'warning'
    });
    res.status(403).json({ success: false, error: 'Document access denied.' });
    return false;
  }

  return true;
}


const documentAccessMiddleware = requireAnyPermission(
  'canManageProjects',
  'canManageCrm',
  'canViewFinancials',
  'canViewSecurityAuditLogs'
);
const documentMutationMiddleware = requireAnyPermission(
  'canManageProjects',
  'canManageCrm',
  'canAccessServerAndApi'
);

apiRouter.get('/documents', requireAuth, documentAccessMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const documents = getDataSourceMode() === 'postgres'
    ? await postgresDocumentRepository.list()
    : getDatabase().documents || [];
  const projectIds=await documentProjectIds(req);
  const visible=documents.filter((document: any) => canAccessDocument(req, document,projectIds));
  const names=await resolveActorUsernames(visible.map((document:any)=>document.ownerUserId));
  res.json({success:true,documents:visible.map((document:any)=>({...publicDocument(document),ownerUsername:names.get(document.ownerUserId)||null,hasInternalOwner:Boolean(document.ownerUserId)}))});
});

apiRouter.post('/documents', requireAuth, documentMutationMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const data = req.body || {};
  const sourceType = data.url ? 'external_link' : 'private_file';
  const name = cleanText(data.name || 'Document', 240);
  const mimeType = cleanText(data.mimeType || '', 160).toLowerCase();

  if (sourceType === 'external_link') {
    const externalUrl = cleanOptionalUrl(data.url);
    let externalProtocol = '';
    try { externalProtocol = new URL(externalUrl).protocol; } catch {}
    if (!externalUrl || externalProtocol !== 'https:') {
      res.status(400).json({ success: false, error: 'Only valid HTTPS document links are allowed.' });
      return;
    }
  } else if (mimeType && !DOCUMENT_MIME_TYPES.has(mimeType)) {
    res.status(400).json({ success: false, error: 'Unsupported document file type.' });
    return;
  }

  const relatedEntity = cleanText(data.relatedEntity || 'General', 200);
  const relatedId = cleanText(data.relatedId || '', 120);
  if (!['General', 'Client', 'Project', 'Vendor'].includes(relatedEntity)) {
    res.status(400).json({ success: false, error: 'Select a supported document relationship type.' });
    return;
  }

  if (relatedEntity === 'Client' && !req.user!.permissions?.canManageClients && !req.user!.permissions?.canManageCrm && !isMasterAdministrator(req.user)) {
    res.status(403).json({ success: false, error: 'You do not have permission to link documents to client records.' });
    return;
  }
  if (relatedEntity === 'Project' && !req.user!.permissions?.canManageProjects && !req.user!.permissions?.canManageKanbanTasks && !isMasterAdministrator(req.user)) {
    res.status(403).json({ success: false, error: 'You do not have permission to link documents to project records.' });
    return;
  }

  if(relatedEntity==='Project'&&!canManageProjectPortfolio(req.user)&&!(await documentProjectIds(req)).has(relatedId)){res.status(404).json({success:false,error:'Related project not found.'});return;}
  if(relatedEntity==='Vendor'&&(!canViewConfidentialVendorRates(req.user!)||getDataSourceMode()!=='postgres')){res.status(403).json({success:false,error:'Private vendor documents require authorized commercial access.'});return;}
  if (relatedEntity === 'Client' || relatedEntity === 'Project' || relatedEntity==='Vendor') {
    if (!relatedId) {
      res.status(400).json({ success: false, error: 'Select an existing client or project record for this document.' });
      return;
    }

    let relatedRecordExists = false;
    if (getDataSourceMode() === 'postgres') {
      if (relatedEntity === 'Client') {
        relatedRecordExists = Boolean(await postgresClientRepository.findById(relatedId));
      } else if(relatedEntity==='Vendor') {
        relatedRecordExists=Boolean(await postgresVendorRepository.findById(relatedId));
      } else {
        const linkedProjects = await postgresProjectRepository.list();
        relatedRecordExists = linkedProjects.some((project: any) => String(project.id) === relatedId);
      }
    } else {
      const db: any = getDatabase();
      const relatedRecords = relatedEntity === 'Client' ? db.clients : db.projects;
      relatedRecordExists = Array.isArray(relatedRecords)
        && relatedRecords.some((record: any) => String(record.id) === relatedId);
    }

    if (!relatedRecordExists) {
      res.status(404).json({ success: false, error: 'The selected related record was not found or is no longer available.' });
      return;
    }
  } else if (relatedId) {
    res.status(400).json({ success: false, error: 'A related record ID requires a Client or Project relationship type.' });
    return;
  }

  const now = new Date().toISOString();
  const newDoc: any = {
    id: `doc_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`,
    name,
    title: name,
    type: cleanText(data.type || 'Document', 40),
    mimeType,
    size: cleanText(data.size || '0 B', 40),
    sizeBytes: Math.max(0, Math.floor(Number(data.sizeBytes) || 0)),
    category: cleanText(data.category || 'General', 100),
    relatedEntity,
    relatedId,
    owner: req.user!.name || req.user!.username,
    ownerUserId: req.user!.id,
    accessUserIds: [req.user!.id],
    sourceType,
    status: sourceType === 'private_file' ? 'pending_upload' : 'external_link',
    uploadedDate: now.split('T')[0],
    createdAt: now,
    updatedAt: now
  };

  if (sourceType === 'private_file') newDoc.storageKey = crypto.randomBytes(32).toString('hex');
  else newDoc.url = cleanOptionalUrl(data.url);

  let created = newDoc;
  if (getDataSourceMode() === 'postgres') {
    created = await postgresDocumentRepository.create(newDoc, makeAuditEntry(req, 'DOCUMENT_CREATED', `Created document record "${name}" (${sourceType}).`, 'info'));
  } else {
    const db = getDatabase();
    if (!db.documents) db.documents = [];
    db.documents.unshift(newDoc);
    db.documents = db.documents.slice(0, 500);
    saveDatabase(db);
  }

  if (getDataSourceMode() !== 'postgres') recordAuditLog({
    action: 'DOCUMENT_CREATED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Created document record "${name}" (${sourceType}).`,
    severity: 'info'
  });

  res.status(201).json({ success: true, document: publicDocument(created) });
});

apiRouter.put('/documents/:id/content', requireAuth, documentMutationMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const document = getDataSourceMode() === 'postgres'
    ? await postgresDocumentRepository.findById(id)
    : (getDatabase().documents || []).find((item: any) => item.id === id);

  if (!document) {
    res.status(404).json({ success: false, error: 'Document not found.' });
    return;
  }
  if (!await requireDocumentObjectAccess(req, res, document)) return;

  if (document.sourceType !== 'private_file' || !document.storageKey) {
    res.status(409).json({ success: false, error: 'This document is an external link and has no private file content.' });
    return;
  }

  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ success: false, error: 'A non-empty document file is required.' });
    return;
  }
  if (body.length > 25 * 1024 * 1024) {
    res.status(413).json({ success: false, error: 'Document exceeds the 25 MB vault limit.' });
    return;
  }

  const mimeType = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!DOCUMENT_MIME_TYPES.has(mimeType)) {
    res.status(415).json({ success: false, error: 'Unsupported document MIME type.' });
    return;
  }

  const configuredProvider = process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER?.trim().toLowerCase() || '';
  if (isProductionRuntime() && getDataSourceMode() === 'postgres' && configuredProvider !== 's3' && configuredProvider !== 's3-compatible') {
    res.status(503).json({ success: false, error: 'Durable document storage is required for PostgreSQL production mode.' });
    return;
  }

  const storage = getDocumentStorage();
  const nextStorageKey = crypto.randomBytes(32).toString('hex');
  const version = Number(document.storageVersion || 1);
  const postgres = getDataSourceMode() === 'postgres';
  const expected=req.get('if-match');
  if(postgres&&expected!==`"${version}"`){res.status(expected?409:428).json({success:false,error:'Refresh the document version before uploading.'});return;}
  try {
    const encryptedPayload=encryptPrivateDocument(body);
    const storageSha256=crypto.createHash('sha256').update(encryptedPayload).digest('hex');
    const contentSha256=crypto.createHash('sha256').update(body).digest('hex');
    const patch={
      mimeType,type:mimeType.split('/').pop()?.toUpperCase()||document.type||'FILE',
      sizeBytes:body.length,size:humanFileSize(body.length),status:'ready',
      contentSha256,storageSha256,storageKey:nextStorageKey,storageVersion:version+1,
      storageProvider:storage.provider,integrityCheckedAt:new Date().toISOString(),
      updatedAt:new Date().toISOString(),uploadedAt:new Date().toISOString()
    };
    if(postgres)await postgresDocumentRepository.reserveUpload(id,version,nextStorageKey,req.user!.id,patch,
      makeAuditEntry(req,'DOCUMENT_UPLOAD_RESERVED',`Reserved upload for ${id}.`));
    await storage.put(nextStorageKey,encryptedPayload);
    const stored=await storage.get(nextStorageKey);
    if(!stored||crypto.createHash('sha256').update(stored.body).digest('hex')!==storageSha256)throw Error('DOCUMENT_UPLOAD_INTEGRITY_FAILED');
    const audit=makeAuditEntry(req,'DOCUMENT_UPLOADED',`Uploaded private document ${id} (${body.length} bytes).`);
    if(postgres){
      // Recheck current object access before confirmation; uncertain outcomes remain pending.
      const current=await postgresDocumentRepository.findById(id);
      if(!current||!await requireDocumentObjectAccess(req,res,current))return;
      const updated=await postgresDocumentRepository.confirmUpload(id,version,nextStorageKey,req.user!.id,patch,audit);
      res.json({success:true,document:publicDocument(updated)});return;
    }
    const db=getDatabase();
    const index=(db.documents||[]).findIndex((item:any)=>item.id===id);
    if(index<0||Number(db.documents[index].storageVersion||1)!==version){res.status(409).json({success:false,error:'Document changed during upload.'});return;}
    db.documents[index]={...db.documents[index],...patch};
    saveDatabase(db);recordAuditLog(audit);
    res.json({success:true,document:publicDocument(db.documents[index])});
  }catch(error){
    const message=error instanceof Error?error.message:'';
    const conflict=['DOCUMENT_VERSION_CONFLICT','DOCUMENT_UPLOAD_PENDING','DOCUMENT_NOT_FOUND','DOCUMENT_INTEGRITY_REVIEW_REQUIRED','DOCUMENT_UPLOAD_RESERVATION_MISMATCH','DOCUMENT_VENDOR_AGREEMENT_PINNED'].includes(message);
    // Do not delete a potentially committed or partially written object; inspect it in recovery.
    res.status(conflict?409:503).json({success:false,error:conflict?'Document version or pending upload requires review.':'Upload outcome requires verification. Refresh the document before retrying.'});
  }
});

apiRouter.get('/documents/:id/content', requireAuth, documentAccessMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const document = getDataSourceMode() === 'postgres'
    ? await postgresDocumentRepository.findById(id)
    : (getDatabase().documents || []).find((item: any) => item.id === id);

  if (!document) {
    res.status(404).json({ success: false, error: 'Document not found.' });
    return;
  }
  if (!await requireDocumentObjectAccess(req, res, document)) return;

  if (document.sourceType !== 'private_file' || document.status !== 'ready') {
    res.status(409).json({ success: false, error: 'Private document content is not available.' });
    return;
  }

  try {
    if (!/^[a-f0-9]{64}$/.test(String(document.storageSha256||'')) || !/^[a-f0-9]{64}$/.test(String(document.contentSha256||''))) {
      res.status(409).json({success:false,error:'Private document integrity evidence is missing.'});return;
    }
    const storage = getDocumentStorage();
    const stored = await storage.get(document.storageKey);

    if (document.storageSha256 && stored.storageSha256 !== String(document.storageSha256)) {
      if (getDataSourceMode() === 'postgres') {
        await postgresAuditLogRepository.append(makeAuditEntry(
          req,
          'DOCUMENT_INTEGRITY_FAILURE',
          `Storage checksum mismatch for private document "${document.name}".`,
          'critical'
        ));
      } else {
        recordAuditLog({
          action: 'DOCUMENT_INTEGRITY_FAILURE',
          actor: req.user!.username,
          actorRole: req.user!.role,
          ip: req.ip,
          userAgent: req.headers['user-agent'] as string,
          details: `Storage checksum mismatch for private document "${document.name}".`,
          severity: 'critical'
        });
      }
      res.status(409).json({ success: false, error: 'Private document integrity verification failed.' });
      return;
    }

    const content = decryptPrivateDocument(stored.body);
    const actualContentSha256 = crypto.createHash('sha256').update(content).digest('hex');
    if (document.contentSha256 && actualContentSha256 !== String(document.contentSha256)) {
      if (getDataSourceMode() === 'postgres') {
        await postgresAuditLogRepository.append(makeAuditEntry(
          req,
          'DOCUMENT_INTEGRITY_FAILURE',
          `Content checksum mismatch for private document "${document.name}".`,
          'critical'
        ));
      } else {
        recordAuditLog({
          action: 'DOCUMENT_INTEGRITY_FAILURE',
          actor: req.user!.username,
          actorRole: req.user!.role,
          ip: req.ip,
          userAgent: req.headers['user-agent'] as string,
          details: `Content checksum mismatch for private document "${document.name}".`,
          severity: 'critical'
        });
      }
      res.status(409).json({ success: false, error: 'Private document content integrity verification failed.' });
      return;
    }

    if (getDataSourceMode() === 'postgres') {
      await postgresAuditLogRepository.append(makeAuditEntry(
        req,
        'DOCUMENT_DOWNLOADED',
        `Downloaded private document "${document.name}".`,
        'info'
      ));
    } else {
      recordAuditLog({
        action: 'DOCUMENT_DOWNLOADED',
        actor: req.user!.username,
        actorRole: req.user!.role,
        ip: req.ip,
        userAgent: req.headers['user-agent'] as string,
        details: `Downloaded private document "${document.name}".`,
        severity: 'info'
      });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', document.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(String(document.name || 'document'))}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('Content-Length', content.length);
    res.end(content);

  } catch (error) {
    console.error('[Documents] Private download failed:', safeErrorDiagnostic(error));
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: 'Document delivery failed.' });
    }
  }
});

apiRouter.delete('/documents/:id', requireAuth, documentMutationMiddleware, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const document = getDataSourceMode() === 'postgres'
    ? await postgresDocumentRepository.findById(id)
    : (getDatabase().documents || []).find((item: any) => item.id === id);

  if (!document) {
    res.status(404).json({ success: false, error: 'Document not found.' });
    return;
  }
  if (!await requireDocumentObjectAccess(req, res, document)) return;

  if (getDataSourceMode() === 'postgres') {
    try {
      const deleted=await postgresDocumentRepository.delete(id,makeAuditEntry(req,'DOCUMENT_ARCHIVED',`Archived document ${id}; private versions retained.`,'warning'));
      if(!deleted){res.status(404).json({success:false,error:'Document not found.'});return;}
      res.json({success:true,message:'Document removed from the active vault. Private versions retained.',cleanupPending:false});return;
    }catch(error){
      res.status(error instanceof Error&&['DOCUMENT_UPLOAD_PENDING','DOCUMENT_VENDOR_AGREEMENT_PINNED'].includes(error.message)?409:500).json({success:false,error:'Document could not be archived safely.'});return;
    }
  }

  const storageKey = String(document.storageKey || '');
  if (storageKey) {
    try {
      await getDocumentStorage().delete(storageKey);
    } catch (error) {
      console.error('[Documents] Failed to remove private content:', safeErrorDiagnostic(error));
      res.status(500).json({ success: false, error: 'Private document content could not be removed safely.' });
      return;
    }
  }

  const db = getDatabase();
  db.documents = (db.documents || []).filter(d => d.id !== id);
  saveDatabase(db);

  recordAuditLog({
    action: 'DOCUMENT_DELETED',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Deleted document "${document.name}".`,
    severity: 'warning'
  });

  res.json({ success: true, message: 'Document removed.' });
});

apiRouter.get('/system/document-vault/status', requireAuth, requireAnyPermission('canViewSecurityAuditLogs', 'canAccessServerAndApi'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (getDataSourceMode() !== 'postgres') {
    res.json({ success: true, status: { datasource: 'json', objectStorageConfigured: false, integrityMetadata: false, productionReady: false } });return;
  }
  const status=await getDocumentVaultHealth();
  res.json({success:true,status:{datasource:'postgres',...status,productionReady:status.ready}});
});

// ----------------------------------------------------
// 17. SYSTEM BACKUP CONTROLS
// ----------------------------------------------------

const backupAccessMiddleware = requireAnyPermission('canRunDataMigration', 'canAccessServerAndApi');

apiRouter.post('/system/backups', requireAuth, backupAccessMiddleware, (req: AuthenticatedRequest, res: Response): void => {
  if (getDataSourceMode() === 'postgres') {
    const health = getPostgresBackupHealth();
    res.status(health.configured ? 409 : 503).json({
      success: false,
      error: health.configured
        ? 'PostgreSQL backups are managed by the configured backup provider; trigger them through the provider or operations scheduler.'
        : 'PostgreSQL backup provider is not configured. Configure the managed backup/DR service before production cutover.',
      backup: health
    });
    return;
  }

  try {
    const backup = createDatabaseBackup(true);
    if (!backup) {
      res.status(404).json({ success: false, error: 'No persistent database file exists yet.' });
      return;
    }

    recordAuditLog({
      action: 'DATABASE_BACKUP_CREATED',
      actor: req.user!.username,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `Created a manual encrypted database backup (${backup.sizeBytes} bytes).`,
      severity: 'info'
    });

    res.json({
      success: true,
      backup: {
        createdAt: backup.createdAt,
        sizeBytes: backup.sizeBytes
      }
    });
  } catch (error) {
    console.error('[Backup] Manual backup failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Database backup could not be created.' });
  }
});

apiRouter.get('/system/backups/download', requireAuth, backupAccessMiddleware, (req: AuthenticatedRequest, res: Response): void => {
  if (getDataSourceMode() === 'postgres') {
    res.status(409).json({
      success: false,
      error: 'JSON backup download is disabled in PostgreSQL mode. Use the configured PostgreSQL backup provider or operations export process.'
    });
    return;
  }

  try {
    const backup = createDatabaseBackup(true);
    if (!backup) {
      res.status(404).json({ success: false, error: 'No persistent database file exists yet.' });
      return;
    }

    const dataDir = process.env.KAPITECH_DATA_DIR
      ? path.resolve(process.env.KAPITECH_DATA_DIR)
      : path.join(process.env.HOME || process.cwd(), '.kapitech-ams-data');
    const backupDir = process.env.KAPITECH_DB_BACKUP_DIR
      ? path.resolve(process.env.KAPITECH_DB_BACKUP_DIR)
      : path.join(dataDir, 'backups');
    const candidates = listDatabaseBackups();
    const latest = candidates[0];
    if (!latest) {
      res.status(404).json({ success: false, error: 'Backup file is not available.' });
      return;
    }

    const backupPath = path.join(backupDir, latest.name);
    if (!fs.existsSync(backupPath)) {
      res.status(404).json({ success: false, error: 'Backup file is not available.' });
      return;
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(latest.name)}`);
    res.sendFile(backupPath);
    recordAuditLog({
      action: 'DATABASE_BACKUP_DOWNLOADED',
      actor: req.user!.username,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: `Downloaded encrypted database backup "${latest.name}".`,
      severity: 'warning'
    });
  } catch (error) {
    console.error('[Backup] Encrypted backup download failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Database backup download failed.' });
  }
});

apiRouter.get('/system/backups/integrity', requireAuth, backupAccessMiddleware, (req: AuthenticatedRequest, res: Response): void => {
  if (getDataSourceMode() === 'postgres') {
    const health = getPostgresBackupHealth();
    res.status(health.integrity.valid ? 200 : 409).json({ success: health.integrity.valid, integrity: health.integrity, backup: health });
    return;
  }

  try {
    const integrity = verifyDatabaseBackupIntegrity();
    res.status(integrity.valid ? 200 : 409).json({
      success: integrity.valid,
      integrity
    });
  } catch (error) {
    console.error('[Backup] Backup integrity check failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Database backup integrity status is unavailable.' });
  }
});

apiRouter.get('/system/backups', requireAuth, backupAccessMiddleware, (req: AuthenticatedRequest, res: Response): void => {
  if (getDataSourceMode() === 'postgres') {
    const health = getPostgresBackupHealth();
    res.json({
      success: true,
      backups: health.latestBackupAt ? [{ createdAt: health.latestBackupAt, sizeBytes: null }] : [],
      provider: health.provider,
      configured: health.configured,
      retentionDays: health.retentionDays,
      rpoMinutes: health.rpoMinutes,
      rtoMinutes: health.rtoMinutes,
      encryptedAtRest: true,
      privateDocumentEncryption: true,
      restoreVerified: health.integrity.restoreVerified,
      restoreVerifiedAt: health.integrity.restoreVerifiedAt
    });
    return;
  }

  try {
    const backups = listDatabaseBackups().map(backup => ({
      createdAt: backup.createdAt,
      sizeBytes: backup.sizeBytes
    }));
    res.json({
      success: true,
      backups,
      retention: Math.min(30, Math.max(3, Math.floor(Number(process.env.KAPITECH_DB_BACKUP_RETENTION || 14) || 14))),
      encryptedAtRest: isDataEncryptionEnabled(),
      privateDocumentEncryption: isDataEncryptionEnabled()
    });
  } catch (error) {
    console.error('[Backup] Backup listing failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Database backup status is unavailable.' });
  }
});

apiRouter.get('/system/security/status', requireAuth, requireAnyPermission('canViewSecurityAuditLogs', 'canAccessServerAndApi'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const postgresMode = getDataSourceMode() === 'postgres';
    const users = postgresMode?[]:(Array.isArray(getDatabase().users)?getDatabase().users:[]);
    const mfaEvidence=postgresMode?await postgresMfaEvidence():null;
    const activeUserCount=mfaEvidence?mfaEvidence.activeUserCount:users.filter(user=>user.status==='active').length;
    const mfaEnabledCount=mfaEvidence?mfaEvidence.enabledCount:users.filter(user=>user.status==='active'&&user.mfaEnabled&&user.mfaSecret).length;
    const backupHealth = postgresMode ? getPostgresBackupHealth() : null;
    const backups = postgresMode ? [] : listDatabaseBackups();
    const latestBackup = backups[0];
    const latestBackupAgeMs = latestBackup ? Math.max(0, Date.now() - new Date(latestBackup.createdAt).getTime()) : null;
    const backupIntegrity = postgresMode
      ? backupHealth!.integrity
      : verifyDatabaseBackupIntegrity();

    res.json({
      success: true,
      status: {
        encryptionAtRest: postgresMode ? providerEncryptionEvidence().reviewedEvidence : isDataEncryptionEnabled(),
        encryptionProviderEvidence:postgresMode?providerEncryptionEvidence():null,
        privateDocumentEncryption: isDataEncryptionEnabled(),
        mfaRequired: true,
        activeUserCount,
        mfaEnabledCount,
        mfaCoveragePercent: activeUserCount > 0 ? Math.round((mfaEnabledCount / activeUserCount) * 100) : 100,
        backupProvider: postgresMode ? backupHealth!.provider : 'json-local',
        backupConfigured: postgresMode ? backupHealth!.configured : backups.length > 0,
        backupCount: postgresMode ? (backupHealth!.latestBackupAt ? 1 : 0) : backups.length,
        latestBackupAt: postgresMode ? backupHealth!.latestBackupAt : (latestBackup?.createdAt || null),
        latestBackupAgeMinutes: postgresMode ? backupHealth!.latestBackupAgeMinutes : (latestBackupAgeMs === null ? null : Math.round(latestBackupAgeMs / 60000)),
        backupFresh: postgresMode ? backupHealth!.backupFresh : (latestBackupAgeMs !== null && latestBackupAgeMs <= 24 * 60 * 60 * 1000),
        backupIntegrity,
        restoreVerified: postgresMode ? backupHealth!.integrity.restoreVerified : null,
        restoreVerifiedAt: postgresMode ? backupHealth!.integrity.restoreVerifiedAt : null,
        rpoMinutes: postgresMode ? backupHealth!.rpoMinutes : null,
        rtoMinutes: postgresMode ? backupHealth!.rtoMinutes : null,
        retentionDays: postgresMode ? backupHealth!.retentionDays : null
      }
    });
  } catch (error) {
    console.error('[Security] Security posture check failed:', safeErrorDiagnostic(error));
    res.status(500).json({ success: false, error: 'Security posture status is unavailable.' });
  }
});

// ----------------------------------------------------
// 17. PRODUCTION READINESS GATE
// ----------------------------------------------------

// Server-owned read-only policy/reference projections, not editable settings.
apiRouter.get('/system/settings/effective/:key',requireAuth,requirePermission('canAccessServerAndApi'),rateLimitAuthenticated(60,60*1000),async(req:AuthenticatedRequest,res:Response)=>{
 res.set('Cache-Control','no-store');
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Effective settings source unavailable.'});return;}
 if(!/^[a-z0-9-]{1,48}$/.test(req.params.key)){res.status(404).json({success:false,error:'Settings worksheet not found.'});return;}
 const policy=await settingsEffectivePolicy(req.params.key);
 if(!policy){res.status(404).json({success:false,error:'Settings worksheet not found.'});return;}
 res.json({success:true,policy});
});
apiRouter.get('/system/integration-diagnostics',requireAuth,(req:AuthenticatedRequest,res:Response,next:express.NextFunction)=>{if(req.user?.accessLevel==='Technical'&&req.user.businessRole==='Systems Engineer'){next();return;}return requirePermission('canAccessServerAndApi')(req,res,next);},async(req:AuthenticatedRequest,res:Response):Promise<void>=>{
  res.set('Cache-Control','no-store');
  const evidence:LocalIntegrationEvidence={postgres:getDataSourceMode()==='postgres'};
  try{evidence.encryptionOk=isDataEncryptionEnabled();}catch{}
  try{const backup=getPostgresBackupHealth();evidence.backupConfigured=backup.configured;evidence.backupVerified=backup.backupFresh&&backup.integrity.valid&&backup.integrity.restoreVerified;}catch{}
  if(evidence.postgres){
    await Promise.allSettled([
      (async()=>{evidence.databaseOk=(await checkPostgresConnection()).ok;})(),
      (async()=>{const required=await loadPostgresMigrations();const applied=(await getPostgresPool().query('SELECT version,checksum FROM schema_migrations')).rows;const checks=new Map(applied.map(r=>[r.version,r.checksum]));evidence.migrationsOk=required.length>0&&checks.size===required.length&&required.every(r=>checks.get(r.version)===r.checksum);})(),
      (async()=>{const {rows}=await getPostgresPool().query("SELECT count(*) FILTER(WHERE delivered_at IS NULL AND delivery_status<>'reviewed' AND (delivery_status IN ('failed','uncertain') OR created_at<NOW()-interval '15 minutes'))::int AS stale FROM notification_outbox");evidence.outboxOk=true;evidence.outboxStale=Number(rows[0].stale);})(),
      (async()=>{const settings=await postgresNotificationSettingsRepository.get();evidence.notificationSettings={telegramConfigured:Boolean(settings.telegramChatId?.trim()),emailConfigured:Boolean(settings.targetEmail?.trim()&&settings.formspreeEndpoint?.trim()),telegramRequested:settings.isTelegramActive,emailRequested:settings.isEmailActive};})(),
      (async()=>{await getPostgresPool().query('SELECT 1 FROM cms_settings LIMIT 1');evidence.cmsOk=true;})(),
      (async()=>{evidence.reference=await readReviewedReference();})()
    ]);
  }
  res.json({success:true,...integrationDiagnostics(process.env,evidence)});
});

apiRouter.get('/system/production-readiness', requireAuth, requireAnyPermission('canViewSecurityAuditLogs', 'canAccessServerAndApi'), async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if(getDataSourceMode()!=='postgres'){
    res.status(409).json({success:false,productionReady:false,gates:{runtime:false,encryption:false,relationalReconciliation:false,postgres:false,migrations:false,mfa:false,backupDr:false,documentStorage:false,notifications:false,auditLog:false,schemaIsolation:false},
      status:{datasource:'json',reason:'Production cutover requires KAPITECH_DATA_SOURCE=postgres.'}});return;
  }
  // Each evidence source is isolated. A broken provider, SQL query or key must
  // never erase the other status fields or turn missing evidence into readiness.
  const safeCheck=async<T extends {ready:boolean}>(name:string,check:()=>Promise<T>|T):Promise<T|{ready:false;error:string}>=>{
    try{return await check();}catch(error){console.error('[Readiness] '+name+' unavailable:',safeErrorDiagnostic(error));return {ready:false,error:name+' evidence is unavailable.'};}
  };
  const checks=await Promise.all([
    safeCheck('Runtime',()=>({ready:isProductionRuntime()&&/^https:\/\//i.test(String(process.env.APP_URL||'').trim())&&process.env.KAPITECH_DATA_SOURCE==='postgres',nodeEnvProduction:isProductionRuntime(),appUrlHttps:/^https:\/\//i.test(String(process.env.APP_URL||'').trim()),dataSourcePostgres:true})),
    safeCheck('Encryption',()=>{const providerEncryption=providerEncryptionEvidence(),key=isDataEncryptionEnabled();return {ready:key&&providerEncryption.reviewedEvidence,configured:key&&providerEncryption.reviewedEvidence,providerReview:providerEncryption,applicationKeyConfigured:key,algorithm:'AES-256-GCM'};}),
    safeCheck('PostgreSQL',async()=>{const result=await checkPostgresConnection();return {...result,ready:result.ok};}),
    safeCheck('Migrations',async()=>{
      const [rowsResult,requiredResult]=await Promise.allSettled([getPostgresPool().query<{version:string;checksum:string}>('SELECT version, checksum FROM schema_migrations ORDER BY version'),loadPostgresMigrations()]);
      const appliedMigrations=rowsResult.status==='fulfilled'?rowsResult.value.rows:[],required=requiredResult.status==='fulfilled'?requiredResult.value:[];
      const appliedMigrationChecksums=Object.fromEntries(appliedMigrations.map(r=>[r.version,r.checksum]));
      const requiredMigrationChecksums=Object.fromEntries(required.map(m=>[m.version,m.checksum]));
      const migrationVersionComplete=rowsResult.status==='fulfilled'&&requiredResult.status==='fulfilled'&&required.length>0&&required.length===appliedMigrations.length&&required.every(m=>Object.hasOwn(appliedMigrationChecksums,m.version));
      const migrationChecksumComplete=migrationVersionComplete&&required.every(m=>requiredMigrationChecksums[m.version]===appliedMigrationChecksums[m.version]);
      const databaseIdentity=rowsResult.status==='fulfilled'?(await getPostgresPool().query('SELECT datname,oid::text AS oid FROM pg_database WHERE datname=current_database()')).rows[0]:null;
      const databaseBinding=databaseIdentity?migrationReviewBinding(databaseIdentity.datname,databaseIdentity.oid):'';
      const releaseSha256=migrationReleaseFingerprint(required);
      const reviewedVariants=required.filter(m=>appliedMigrationChecksums[m.version]!==m.checksum&&hasReviewedMigrationVariant({version:m.version,applied:appliedMigrationChecksums[m.version],required:m.checksum,requiredCount:required.length,databaseBinding,releaseSha256})).map(m=>m.version);
      const migrationComplete=migrationChecksumComplete||(migrationVersionComplete&&required.every(m=>m.checksum===appliedMigrationChecksums[m.version]||reviewedVariants.includes(m.version)));
      return {ready:migrationComplete,requiredMigrationCount:required.length,required:required.map(m=>m.version),applied:appliedMigrations.map(r=>r.version),checksumComplete:migrationChecksumComplete,reviewedVariants,databaseBinding,releaseSha256,complete:migrationComplete,error:rowsResult.status==='rejected'||requiredResult.status==='rejected'?'Migration inventory unavailable.':null};
    }),
    safeCheck('MFA',postgresMfaEvidence),
    safeCheck('Backup and recovery',()=>{const backup=getPostgresBackupHealth();const backupDrReady = Boolean(backup.configured && backup.backupFresh && backup.integrity.valid && backup.integrity.restoreVerified);return {...backup,ready:backupDrReady};}),
    safeCheck('Document vault',getDocumentVaultHealth),
    safeCheck('Notifications',async()=>{
      const notificationSettings=await postgresNotificationSettingsRepository.get();
      const telegramConfigured=!notificationSettings.isTelegramActive||Boolean(process.env.KAPITECH_TELEGRAM_BOT_TOKEN?.trim()&&(process.env.KAPITECH_TELEGRAM_CHAT_ID?.trim()||notificationSettings.telegramChatId?.trim()));
      const emailNotificationConfigured=!notificationSettings.isEmailActive||Boolean(notificationSettings.targetEmail?.trim()&&notificationSettings.formspreeEndpoint?.trim());
      const {rows}=await getPostgresPool().query("SELECT count(*) FILTER(WHERE delivered_at IS NULL AND delivery_status<>'reviewed' AND (delivery_status IN ('failed','uncertain') OR created_at<NOW()-interval '15 minutes'))::int AS stale FROM notification_outbox");
      const notificationsReady = !notificationSettings.isTelegramActive&&!notificationSettings.isEmailActive;
      return {ready:notificationsReady&&Number(rows[0].stale)===0,telegramActive:notificationSettings.isTelegramActive,telegramConfigured,emailActive:notificationSettings.isEmailActive,emailConfigured:emailNotificationConfigured,staleInternalEvents:Number(rows[0].stale)};
    }),
    safeCheck('Audit log',async()=>{const result=await postgresAuditLogRepository.verifyChain();return {...result,ready:result.valid&&result.checked>0};}),
    safeCheck('Schema isolation',async()=>{const result=await inspectSchemaIsolation(getPostgresPool());return {...result,ready:result.valid};}),
    safeCheck('Relational reconciliation',async()=>{
    const reconciliationVerifiedAt = process.env.KAPITECH_RELATIONAL_RECONCILIATION_VERIFIED_AT?.trim() || '';
    const reconciliationSourceSha256 = process.env.KAPITECH_RELATIONAL_RECONCILIATION_SOURCE_SHA256?.trim().toLowerCase() || '';
    const reconciliationDate = reconciliationVerifiedAt ? new Date(reconciliationVerifiedAt) : null;
    const reconciliationMode=process.env.KAPITECH_RELATIONAL_RECONCILIATION_MODE?.trim()||'encrypted-json';
    if(reconciliationMode==='postgres-native'){
      // Explicit PostgreSQL-to-PostgreSQL path for existing deployed AMS. Never
      // fall back to a JSON import or declare parity without actual reviewed evidence.
      const pool=getPostgresPool();
      const [identity,inventory,runs,required]=await Promise.all([
        pool.query<{datname:string;oid:string}>('SELECT datname,oid::text AS oid FROM pg_database WHERE datname=current_database()'),
        pool.query<{version:string;checksum:string;applied_at:Date|string}>('SELECT version,checksum,applied_at FROM schema_migrations'),
        pool.query<{id:string;source_kind:string;source_sha256:string;status:string;completed_at:Date|string|null;report:unknown;latest_at:Date|string}>(
          "SELECT id, source_kind, source_sha256, status, completed_at, report, GREATEST(COALESCE(completed_at, started_at), started_at) AS latest_at FROM migration_runs WHERE source_kind = 'postgres-native' ORDER BY latest_at DESC, id DESC LIMIT 2"),
        loadPostgresMigrations()
      ]);
      const row=runs.rows[0],db=identity.rows[0];
      if(row&&runs.rows[1]&&new Date(row.latest_at).getTime()===new Date(runs.rows[1].latest_at).getTime())return {ready:false,complete:false,sourceKind:'postgres-native',reason:'Ambiguous latest native reconciliation runs.'};
      if(!row||!db||!row.completed_at)return {ready:false,complete:false,sourceKind:'postgres-native',reason:'Reviewed native PostgreSQL reconciliation run is missing.'};
      let report=row.report;
      if(typeof report==='string'){try{report=JSON.parse(report);}catch{return {ready:false,complete:false,sourceKind:'postgres-native',reason:'Native reconciliation report is invalid.'};}}
      const result=readNativeReconciliationEvidence({
        production:isProductionRuntime(),databaseBinding:migrationReviewBinding(db.datname,db.oid),
        required,applied:inventory.rows.map(m=>({version:String(m.version),checksum:String(m.checksum).trim().toLowerCase()})),
        sourceSha256:reconciliationSourceSha256,verifiedAt:reconciliationVerifiedAt,now:Date.now(),
        targetMigrationAppliedAt:new Date(Math.max(...inventory.rows.map(m=>new Date(m.applied_at).getTime()))).toISOString(),
        run:{id:row.id,sourceKind:row.source_kind,rowSourceSha256:String(row.source_sha256||'').trim().toLowerCase(),status:row.status,completedAt:new Date(row.completed_at).toISOString(),report}
      });
      // Return only gate verdict/bindings, not evidence contents or reviewer IDs.
      return {ready:result.valid,complete:result.valid,sourceKind:'postgres-native',sourceBound:result.sourceBound,historyBound:result.historyBound,reviewBound:result.reviewBound,reason:result.reason||null};
    }
    if(reconciliationMode!=='encrypted-json')return {ready:false,complete:false,reason:'Unsupported relational reconciliation source kind.'};

    const reconciliationSignoffReady = Boolean(
      reconciliationDate &&
      !Number.isNaN(reconciliationDate.getTime()) &&
      reconciliationDate.getTime() <= Date.now() &&
      /^[0-9a-f]{64}$/.test(reconciliationSourceSha256)
    );

    let latestReconciliation: {
      id: string;
      status: string;
      sourceKind: string | null;
      completedAt: string | null;
      sourceSha256: string | null;
      rowSourceSha256: string | null;
      checks: Record<string, boolean>
    } | null = null;
    try {
      const { rows } = await getPostgresPool().query<{
        id: string;
        source_kind: string;
        source_sha256: string;
        status: string;
        completed_at: Date | string | null;
        report: unknown;
      }>(
        "SELECT id, source_kind, source_sha256, status, completed_at, report FROM migration_runs WHERE source_kind = 'encrypted-json' ORDER BY COALESCE(completed_at, started_at) DESC LIMIT 1"
      );
      const row = rows[0];
      if (row) {
        let report: any = row.report;
        if (typeof report === 'string') {
          try { report = JSON.parse(report); } catch {}
        }
        latestReconciliation = {
          id: String(row.id),
          status: String(row.status),
          sourceKind: String(row.source_kind || '').trim().toLowerCase() || null,
          completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
          sourceSha256: typeof report?.sourceSha256 === 'string' ? report.sourceSha256.toLowerCase() : null,
          rowSourceSha256: typeof row.source_sha256 === 'string' ? row.source_sha256.trim().toLowerCase() : null,
          checks: report?.checks && typeof report.checks === 'object' ? report.checks : {}
        };
      }
    } catch (error) {
      console.error('[Readiness] Reconciliation history check failed:', safeErrorDiagnostic(error));
    }

    const reconciliationRunReady = Boolean(
      latestReconciliation?.status === 'succeeded' &&
      completeReconciliationChecks(latestReconciliation.checks)
    );
    const reconciliationSourceBound = Boolean(
      latestReconciliation?.sourceKind === 'encrypted-json' &&
      latestReconciliation.sourceSha256 &&
      latestReconciliation.rowSourceSha256 &&
      latestReconciliation.sourceSha256 === latestReconciliation.rowSourceSha256 &&
      latestReconciliation.sourceSha256 === reconciliationSourceSha256
    );
    const reconciliationCompletedBeforeSignoff = Boolean(
      latestReconciliation?.completedAt &&
      reconciliationDate &&
      validReconciliationTime(latestReconciliation.completedAt,reconciliationDate.toISOString())
    );
    const reconciliationReady =
      reconciliationSignoffReady &&
      reconciliationRunReady &&
      reconciliationSourceBound &&
      reconciliationCompletedBeforeSignoff;

    return {ready:reconciliationReady,verifiedAt:reconciliationVerifiedAt||null,sourceSha256:reconciliationSourceSha256||null,
      signoffComplete:reconciliationSignoffReady,sourceBound:reconciliationSourceBound,databaseSourceSha256:latestReconciliation?.rowSourceSha256||null,
      completedBeforeSignoff:reconciliationCompletedBeforeSignoff,run:latestReconciliation,runComplete:reconciliationRunReady,complete:reconciliationReady};

    })
  ] as const);
  const [runtime,encryption,postgres,migrations,mfa,backupDr,documentStorage,notifications,auditLog,schemaIsolation,relationalReconciliation]=checks;
  const gates={runtime:runtime.ready,encryption:encryption.ready,relationalReconciliation:relationalReconciliation.ready,postgres:postgres.ready,migrations:migrations.ready,mfa:mfa.ready,backupDr:backupDr.ready,documentStorage:documentStorage.ready,notifications:notifications.ready,auditLog:auditLog.ready,schemaIsolation:schemaIsolation.ready};
  const productionReady=Object.values(gates).every(Boolean);
  res.status(productionReady?200:409).json({success:productionReady,productionReady,gates,status:{datasource:'postgres',runtime,encryption,postgres,migrations,mfa,backupDr,documentStorage,notifications,auditLog,schemaIsolation,relationalReconciliation}});
});

// 17. UNIFIED NOTIFICATIONS CENTER
// ----------------------------------------------------

// ----------------------------------------------------
// 17. UNIFIED NOTIFICATIONS CENTER (PART 28)
// ----------------------------------------------------

apiRouter.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const limit=Math.min(500,Math.max(1,Number.parseInt(String(req.query.limit||'500'),10)||500));
  let cursor:{createdAt:string;id:string}|undefined;
  if(req.query.cursor){
    try{
      const parsed=JSON.parse(Buffer.from(String(req.query.cursor),'base64url').toString('utf8'));
      if(typeof parsed.createdAt!=='string'||!Number.isFinite(Date.parse(parsed.createdAt))||typeof parsed.id!=='string'||parsed.id.length>240)throw Error();
      cursor=parsed;
    }catch{res.status(400).json({success:false,error:'Invalid notification cursor.'});return;}
  }
  if(getDataSourceMode()==='postgres'){
    try{
      await drainInternalNotifications();
      const page=await postgresNotificationRepository.listForUser(req.user!.id,getHiddenNotificationTypes(req.user!),limit,cursor,getRecipientOnlyNotificationTypes(req.user!));
      const notifications=page.notifications.filter(n=>canViewNotification(req.user!,n)).map(n=>({...n,read:n.readBy.includes(req.user!.id)}));
      // Old internal allocation notices stored a generic Team destination. Resolve only the assigned
      // directive corresponding to this user's already authorized outbox event; no other data is exposed.
      if(isPeopleOfficer(req.user)){
        const candidateIds=notifications.filter(n=>n.title==='Team allocation requested').map(n=>n.id);
        if(candidateIds.length){
          const {rows}=await getPostgresPool().query("SELECT o.notification_id,d.id FROM notification_outbox o JOIN resource_allocation_directives d ON o.event_key='live:'||encode(sha256(convert_to('allocation:'||d.id||':'||d.assignee_id,'UTF8')),'hex') WHERE o.notification_id=ANY($1::text[]) AND d.assignee_id=$2 AND o.payload->>'recipientUserId'=$2",[candidateIds,req.user!.id]);
          const links=new Map(rows.map(r=>[r.notification_id,'/admin/team?directive='+encodeURIComponent(r.id)]));
          for(const n of notifications){const exact=links.get(n.id);if(exact)n.linkUrl=exact;}
        }
      }
      res.json({success:true,notifications,total:page.total,unread:page.unread,priority:page.priority,nextCursor:page.nextCursor?Buffer.from(JSON.stringify(page.nextCursor)).toString('base64url'):null});return;
    }catch{
      res.status(503).json({success:false,error:'Notification service is temporarily unavailable. Please retry.'});return;
    }
  }
  const source=(getDatabase().notifications||[]).filter(n=>canViewNotification(req.user!,n)).map(n=>({...n,read:Array.isArray(n.readBy)?n.readBy.includes(req.user!.id):Boolean(n.read)}));
  source.sort((a,b)=>String(b.timestamp).localeCompare(String(a.timestamp))||String(b.id).localeCompare(String(a.id)));
  const remaining=cursor?source.filter(n=>String(n.timestamp)<cursor!.createdAt||(String(n.timestamp)===cursor!.createdAt&&n.id<cursor!.id)):source;
  const notifications=remaining.slice(0,limit),last=notifications.at(-1);
  res.json({success:true,notifications,total:source.length,unread:source.filter(n=>!n.read).length,priority:source.filter(n=>['warning','danger','critical'].includes(n.severity)).length,
    nextCursor:remaining.length>limit&&last?Buffer.from(JSON.stringify({createdAt:last.timestamp,id:last.id})).toString('base64url'):null});
});

apiRouter.post('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  if (getDataSourceMode() === 'postgres') {
    const notification = await postgresNotificationRepository.findById(id);
    if (!notification) {
      res.status(404).json({ success: false, error: 'Notification not found.' });
      return;
    }
    if (!canViewNotification(req.user!, notification)) {
      await postgresAuditLogRepository.append(makeAuditEntry(
        req,
        'ACCESS_DENIED',
        "Notification access denied.",
        'warning'
      ));
      res.status(403).json({ success: false, error: 'Notification access denied.' });
      return;
    }
    const updated = await postgresNotificationRepository.markRead(id, req.user!.id, makeAuditEntry(req, 'NOTIFICATION_READ', `Marked notification "${id}" as read.`, 'info'));
    if (!updated) {
      res.status(403).json({ success: false, error: 'Notification access denied.' });
      return;
    }

    res.json({ success: true });
    return;
  }

  const db = getDatabase();
  const notif = (db.notifications || []).find(n => n.id === id);
  if (!notif) {
    res.status(404).json({ success: false, error: 'Notification not found.' });
    return;
  }
  if (!canViewNotification(req.user!, notif)) {
    recordAuditLog({
      action: 'ACCESS_DENIED',
      actor: req.user!.username,
      actorRole: req.user!.role,
      ip: req.ip,
      userAgent: req.headers['user-agent'] as string,
      details: "Notification access denied.",
      severity: 'warning'
    });
    res.status(403).json({ success: false, error: 'Notification access denied.' });
    return;
  }
  if (!Array.isArray(notif.readBy)) notif.readBy = [];
  if (!notif.readBy.includes(req.user!.id)) notif.readBy.push(req.user!.id);
  saveDatabase(db);
  recordAuditLog({
    action: 'NOTIFICATION_READ',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: `Marked notification "${id}" as read.`,
    severity: 'info'
  });
  res.json({ success: true });
});

apiRouter.post('/notifications/mark-all-read', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  if (getDataSourceMode() === 'postgres') {
    await postgresNotificationRepository.markAllRead(req.user!.id, getHiddenNotificationTypes(req.user!), makeAuditEntry(req, 'NOTIFICATIONS_MARKED_ALL_READ', 'Marked all accessible notifications as read.', 'info'),getRecipientOnlyNotificationTypes(req.user!));

    res.json({ success: true });
    return;
  }

  const db = getDatabase();
  for (const notification of (db.notifications || [])) {
    if (!canViewNotification(req.user!, notification)) continue;
    if (!Array.isArray(notification.readBy)) notification.readBy = [];
    if (!notification.readBy.includes(req.user!.id)) notification.readBy.push(req.user!.id);
  }
  saveDatabase(db);
  recordAuditLog({
    action: 'NOTIFICATIONS_MARKED_ALL_READ',
    actor: req.user!.username,
    actorRole: req.user!.role,
    ip: req.ip,
    userAgent: req.headers['user-agent'] as string,
    details: 'Marked all accessible notifications as read.',
    severity: 'info'
  });
  res.json({ success: true });
});

// ----------------------------------------------------
// 18. UNIFIED GLOBAL SEARCH (PART 6)
// ----------------------------------------------------

apiRouter.get('/search', requireAuth, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if(q.length>SEARCH_QUERY_LIMIT){res.status(400).json({success:false,error:'Search query exceeds the supported length.'});return;}
  if (!q) {
    res.json({ success: true, results: [] });
    return;
  }

  const usePostgres = getDataSourceMode() === 'postgres';
  const isMaster = isMasterAdministrator(req.user);
  const canCrm = isMaster || Boolean(req.user!.permissions.canManageCrm);
  const canClients = isMaster || Boolean(req.user!.permissions.canManageClients);
  const canProjects = isMaster || Boolean(req.user!.permissions.canManageProjects);
  const canFinance = isMaster || Boolean(req.user!.permissions.canViewFinancials);
  const canProposals = isMaster || Boolean(
    req.user!.permissions.canManageCrm ||
    req.user!.permissions.canManageInvoices ||
    req.user!.permissions.canApproveBudgets
  );

  if(usePostgres){
    try{
      const scope=canProjects?await projectRecordScope(req.user!):{all:false,userId:req.user!.id,identities:[]};
      const results=await postgresGlobalSearch(q,{crm:canCrm,clients:canClients,projects:canProjects,finance:canFinance,proposals:canProposals},scope);
      res.json({success:true,results});return;
    }catch(error){console.error('[Search] Query unavailable:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Search temporarily unavailable.'});return;}
  }
  const db=getDatabase();
  const [leads,deals,clients,projects,invoices,proposals]=[
    canCrm?(db.leads||[]).filter(lead=>!isCareerLead(lead)):[],canCrm?(db.crmDeals||[]):[],canClients?(db.clients||[]):[],canProjects?(db.projects||[]):[],canFinance?(db.invoices||[]):[],canProposals?(db.proposals||[]):[]
  ];

  const scope=await projectRecordScope(req.user!);
  const scopedProjects=filterProjectRecords(projects as any[],scope);
  const results: any[] = [];

  for (const lead of leads as any[]) {
    if (
      (lead.fullName && String(lead.fullName).toLowerCase().includes(q)) ||
      (lead.company && String(lead.company).toLowerCase().includes(q)) ||
      (lead.email && String(lead.email).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Lead',
        id: lead.id,
        name: `${lead.fullName} (${lead.company || 'Inquiry'})`,
        status: lead.status,
        owner: lead.email,
        lastUpdated: lead.updatedAt || lead.createdAt,
        url: '/admin/inbox'
      });
    }
  }

  for (const deal of deals as any[]) {
    if (
      (deal.title && String(deal.title).toLowerCase().includes(q)) ||
      (deal.company && String(deal.company).toLowerCase().includes(q)) ||
      (deal.clientName && String(deal.clientName).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Deal',
        id: deal.id,
        name: deal.title || deal.company,
        status: deal.stage,
        owner: deal.owner || 'Unassigned',
        lastUpdated: deal.updatedAt || deal.createdAt,
        url: '/admin/crm'
      });
    }
  }

  for (const cli of clients as any[]) {
    if (
      (cli.companyName && String(cli.companyName).toLowerCase().includes(q)) ||
      (cli.company && String(cli.company).toLowerCase().includes(q)) ||
      (cli.clientName && String(cli.clientName).toLowerCase().includes(q)) ||
      (cli.name && String(cli.name).toLowerCase().includes(q)) ||
      (cli.email && String(cli.email).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Client',
        id: cli.id,
        name: cli.companyName || cli.company || cli.clientName || cli.name,
        status: cli.status,
        owner: cli.email,
        lastUpdated: cli.updatedAt || cli.createdAt,
        url: '/admin/clients'
      });
    }
  }

  for (const proj of scopedProjects) {
    if (
      (proj.title && String(proj.title).toLowerCase().includes(q)) ||
      (proj.name && String(proj.name).toLowerCase().includes(q)) ||
      (proj.client && String(proj.client).toLowerCase().includes(q)) ||
      (proj.clientCompany && String(proj.clientCompany).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Project',
        id: proj.id,
        name: proj.title || proj.name,
        status: proj.status || proj.health || 'Active',
        owner: proj.clientCompany || proj.client || proj.teamLead,
        lastUpdated: proj.updatedAt || proj.createdAt,
        url: '/admin/projects'
      });
    }
  }

  for (const inv of invoices as any[]) {
    if (
      (inv.invoiceNumber && String(inv.invoiceNumber).toLowerCase().includes(q)) ||
      (inv.clientName && String(inv.clientName).toLowerCase().includes(q)) ||
      (inv.clientCompany && String(inv.clientCompany).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Invoice',
        id: inv.id,
        name: `${inv.invoiceNumber} - ${inv.clientCompany || inv.clientName}`,
        status: inv.status,
        owner: `${inv.currency || 'IDR'} ${Number(inv.total || 0).toLocaleString()}`,
        lastUpdated: inv.updatedAt || inv.createdAt,
        url: '/admin/invoicing'
      });
    }
  }

  for (const prop of proposals as any[]) {
    if (
      (prop.proposalNumber && String(prop.proposalNumber).toLowerCase().includes(q)) ||
      (prop.clientName && String(prop.clientName).toLowerCase().includes(q)) ||
      (prop.title && String(prop.title).toLowerCase().includes(q))
    ) {
      results.push({
        type: 'Proposal',
        id: prop.id,
        name: `${prop.proposalNumber} - ${prop.title}`,
        status: prop.status,
        owner: prop.owner,
        lastUpdated: prop.updatedAt || prop.createdAt,
        url: '/admin/proposals'
      });
    }
  }

  res.json({ success: true, results: results.slice(0, 20) });
});

// ----------------------------------------------------
// 19. EXECUTIVE DASHBOARD & TODAY AT KAPITECH ENGINE (PARTS 7, 30, 68)
// ----------------------------------------------------

const handleOverview = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const usePostgres=getDataSourceMode()==='postgres';
    const db=usePostgres?undefined:getDatabase();
    const isMaster=isMasterAdministrator(req.user);
    const canViewFinancials=isMaster||Boolean(req.user!.permissions?.canViewFinancials);
    const canViewCrm=isMaster||Boolean(req.user!.permissions?.canManageCrm);
    const canViewProjects=isMaster||Boolean(req.user!.permissions?.canManageProjects||req.user!.permissions?.canManageKanbanTasks);
    const canViewApprovals=isMaster||Boolean(req.user!.permissions?.canApproveBudgets)||canManageProjectPortfolio(req.user);
    const canViewAudit=isMaster||Boolean(req.user!.permissions?.canViewSecurityAuditLogs);
    const [
      leads,
      deals,
      proposals,
      rawApprovals,
      rawProjects,
      rawTasks,
      invoices,
      expenses,
      recentActivity
    ] = await Promise.all([
      canViewCrm
        ? (usePostgres ? postgresLeadRepository.list() : Promise.resolve((db!.leads || []).filter(lead=>!isCareerLead(lead))))
        : [],
      canViewCrm
        ? (usePostgres ? postgresCrmDealRepository.list() : Promise.resolve(db!.crmDeals || []))
        : [],
      (canViewCrm || canViewFinancials || canViewApprovals)
        ? (usePostgres ? postgresProposalRepository.list() : Promise.resolve(db!.proposals || []))
        : [],
      canViewApprovals
        ? (usePostgres ? postgresApprovalRepository.list() : Promise.resolve(db!.approvals || []))
        : [],
      canViewProjects
        ? (usePostgres ? postgresProjectRepository.list() : Promise.resolve(db!.projects || []))
        : [],
      canViewProjects
        ? (usePostgres ? postgresTaskRepository.list() : Promise.resolve(db!.tasks || []))
        : [],
      canViewFinancials
        ? (usePostgres ? postgresInvoiceRepository.list() : Promise.resolve((db!.invoices ||= [])))
        : [],
      canViewFinancials
        ? (usePostgres
            ? postgresExpenseRepository.list()
            : Promise.resolve((db!.expenses || []).filter((e: any) => e.status !== 'voided')))
        : [],
      canViewAudit
        ? (usePostgres
            ? postgresAuditLogRepository.list(10)
            : Promise.resolve((db!.auditLogs || []).slice(0, 10)))
        : []
    ]);
    const approvals=rawApprovals.filter(item=>canViewFinancials||!['Invoice','Expense'].includes(String(item.type)));
    const scope=await projectRecordScope(req.user!);
    const projects=filterProjectRecords(rawProjects as any[],scope),tasks=filterTaskRecords(rawTasks as any[],scope);
    const now=new Date(),monthKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit'}).format(now);
    const openInquiries=canViewCrm?leads.filter(l=>isClientInquiry(l)&&(l.status==='new'||l.status==='in_review')):[];
    const openLeadsCount=openInquiries.length,unassignedInquiriesCount=openInquiries.filter(l=>!l.salesOwnerUserId).length;
    const activeDeals=canViewCrm?deals.filter(d=>d.stage!=='won'&&d.stage!=='lost'):[],dealsInPipelineCount=activeDeals.length,activePipelineValue=activeDeals.reduce((s,d)=>s+(Number(d.value)||0),0);
    const proposalsAwaitingCount=proposals.filter(p=>['Draft','Internal Review','Sent'].includes(String(p.status))).length;
    const activeProjectsList=projects.filter(p=>!['completed','Completed','archived','Archived'].includes(String(p.status))),activeProjectsCount=activeProjectsList.length,projectsAtRiskCount=activeProjectsList.filter(p=>hasRecordedProjectRisk(p.health)).length,projectsHealthUnassessed=activeProjectsList.filter(p=>!recordedProjectHealth(p.health)).length;
    const financeByCurrency=new Map<string,any>();const bucket=(v:unknown)=>{const currency=String(v||'IDR').toUpperCase();if(!financeByCurrency.has(currency))financeByCurrency.set(currency,{currency,revenueCollected:0,totalBilled:0,outstandingReceivables:0,overdueReceivables:0,operatingExpenses:0,revenueThisMonth:0,monthlyOperatingExpenses:0,overdueInvoicesCount:0});return financeByCurrency.get(currency);};
    for(const inv of invoices){const m=nativeInvoiceAmounts(inv,jakartaDate(now));if(!m.issued)continue;
      const b=bucket(inv.currency);b.totalBilled+=m.total;b.revenueCollected+=m.paid;b.outstandingReceivables+=m.balance;
      if(m.overdue){b.overdueReceivables+=m.balance;b.overdueInvoicesCount++;}
      for(const p of Array.isArray(inv.payments)?inv.payments:[])if(String(p.date||'').startsWith(monthKey))b.revenueThisMonth+=Math.max(0,Number(p.amount)||0);
    }
    for(const exp of expenses){if(!isRecordedExpense(exp))continue;const b=bucket(exp.currency);const amount=Math.max(0,Number(exp.amount)||0);if(String(exp.type||'OpEx')!=='CapEx'){b.operatingExpenses+=amount;if(String(exp.date||'').startsWith(monthKey))b.monthlyOperatingExpenses+=amount;}}

    const currency=String(req.query.currency||'IDR').toUpperCase(),primary=financeByCurrency.get(currency)||bucket(currency),netOperatingProfitThisMonth=primary.revenueThisMonth-primary.monthlyOperatingExpenses,netMarginThisMonth=primary.revenueThisMonth>0?Number(((netOperatingProfitThisMonth/primary.revenueThisMonth)*100).toFixed(1)):0;
    const pendingApprovalsCount=approvals.filter(a=>a.status==='Pending').length,overdueTasksCount=tasks.filter(t=>isTaskCalendarOverdue(t,getWorkspaceDateOnly(now))).length;
    const pipelineByStage=canViewCrm?CRM_STAGES.map(stage=>{const ds=deals.filter(d=>d.stage===stage);return{stage,count:ds.length,value:ds.reduce((s,d)=>s+(Number(d.value)||0),0)}}):[];
    const attentionItems:any[]=[];if(canViewFinancials&&primary.overdueInvoicesCount>0)attentionItems.push({id:'att_invoices_overdue',title:primary.overdueInvoicesCount+' Invoices Overdue',description:'Follow-up required on unpaid accounts totaling '+primary.currency+' '+primary.overdueReceivables.toLocaleString(),severity:'danger',category:'Finance',linkUrl:'/admin/invoicing'});if(canViewApprovals&&pendingApprovalsCount>0)attentionItems.push({id:'att_pending_approvals',title:pendingApprovalsCount+' Executive Approvals Awaiting Review',description:'Budget and operational approvals are waiting for review.',severity:'warning',category:'Operations',linkUrl:'/admin/approvals'});if(canViewProjects&&projectsAtRiskCount>0)attentionItems.push({id:'att_projects_risk',title:projectsAtRiskCount+' Projects Flagged At Risk',description:'Delivery timeline or resource constraints require attention.',severity:'danger',category:'Delivery',linkUrl:'/admin/projects'});if(canViewProjects&&projectsHealthUnassessed>0)attentionItems.push({id:'att_projects_health_unassessed',title:projectsHealthUnassessed+' Projects Need Health Assessment',description:'Health is not recorded. Review delivery evidence; no risk classification is inferred.',severity:'info',category:'Delivery',linkUrl:'/admin/projects?projects=all'});if(canViewProjects&&overdueTasksCount>0)attentionItems.push({id:'att_tasks_overdue',title:overdueTasksCount+' Overdue '+(overdueTasksCount===1?'Task':'Tasks'),description:'Tasks past their recorded due dates (WIB) may require rescheduling.',severity:'warning',category:'Delivery',linkUrl:'/admin/tasks?taskscope=due'});if(canViewCrm&&unassignedInquiriesCount>3)attentionItems.push({id:'att_leads_new',title:unassignedInquiriesCount+' Inbound Inquiries Unassigned',description:'Website inquiries are waiting for qualification.',severity:'info',category:'Sales',linkUrl:'/admin/inbox'});
    res.json({success:true,metrics:{currency,revenueCollected:canViewFinancials?primary.revenueCollected:null,totalBilled:canViewFinancials?primary.totalBilled:null,outstandingReceivables:canViewFinancials?primary.outstandingReceivables:null,overdueReceivables:canViewFinancials?primary.overdueReceivables:null,activePipeline:canViewCrm?activePipelineValue:null,activeProjects:canViewProjects?activeProjectsCount:0,projectsAtRisk:canViewProjects?projectsAtRiskCount:0,pendingApprovals:canViewApprovals?pendingApprovalsCount:0,overdueTasks:canViewProjects?overdueTasksCount:0,openLeads:canViewCrm?openLeadsCount:0,byCurrency:Array.from(financeByCurrency.values())},todayAtKapitech:{openLeadsCount:canViewCrm?openLeadsCount:0,dealsInPipelineCount:canViewCrm?dealsInPipelineCount:0,pipelineValue:canViewFinancials?activePipelineValue:null,proposalsAwaitingCount:(canViewCrm||canViewFinancials||canViewApprovals)?proposalsAwaitingCount:0,projectsAtRiskCount:canViewProjects?projectsAtRiskCount:0,overdueInvoicesCount:canViewFinancials?primary.overdueInvoicesCount:0,cashOutstanding:canViewFinancials?primary.outstandingReceivables:null,currency},financials:canViewFinancials?{currency,revenueThisMonth:primary.revenueThisMonth,cashCollected:primary.revenueThisMonth,outstandingReceivables:primary.outstandingReceivables,operatingExpenses:primary.monthlyOperatingExpenses,netOperatingProfit:netOperatingProfitThisMonth,margin:netMarginThisMonth}:{currency,revenueThisMonth:null,cashCollected:null,outstandingReceivables:null,operatingExpenses:null,netOperatingProfit:null,margin:null},pipelineByStage,attentionItems,projects:canViewProjects?activeProjectsList.slice(0,10):[],recentActivity});
  }catch(error){console.error('[Dashboard Overview] Failed:',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Dashboard data is temporarily unavailable.'});}
};

apiRouter.get('/dashboard/overview', requireAuth, handleOverview);
// The bank adapter is prepared but intentionally unavailable to any AMS
// user or callback sender until separate provider enrollment and approval.
apiRouter.get('/integrations/kopra/preparation',requireAuth,requireMaster,(_req,res)=>res.json({success:true,...mandiriReadiness()}));
apiRouter.post('/integrations/kopra/callback',requireAuth,requireMaster,(_req,res)=>res.status(503).json({success:false,error:'Kopra H2H callback processing is disabled pending bank UAT and activation approval.'}));
apiRouter.get('/live/workspace',requireAuth,(req:AuthenticatedRequest,res)=>{if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Live source unavailable.'});return;}openLiveWorkspace(req,res);});
apiRouter.get('/dashboard/personal',requireAuth,async(req:AuthenticatedRequest,res)=>{
 if(getDataSourceMode()!=='postgres'){res.status(503).json({success:false,error:'Personal workspace source unavailable.'});return;}
 try{res.json({success:true,...await personalOverview(req.user!)});}catch(error){console.error('[Personal Overview]',safeErrorDiagnostic(error));res.status(503).json({success:false,error:'Personal workspace source unavailable.'});}
});

apiRouter.get('/executive/overview', requireAuth, handleOverview);
