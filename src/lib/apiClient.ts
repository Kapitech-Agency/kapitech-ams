import type {EffectivePolicySheet} from './settingsPolicyIndex';
export type OwnProfileView={displayName:string;bio:string;personalEmail:string;additionalPhone:string;version:number;avatarUrl:string|null;shareAvatar:boolean};
export type OwnProfileInput={displayName:string;bio:string;personalEmail:string;additionalPhone:string;version:number;shareAvatar:boolean;avatarAction:'keep'|'remove'|'replace';avatarData?:string};
export type OwnSessionView={id:string;device:string;createdAt:string;lastActivityAt:string;expiresAt:string;current:boolean};
import {recoverLiveRead} from './liveWorkspace';
/**
 * Centralized API Client for Kapitech AMS
 * Seamlessly interfaces with the Express backend on /api
 */

const LEGACY_TOKEN_STORAGE_KEY = 'kapitech_session_token';

export function getSessionToken(): null {
  return null;
}

export function setSessionToken(_token: string, _remember: boolean = true): void {
  // Server sessions are kept in an HttpOnly cookie and are not exposed to JavaScript.
}

export function clearSessionToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
}

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const prefix = `${name}=`;
  const part = document.cookie.split('; ').find((item) => item.startsWith(prefix));
  return part ? decodeURIComponent(part.slice(prefix.length)) : '';
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ success: boolean; data?: T; error?: string; status?: number }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const method = String(options.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {})
    };

    if (MUTATING_METHODS.has(method)) {
      const csrfToken = readCookie('kapi_csrf');
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }
    }

    const url = endpoint.startsWith('/') ? endpoint : `/api/${endpoint}`;
    const res = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
      signal: options.signal || controller.signal
    });

    const json = await res.json().catch(() => ({}));

    const retrySeconds=res.status===429?Math.max(0,Math.min(900,Number(json.remainingSeconds||res.headers.get('Retry-After'))||0)):0;
    if(method==='GET')recoverLiveRead(url,res.status,res.ok,retrySeconds);
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        clearSessionToken();
        sessionStorage.removeItem('kapitech_admin_profile_v2');
        localStorage.removeItem('kapitech_admin_profile_v2');
        window.dispatchEvent(new Event('kapitech_auth_state_changed'));
      }

      const safeError =
        res.status === 401
          ? 'Your session expired. Refresh and try again.'
          : res.status === 403
            ? (typeof json.error === 'string' && json.error.trim()
                ? json.error
                : "You don't have access to this action.")
            : res.status >= 500
              ? MUTATING_METHODS.has(method)
                ? `${typeof json.error === 'string' && json.error.trim() ? json.error : 'The AMS server returned an error.'} The change may still have completed. Check the record before retrying to avoid creating a duplicate.`
                : (typeof json.error === 'string' && json.error.trim()
                    ? json.error
                    : `The AMS server returned an error (HTTP ${res.status}). Check service and database health.`)
              : res.status===429 ? (retrySeconds>0?'Too many requests. Try again in about '+Math.ceil(retrySeconds)+' seconds.':'Too many requests. Wait briefly before retrying.') : json.error || 'The request could not be completed. Check your input and try again.';

      return {
        success: false,
        data: json as T,
        error: safeError,
        status: res.status
      };
    }

    return {
      success: true,
      data: json
    };
  } catch (err: any) {
    if(String(options.method||'GET').toUpperCase()==='GET'&&!options.signal?.aborted)recoverLiveRead(endpoint.startsWith('/')?endpoint:'/api/'+endpoint);
    const mutationOutcomeUnknown = MUTATING_METHODS.has(String(options.method || 'GET').toUpperCase());
    const error = mutationOutcomeUnknown
      ? err?.name === 'AbortError'
        ? 'The request timed out. Its result is unknown. Check the record before retrying to avoid creating a duplicate.'
        : 'The request result could not be confirmed. Check the record before retrying to avoid creating a duplicate.'
      : err?.name === 'AbortError'
        ? 'Request timed out. Please try again.'
        : (err?.message || 'Network request failed');
    return { success: false, error };
  } finally {
    window.clearTimeout(timeout);
  }
}

