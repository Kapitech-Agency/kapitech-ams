/** Read-only, whitelisted provider readiness. No provider calls; no endpoint, token,
 * recipient, encryption material, database URL or raw provider errors leave this service. */
import {referenceRateStatus,UNAVAILABLE_REFERENCE,type ReferenceRateSnapshot} from '../src/lib/displayExchangeRates.ts';
export type DiagnosticState='verified'|'configured'|'unverified'|'disabled'|'unavailable'|'not_configured';
export type IntegrationDiagnostic={key:string;label:string;state:DiagnosticState;configured:boolean;detail:string;evidence:'local'|'configuration'|'none'};
export type LocalIntegrationEvidence={reference?:ReferenceRateSnapshot;postgres?:boolean;databaseOk?:boolean;migrationsOk?:boolean;encryptionOk?:boolean;backupConfigured?:boolean;backupVerified?:boolean;outboxOk?:boolean;outboxStale?:number;cmsOk?:boolean;notificationSettings?:{telegramConfigured?:boolean;emailConfigured?:boolean;telegramRequested?:boolean;emailRequested?:boolean}};
/** First release has in-app notifications only; external delivery/AI/bank activation
 * is a separate reviewed release decision, not toggled by presence of credentials. */
export function externalProviderEnabled(_provider:'telegram'|'email'|'gemini'|'kopra'):boolean{return false;}
export function integrationDiagnostics(env:NodeJS.ProcessEnv,e:LocalIntegrationEvidence,now=new Date()):{checkedAt:string;externalRequestsPerformed:false;integrations:IntegrationDiagnostic[]}{
 const present=(k:string)=>Boolean(env[k]?.trim());
 const rows:IntegrationDiagnostic[]=[];
 const add=(key:string,label:string,state:DiagnosticState,configured:boolean,detail:string,evidence:IntegrationDiagnostic['evidence']='configuration')=>rows.push({key,label,state,configured,detail,evidence});
 const pg=e.postgres===true;
 add('database','PostgreSQL',pg?(e.databaseOk===true?'verified':e.databaseOk===false?'unavailable':'unverified'):'not_configured',pg,pg?(e.databaseOk?'Database read succeeded.':'Database health evidence is unavailable.'):'PostgreSQL is required for release.',pg?'local':'none');
 add('migrations','Database migrations',pg?(e.migrationsOk===true?'verified':e.migrationsOk===false?'unverified':'unavailable'):'not_configured',pg,e.migrationsOk?'Required migration checksums match.':'Required and applied migration evidence must match.',pg?'local':'none');
 add('encryption','Application encryption',e.encryptionOk?'configured':present('KAPITECH_DATA_ENCRYPTION_KEY')?'unverified':'not_configured',present('KAPITECH_DATA_ENCRYPTION_KEY'),e.encryptionOk?'Application key format validated; provider encryption requires separate evidence.':'Application encryption requires valid reviewed configuration.');
 const durable=['s3','s3-compatible'].includes(String(env.KAPITECH_DOCUMENT_STORAGE_PROVIDER||'').toLowerCase());
 const vault=durable&&['KAPITECH_DOCUMENT_STORAGE_ENDPOINT','KAPITECH_DOCUMENT_STORAGE_ACCESS_KEY_ID','KAPITECH_DOCUMENT_STORAGE_SECRET_ACCESS_KEY','KAPITECH_DOCUMENT_STORAGE_BUCKET'].every(present);
 add('document-vault','Document vault',vault?'configured':durable?'unverified':'not_configured',vault,'Durable storage configuration only. No object storage request was made.');
 add('backup','Backup & disaster recovery',e.backupVerified?'verified':e.backupConfigured?'unverified':'not_configured',Boolean(e.backupConfigured),e.backupVerified?'Current backup and restore evidence meets the policy.':'Backup and recovery evidence must be independently verified.','local');
 const firebaseEnabled=/^true$/i.test(String(env.KAPITECH_FIREBASE_AUTH_ENABLED||'').trim()),firebaseConfigured=present('FIREBASE_PROJECT_ID');
 add('firebase','Firebase Auth',!firebaseEnabled?'disabled':firebaseConfigured?'configured':'not_configured',firebaseConfigured,firebaseEnabled?'Firebase configuration is not a verified authentication connection.':'Firebase authentication is disabled.');
 add('notification-center','Notification Center',e.outboxOk?(Number(e.outboxStale)>0?'unverified':'verified'):'unavailable',pg,e.outboxOk?(Number(e.outboxStale)>0?'Internal events need processing review.':'Internal outbox read succeeded; external delivery is not implied.'):'Internal outbox evidence unavailable.','local');
 const notification=e.notificationSettings||{};
 add('telegram','Telegram','disabled',present('KAPITECH_TELEGRAM_BOT_TOKEN')&&(present('KAPITECH_TELEGRAM_CHAT_ID')||Boolean(notification.telegramConfigured)),notification.telegramRequested?'Stored activation preference is not effective in this release.':'External delivery is disabled in this release.');
 add('email','Email / Formspree','disabled',Boolean(notification.emailConfigured),'External delivery is disabled in this release.');
 add('gemini','Gemini AI','disabled',present('GEMINI_API_KEY'),'AI provider is disabled pending a reviewed release.');
 add('website-cms','Website CMS',e.cmsOk?'verified':'unavailable',pg,e.cmsOk?'Local CMS configuration was readable; external website synchronization is not verified.':'Local CMS evidence unavailable.','local');
 const rate=e.reference??UNAVAILABLE_REFERENCE,rateStatus=referenceRateStatus(rate,now);
 add('exchange-rates','Display-only exchange reference',rateStatus==='available'?'verified':'unverified',rateStatus==='available',rateStatus==='available'?'Dated reviewed reference is available. Display only; no ledger conversion.':'Fresh reviewed reference is unavailable; conversion must be withheld.','local');
 add('kopra','Bank Mandiri Kopra H2H','disabled',false,'Not connected. Mock adapter and protected preparation schema; official FSD/TSD, sandbox sign-off and separate release review are required.','none');
 return {checkedAt:now.toISOString(),externalRequestsPerformed:false,integrations:rows};
}