async function apiBinaryRequest<T = any>(
  endpoint: string,
  body: Blob,
  contentType: string = 'application/octet-stream',
  version?:number
): Promise<{ success: boolean; data?: T; error?: string; status?: number }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 60000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': contentType || 'application/octet-stream',
      ...(version!==undefined?{'If-Match':`"${version}"`}:{})
    };
    const csrfToken = readCookie('kapi_csrf');
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;

    const url = endpoint.startsWith('/') ? endpoint : `/api/${endpoint}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers,
      body,
      credentials: 'same-origin',
      signal: controller.signal
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && typeof window !== 'undefined') {
        clearSessionToken();
        sessionStorage.removeItem('kapitech_admin_profile_v2');
        localStorage.removeItem('kapitech_admin_profile_v2');
        window.dispatchEvent(new Event('kapitech_auth_state_changed'));
      }
      const safeError =
        res.status === 401
          ? 'Your session expired. Refresh and try again.'
          : res.status === 403
            ? (typeof json.error === 'string' && json.error.trim()
                ? json.error
                : "You don't have access to this action.")
            : res.status >= 500
              ? (typeof json.error === 'string' && json.error.trim()
                  ? json.error
                  : `The AMS server returned an error (HTTP ${res.status}). Check service and database health.`)
              : json.error || 'The upload could not be completed. Check the file and try again.';
      return { success: false, error: safeError, status: res.status };
    }
    return { success: true, data: json };
  } catch (err: any) {
    return {
      success: false,
      error: err?.name === 'AbortError'
        ? 'Upload timed out. Its result is unknown; inspect the document in the private vault before retrying.'
        : 'The upload result could not be confirmed. Inspect the document in the private vault before retrying.'
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export const api = {
  // Auth
  auth: {
    login: (body: { identifier: string; password: string; rememberMe?: boolean }) =>
      apiRequest<{ success: boolean; requiresMfa?: boolean; user: any }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body)
      }),
    firebaseLogin: (body: { idToken: string; rememberMe?: boolean }) =>
      apiRequest<{ success: boolean; requiresMfa?: boolean; provider?: string; user: any }>('/api/auth/firebase-login', {
        method: 'POST',
        body: JSON.stringify(body)
      }),
    logout: () => apiRequest('/api/auth/logout', { method: 'POST' }),
    me: () => apiRequest<{ success: boolean; user: any }>('/api/auth/me'),
    profile: () => apiRequest<{success:boolean;profile:OwnProfileView}>('/api/auth/profile'),
    saveProfile: (input:OwnProfileInput) => apiRequest<{success:boolean;profile:OwnProfileView}>('/api/auth/profile',{method:'PUT',body:JSON.stringify(input)}),
    sessions: () => apiRequest<{success:boolean;sessions:OwnSessionView[]}>('/api/auth/sessions'),
    revokeOtherSession: (id:string) => apiRequest<{success:boolean;sessions:OwnSessionView[]}>('/api/auth/sessions/revoke',{method:'POST',body:JSON.stringify({id})}),
    changePassword: (body: { currentPassword: string; newPassword: string }) =>
      apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(body)
      }),
    verifyPassword: (password: string) =>
      apiRequest<{ success: boolean }>('/api/auth/verify-password', {
        method: 'POST',
        body: JSON.stringify({ password })
      }),
    mfaVerify: (code: string, trustDevice = false) =>
      apiRequest<{ success: boolean; user: any }>('/api/auth/mfa/verify', {
        method: 'POST',
        body: JSON.stringify({ code, trustDevice })
      }),
    mfaSetupStart: () =>
      apiRequest<{ success: boolean; secret: string; otpAuthUri: string }>('/api/auth/mfa/setup/start', {
        method: 'POST'
      }),
    mfaSetupVerify: (code: string) =>
      apiRequest<{ success: boolean; mfaEnabled: boolean; mfaRecoveryCodes?: string[] }>('/api/auth/mfa/setup/verify', {
        method: 'POST',
        body: JSON.stringify({ code })
      }),
    mfaDisable: (currentPassword: string, code: string) =>
      apiRequest<{ success: boolean; mfaEnabled: boolean }>('/api/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, code })
      }),
    getUsers: () => apiRequest<{ success: boolean; users: any[] }>('/api/auth/users'),
    getTaskAssignees: () => apiRequest<{ success: boolean; assignees: Array<{ id: string; name: string; username: string; role: string; division: string; imageUrl?:string }> }>('/api/auth/task-assignees'),
    createUser: (userData: any) =>
      apiRequest('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify(userData)
      }),
    updateUser: (id: string, updates: any) =>
      apiRequest<{ success: boolean; user: any }>(`/api/auth/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    deleteUser: (id: string) => apiRequest(`/api/auth/users/${id}`, { method: 'DELETE' })
  },

  // Leads
  applicants: {
    getAll:()=>apiRequest<{success:boolean;leads:any[]}>('/api/cms/careers/applicants'),
    update:(id:string,patch:Record<string,unknown>)=>apiRequest('/api/cms/careers/applicants/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(patch)}),
    delete:(id:string)=>apiRequest('/api/cms/careers/applicants/'+encodeURIComponent(id),{method:'DELETE'})
  },
  leads: {
    submit: (lead: any) =>
      apiRequest('/api/leads/submit', {
        method: 'POST',
        body: JSON.stringify(lead)
      }),
    getAll: () => apiRequest<{ success: boolean; leads: any[] }>('/api/leads'),
    qualification:(id:string)=>apiRequest<{success:boolean;qualification:any}>(`/api/leads/${encodeURIComponent(id)}/qualification`),
    saveQualification:(id:string,input:any)=>apiRequest<{success:boolean;qualification:any}>(`/api/leads/${encodeURIComponent(id)}/qualification`,{method:'PUT',body:JSON.stringify(input)}),
    update: (id: string, updates: any) =>
      apiRequest(`/api/leads/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    delete: (id: string) => apiRequest(`/api/leads/${id}`, { method: 'DELETE' }),
    convertToClient: (id: string) => apiRequest<{ success: boolean; client: any; lead: any; replayed: boolean; created: boolean }>(`/api/leads/${id}/convert-to-client`, { method: 'POST' }),
    convert: (id: string) => apiRequest(`/api/leads/${id}/convert`, { method: 'POST' })
  },

  followUps: {
    options:()=>apiRequest<{success:boolean;inquiries:Array<{id:string;name:string;company:string}>;assignees:Array<{id:string;name:string;username:string}>}>('/api/inbox/follow-ups/options'),
    list:(params:{view:string;search:string;assigneeId:string;page:number;pageSize:number})=>apiRequest<{success:boolean;items:any[];total:number}>('/api/inbox/follow-ups?'+new URLSearchParams(Object.fromEntries(Object.entries(params).map(([k,v])=>[k,String(v)]))).toString()),
    create:(input:any)=>apiRequest('/api/inbox/follow-ups',{method:'POST',body:JSON.stringify(input)}),
    change:(id:string,input:any)=>apiRequest('/api/inbox/follow-ups/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify(input)})
  },

  // CRM
  crm: {
    getDeals: () => apiRequest<{ success: boolean; deals: any[] }>('/api/crm/deals'),
    createDeal: (deal: any) =>
      apiRequest('/api/crm/deals', {
        method: 'POST',
        body: JSON.stringify(deal)
      }),
    updateDeal: (id: string, updates: any) =>
      apiRequest(`/api/crm/deals/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    deleteDeal: (id: string) => apiRequest(`/api/crm/deals/${id}`, { method: 'DELETE' }),
    convertWonDeal: (id: string) => apiRequest<{ success: boolean; replayed: boolean; client: any; project: any; invoice: any }>(`/api/crm/deals/${id}/convert-to-project`, {
      method: 'POST'
    })
  },

  // Clients
  clients: {
    retainerCycles:()=>apiRequest<{success:boolean;cycles:any[]}>('/api/clients/retainer-cycles'),
    serviceContext:()=>apiRequest<{success:boolean;contracts:any[];projects:any[];owners:any[]}>('/api/clients/service-context'),
    servicePolicies:()=>apiRequest<{success:boolean;policies:any[]}>('/api/clients/service-policies'),
    serviceRequests:()=>apiRequest<{success:boolean;requests:any[]}>('/api/clients/service-requests'),
    linkServiceRequest:(id:string,input:Record<string,unknown>)=>apiRequest(`/api/leads/${encodeURIComponent(id)}/link-service-request`,{method:'POST',body:JSON.stringify(input)}),
    transitionServiceRequest:(id:string,input:Record<string,unknown>)=>apiRequest(`/api/clients/service-requests/${encodeURIComponent(id)}/transition`,{method:'POST',body:JSON.stringify(input)}),
    getAll: () => apiRequest<{ success: boolean; clients: any[] }>('/api/clients'),
    create: (client: any) =>
      apiRequest('/api/clients', {
        method: 'POST',
        body: JSON.stringify(client)
      }),
    update: (id: string, updates: any) =>
      apiRequest(`/api/clients/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    getInteractions: (id: string) => apiRequest<{ success: boolean; interactions: any[] }>(`/api/clients/${encodeURIComponent(id)}/interactions`),
    createInteraction: (id: string, interaction: Record<string, unknown>) =>
      apiRequest<{ success: boolean; interaction: any }>(`/api/clients/${encodeURIComponent(id)}/interactions`, {
        method: 'POST',
        body: JSON.stringify(interaction)
      }),
    delete: (id: string) => apiRequest(`/api/clients/${id}`, { method: 'DELETE' })
  },

  // Client contracts & statements of work
  contracts: {
    getAll: () => apiRequest<{ success: boolean; contracts: any[] }>('/api/contracts'),
    create: (contract: Record<string, unknown>) =>
      apiRequest<{ success: boolean; contract: any }>('/api/contracts', {
        method: 'POST',
        body: JSON.stringify(contract)
      }),
    update: (id: string, updates: Record<string, unknown>) =>
      apiRequest<{ success: boolean; contract: any }>(`/api/contracts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    renew:(id:string,input:{startDate:string;endDate:string;note:string})=>apiRequest<{success:boolean;id:string;replayed:boolean}>(`/api/contracts/${encodeURIComponent(id)}/renewal`,{method:'POST',body:JSON.stringify(input)}),
    createRetainerCycle:(id:string,input:Record<string,unknown>)=>apiRequest(`/api/contracts/${encodeURIComponent(id)}/retainer-cycles`,{method:'POST',body:JSON.stringify(input)}),
    servicePolicy:(id:string,input:Record<string,unknown>)=>apiRequest(`/api/contracts/${encodeURIComponent(id)}/service-policy`,{method:'PUT',body:JSON.stringify(input)}),
    fromQuotation:(id:string)=>apiRequest<{success:boolean;contract:any;replayed:boolean}>(`/api/crm/proposals/${encodeURIComponent(id)}/create-sow`,{method:'POST'}),
    onboarding:()=>apiRequest<{success:boolean;items:any[];owners:Array<{id:string;name:string}>}>('/api/clients/onboarding'),
    saveOnboarding:(id:string,input:any)=>apiRequest<{success:boolean;item:any}>(`/api/contracts/${encodeURIComponent(id)}/onboarding`,{method:'PUT',body:JSON.stringify(input)}),
    handoff:(id:string,version:number)=>apiRequest<{success:boolean;projectId:string;replayed:boolean}>(`/api/contracts/${encodeURIComponent(id)}/handoff`,{method:'POST',body:JSON.stringify({version})}),
    transition: (id: string, status: string, notes = '', evidence?:{documentId:string;storageVersion:number;expectedVersion:number}) =>
      apiRequest<{ success: boolean; contract: any }>(`/api/contracts/${encodeURIComponent(id)}/transition`, {
        method: 'POST',
        body: JSON.stringify({ status, notes, ...evidence })
      }),
    delete: (id: string) =>
      apiRequest<{ success: boolean; message?: string }>(`/api/contracts/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },

  // Projects
  projects: {
    getAll: () => apiRequest<{ success: boolean; projects: any[] }>('/api/projects'),
    deliveryReviews:(id:string)=>apiRequest<{success:boolean;records:any[];closure:any;canSubmit:boolean;canReview:boolean;managed:boolean}>(`/api/projects/${encodeURIComponent(id)}/delivery-reviews`),
    submitDelivery:(id:string,input:Record<string,unknown>)=>apiRequest(`/api/projects/${encodeURIComponent(id)}/delivery-reviews`,{method:'POST',body:JSON.stringify(input)}),
    transitionDelivery:(id:string,deliveryId:string,input:Record<string,unknown>)=>apiRequest(`/api/projects/${encodeURIComponent(id)}/delivery-reviews/${encodeURIComponent(deliveryId)}/transition`,{method:'POST',body:JSON.stringify(input)}),
    closeReview:(id:string,input:{note:string;expectedUpdatedAt:string})=>apiRequest(`/api/projects/${encodeURIComponent(id)}/close-review`,{method:'POST',body:JSON.stringify(input)}),
    create: (proj: any) =>
      apiRequest('/api/projects', {
        method: 'POST',
        body: JSON.stringify(proj)
      }),
    update: (id: string, updates: any) =>
      apiRequest(`/api/projects/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    delete: (id: string) => apiRequest(`/api/projects/${id}`, { method: 'DELETE' })
  },

  // Finance & Invoices
  finance: {
    getInvoices: () => apiRequest<{ success: boolean; invoices: any[] }>('/api/finance/invoices'),
    createInvoice: (inv: any) =>
      apiRequest('/api/finance/invoices', {
        method: 'POST',
        body: JSON.stringify(inv)
      }),
    updateInvoice: (id: string, updates: any) =>
      apiRequest(`/api/finance/invoices/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    payInvoice: (id: string, payment: { amount: number; date?: string; method?: string; settlementAccountCode?: '1000' | '1010' | '1100' | '1200'; reference?: string; notes?: string; idempotencyKey?: string }) =>
      apiRequest(`/api/finance/invoices/${id}/pay`, {
        method: 'POST',
        body: JSON.stringify(payment)
      }),
    deleteInvoice: (id: string) => apiRequest(`/api/finance/invoices/${id}`, { method: 'DELETE' }),
    getExpenses: () => apiRequest<{ success: boolean; expenses: any[] }>('/api/finance/expenses'),
    createExpense: (exp: any) =>
      apiRequest('/api/finance/expenses', {
        method: 'POST',
        body: JSON.stringify(exp)
      }),
    recordExpensePayment: (id: string, payment: any) =>
      apiRequest(`/api/finance/expenses/${id}/payments`, {
        method: 'POST',
        body: JSON.stringify(payment)
      }),
    deleteExpense: (id: string, version?: number) =>
      apiRequest(`/api/finance/expenses/${id}`, {
        method: 'DELETE',
        body: version == null ? undefined : JSON.stringify({ version })
      }),
    getMetrics: (currency?: string) => apiRequest<{ success: boolean; metrics: any }>('/api/finance/metrics' + (currency ? `?currency=${encodeURIComponent(currency)}` : '')),
    getProjectProfitability: () => apiRequest<{ success: boolean; projects: Array<{ projectId: string; projectName: string; clientName: string; projectStatus: string; currency: string; budget: number | null; invoiced: number; collected: number; outstanding: number; recordedCosts: number; contribution: number; marginPercent: number | null }> }>('/api/finance/project-profitability'),
    workbookList: (type: string, filters: { period?: string; projectId?: string; includeArchived?: boolean } = {}) => {
      const params = new URLSearchParams();
      if (filters.period) params.set('period', filters.period);
      if (filters.projectId) params.set('projectId', filters.projectId);
      if (filters.includeArchived) params.set('includeArchived', 'true');
      const query = params.toString();
      return apiRequest<{ success: boolean; records: any[] }>(`/api/finance/workbook/${encodeURIComponent(type)}${query ? '?' + query : ''}`);
    },
    workbookCreate: (type: string, payload: Record<string, unknown>) =>
      apiRequest<{ success: boolean; record: any }>(`/api/finance/workbook/${encodeURIComponent(type)}`, {
        method: 'POST',
        body: JSON.stringify({ payload })
      }),
    workbookSyncJournalDrafts: () =>
      apiRequest<{
        success: boolean;
        summary?: { created: number; updated: number; alreadyPresent: number; skipped: number; closedPeriodSkipped: number; failed: number; candidates: number };
        skippedSources?: Array<{ sourceType: string; sourceId: string; reason: string }>;
        failedSources?: Array<{ sourceType: string; sourceId: string; reason: string }>;
        error?: string;
      }>('/api/finance/workbook/journal-drafts/sync', {
        method: 'POST',
        body: JSON.stringify({})
      }),
    workbookUpdate: (type: string, id: string, payload: Record<string, unknown>, version: number) =>
      apiRequest<{ success: boolean; record: any }>(`/api/finance/workbook/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify({ payload, version })
      }),
    workbookApprove: (type: string, id: string, notes = '', action: 'approve' | 'post' = 'approve', version?: number) =>
      apiRequest<{ success: boolean; record: any }>(`/api/finance/workbook/${encodeURIComponent(type)}/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        body: JSON.stringify({ notes, action, version })
      }),
    workbookReverseJournal:(id:string,date:string,reason:string)=>apiRequest<{success:boolean;record:any}>(`/api/finance/workbook/journal-entry/${encodeURIComponent(id)}/reversal`,{method:'POST',body:JSON.stringify({date,reason})}),
    workbookDelete: (type: string, id: string, version: number) =>
      apiRequest<{ success: boolean; record: any }>(`/api/finance/workbook/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        body: JSON.stringify({ version })
      }),
    workbookClosePeriod: (period: string) =>
      apiRequest<{ success: boolean; record: any }>(`/api/finance/workbook/periods/${encodeURIComponent(period)}/close`, {
        method: 'POST',
        body: JSON.stringify({})
      })
  },

  // Vendors
  vendors: {
    getAll: () => apiRequest<{ success: boolean; vendors: any[] }>('/api/vendors'),
    create: (ven: any) =>
      apiRequest('/api/vendors', {
        method: 'POST',
        body: JSON.stringify(ven)
      }),
    update: (id: string, updates: any) =>
      apiRequest(`/api/vendors/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    delete: (id: string) => apiRequest(`/api/vendors/${id}`, { method: 'DELETE' })
  },

  // CMS
  cms: {
    getPublicSettings: () => apiRequest<{
      success: boolean;
      settings: {
        siteTitle: string;
        siteDescription: string;
        defaultLanguage: 'id' | 'en';
        maintenanceMode: boolean;
      };
    }>('/api/cms/public-settings'),
    getServices: () => apiRequest<{ success: boolean; services: any[] }>('/api/cms/services'),
    createService: (srv: any) =>
      apiRequest('/api/cms/services', {
        method: 'POST',
        body: JSON.stringify(srv)
      }),
    updateService: (id: string, updates: any) =>
      apiRequest(`/api/cms/services/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    deleteService: (id: string) => apiRequest(`/api/cms/services/${id}`, { method: 'DELETE' }),

    getProjects: () => apiRequest<{ success: boolean; projects: any[] }>('/api/cms/projects'),
    createProject: (proj: any) =>
      apiRequest('/api/cms/projects', {
        method: 'POST',
        body: JSON.stringify(proj)
      }),
    updateProject: (id: string, updates: any) =>
      apiRequest(`/api/cms/projects/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    deleteProject: (id: string) => apiRequest(`/api/cms/projects/${id}`, { method: 'DELETE' }),

    getTestimonials: () => apiRequest<{ success: boolean; testimonials: any[] }>('/api/cms/testimonials'),
    getCareers: () => apiRequest<{ success: boolean; positions: any[] }>('/api/cms/careers'),
    createCareer: (position: any) =>
      apiRequest('/api/cms/careers', { method: 'POST', body: JSON.stringify(position) }),
    updateCareer: (id: string, updates: any) =>
      apiRequest(`/api/cms/careers/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(updates) }),
    deleteCareer: (id: string) =>
      apiRequest(`/api/cms/careers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    getInsights: (params: Record<string, string | number | boolean | undefined> = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== '') query.set(key, String(value));
      });
      return apiRequest<{ success: boolean; insights: any[]; meta?: { total: number; page: number; pageSize: number; totalPages: number } }>(
        '/api/cms/insights' + (query.toString() ? '?' + query.toString() : '')
      );
    },
    getInsightBySlug: (slug: string, language?: 'id' | 'en') =>
      apiRequest<{ success: boolean; insight: any }>(
        '/api/cms/insights/' + encodeURIComponent(slug) + (language ? '?language=' + language : '')
      ),
    createInsight: (insight: any) =>
      apiRequest('/api/cms/insights', { method: 'POST', body: JSON.stringify(insight) }),
    updateInsight: (id: string, updates: any) =>
      apiRequest('/api/cms/insights/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(updates) }),
    deleteInsight: (id: string) =>
      apiRequest('/api/cms/insights/' + encodeURIComponent(id), { method: 'DELETE' }),
    getInsightCategories: (language?: 'id' | 'en') =>
      apiRequest<{ success: boolean; categories: any[] }>(
        '/api/cms/insight-categories' + (language ? '?language=' + language : '')
      ),
    createInsightCategory: (category: any) =>
      apiRequest('/api/cms/insight-categories', { method: 'POST', body: JSON.stringify(category) }),
    deleteInsightCategory: (id: string) =>
      apiRequest('/api/cms/insight-categories/' + encodeURIComponent(id), { method: 'DELETE' }),
    getInsightAuthors: () =>
      apiRequest<{ success: boolean; authors: any[] }>('/api/cms/insight-authors'),
    createInsightAuthor: (author: any) =>
      apiRequest('/api/cms/insight-authors', { method: 'POST', body: JSON.stringify(author) }),
    deleteInsightAuthor: (id: string) =>
      apiRequest('/api/cms/insight-authors/' + encodeURIComponent(id), { method: 'DELETE' }),
    getInsightTags: (language?: 'id' | 'en') =>
      apiRequest<{ success: boolean; tags: any[] }>(
        '/api/cms/insight-tags' + (language ? '?language=' + language : '')
      ),
    createTestimonial: (t: any) =>
      apiRequest('/api/cms/testimonials', {
        method: 'POST',
        body: JSON.stringify(t)
      }),
    updateTestimonial: (id: string, updates: any) =>
      apiRequest(`/api/cms/testimonials/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    deleteTestimonial: (id: string) => apiRequest(`/api/cms/testimonials/${id}`, { method: 'DELETE' }),

    getSettings: () => apiRequest<{ success: boolean; settings: any }>('/api/cms/settings'),
    updateSettings: (settings: any) =>
      apiRequest('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify(settings)
      })
  },

  // Audit Logs
  auditLogs: {
    getAll: () => apiRequest<{ success: boolean; logs: any[] }>('/api/audit-logs'),
    integrity: () => apiRequest<{ success: boolean; integrity: { valid: boolean; checked: number; brokenAt?: string } }>('/api/audit-logs/integrity')
  },

  // System / Backup
  system: {
    effectiveSettings: (key:string)=>apiRequest<{success:boolean;policy:EffectivePolicySheet}>(`/api/system/settings/effective/${encodeURIComponent(key)}`),
    getBackups: () => apiRequest<{
      success: boolean;
      backups: Array<{ createdAt: string; sizeBytes: number }>;
      retention: number;
      encryptedAtRest?: boolean;
      privateDocumentEncryption?: boolean;
      provider?: string;
      configured?: boolean;
      retentionDays?: number;
      rpoMinutes?: number;
      rtoMinutes?: number;
      restoreVerified?: boolean;
      restoreVerifiedAt?: string | null;
    }>('/api/system/backups'),
    createBackup: () => apiRequest<{ success: boolean; backup: { createdAt: string; sizeBytes: number } }>('/api/system/backups', { method: 'POST' }),
    backupIntegrity: () => apiRequest<{ success: boolean; integrity: { valid: boolean; checkedAt: string; latestName?: string; reason?: string } }>('/api/system/backups/integrity'),
    securityStatus: () => apiRequest<{
      success: boolean;
      status: {
        encryptionAtRest: boolean;
        privateDocumentEncryption: boolean;
        mfaRequired: boolean;
        activeUserCount: number;
        mfaEnabledCount: number;
        mfaCoveragePercent: number;
        backupCount: number;
        latestBackupAt: string | null;
        latestBackupAgeMinutes: number | null;
        backupFresh: boolean;
        backupIntegrity: { valid: boolean; checkedAt: string; latestName?: string; reason?: string };
      };
    }>('/api/system/security/status'),
    integrationDiagnostics:()=>apiRequest<{success:boolean;checkedAt:string;externalRequestsPerformed:false;integrations:Array<{key:string;label:string;state:string;configured:boolean;detail:string;evidence:string}>}>('/api/system/integration-diagnostics'),
    productionReadiness: () => apiRequest<{ success: boolean; productionReady: boolean; gates: Record<string, boolean>; status: any }>('/api/system/production-readiness')
  },

  // Notifications
  notifications: {
    deliveryHistory:(status:string,offset=0)=>apiRequest<{success:boolean;records:any[];hasMore:boolean;nextOffset:number|null}>(`/api/notifications/delivery-history?status=${encodeURIComponent(status)}&offset=${offset}&limit=50`),
    reviewDelivery:(id:string,note:string)=>apiRequest(`/api/notifications/delivery-history/${encodeURIComponent(id)}/review`,{method:'POST',body:JSON.stringify({note})}),
    getSettings: () => apiRequest<{ success: boolean; settings: any }>('/api/notifications/settings'),
    updateSettings: (settings: any) =>
      apiRequest('/api/notifications/settings', {
        method: 'PUT',
        body: JSON.stringify(settings)
      }),
    getAll: (cursor?:string) => apiRequest<{ success: boolean; notifications: any[];total?:number;unread?:number;priority?:number;nextCursor?:string|null }>(cursor?'/api/notifications?cursor='+encodeURIComponent(cursor):'/api/notifications'),
    markRead: (id: string) => apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }),
    markAllRead: () => apiRequest('/api/notifications/mark-all-read', { method: 'POST' })
  },

  // Proposals & Quotations
  proposals: {
    getAll: () => apiRequest<{ success: boolean; proposals: any[] }>('/api/crm/proposals'),
    create: (proposal: any) =>
      apiRequest('/api/crm/proposals', {
        method: 'POST',
        body: JSON.stringify(proposal)
      }),
    update: (id: string, updates: any) =>
      apiRequest(`/api/crm/proposals/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    approve: (id: string,version:number) => apiRequest(`/api/crm/proposals/${id}/approve`, { method: 'POST',body:JSON.stringify({version}) }),
    transition:(id:string,input:{action:string;version:number;reference?:string})=>apiRequest<{success:boolean;proposal:any}>(`/api/crm/proposals/${encodeURIComponent(id)}/transition`,{method:'POST',body:JSON.stringify(input)}),
    convertToInvoice: (id: string) => apiRequest(`/api/crm/proposals/${id}/convert-to-invoice`, { method: 'POST' }),
    delete: (id: string) => apiRequest(`/api/crm/proposals/${id}`, { method: 'DELETE' })
  },

  // Tasks & Execution
  tasks: {
    getAll: () => apiRequest<{ success: boolean; tasks: any[] }>('/api/projects/tasks'),
    create: (task: any) =>
      apiRequest('/api/projects/tasks', {
        method: 'POST',
        body: JSON.stringify(task)
      }),
    update: (id: string, updates: any) =>
      apiRequest(`/api/projects/tasks/${id}`, {
        method: 'PUT',
        body: JSON.stringify(updates)
      }),
    delete: (id: string) => apiRequest(`/api/projects/tasks/${id}`, { method: 'DELETE' })
  },

  // Time Tracking
  timeLogs: {
    getOptions: () => apiRequest<{ success: boolean; projects: Array<{ id: string; name: string; tasks: Array<{ id: string; title: string }> }> }>('/api/projects/timelog-options'),
    getAll: () => apiRequest<{ success: boolean; timeLogs: any[] }>('/api/projects/timelogs'),
    create: (log: any) =>
      apiRequest('/api/projects/timelogs', {
        method: 'POST',
        body: JSON.stringify(log)
      }),
    delete: (id: string) => apiRequest(`/api/projects/timelogs/${id}`, { method: 'DELETE' })
  },

  // Approvals
  approvals: {
    getAll: () => apiRequest<{ success: boolean; approvals: any[] }>('/api/approvals'),
    create: (appr: any) =>
      apiRequest('/api/approvals', {
        method: 'POST',
        body: JSON.stringify(appr)
      }),
    action: (id: string, action: 'Approve' | 'Reject' | 'Request Changes', notes?: string) =>
      apiRequest(`/api/approvals/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, notes })
      })
  },

  // Documents
  documents: {
    getAll: () => apiRequest<{ success: boolean; documents: any[] }>('/api/documents'),
    create: (doc: any) =>
      apiRequest('/api/documents', {
        method: 'POST',
        body: JSON.stringify(doc)
      }),
    uploadContent: (id: string, file: Blob, version=1) =>
      apiBinaryRequest<{ success: boolean; document: any }>(
        `/api/documents/${encodeURIComponent(id)}/content`,
        file,
        file.type || 'application/octet-stream',version
      ),
    delete: (id: string) => apiRequest(`/api/documents/${id}`, { method: 'DELETE' })
  },

  // Global Search
  search: {
    query: (q: string) => apiRequest<{ success: boolean; results: any[] }>(`/api/search?q=${encodeURIComponent(q)}`)
  },

  // Executive Dashboard & Today at Kapitech
  dashboard: {
    getOverview: () => apiRequest<{
      success: boolean;
      todayAtKapitech: any;
      financials: any;
      attentionItems: any[];
      recentActivity: any[];
      metrics?: any;
      pipelineByStage?: any[];
      projects?: any[];
    }>('/api/dashboard/overview')
  },
  executive: {
    getOverview: () => apiRequest<{
      success: boolean;
      todayAtKapitech: any;
      financials: any;
      attentionItems: any[];
      recentActivity: any[];
      metrics?: any;
      pipelineByStage?: any[];
      projects?: any[];
    }>('/api/executive/overview')
  },

  // AI Assist
  ai: {
    generate: (prompt: string, context?: string) =>
      apiRequest<{ success: boolean; result: string }>('/api/ai/generate', {
        method: 'POST',
        body: JSON.stringify({ prompt, context })
      })
  },

  // Migration
  migration: {
    importLocal: (data: any) =>
      apiRequest('/api/migration/import-local', {
        method: 'POST',
        body: JSON.stringify(data)
      })
  }
};
