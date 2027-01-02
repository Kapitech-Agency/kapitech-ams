import crypto from 'node:crypto';
import {validateRelativeUrl} from './mandiriCrypto.ts';
export const MANDIRI_OPERATIONS=['balance','statement','beneficiary','transfer','status'] as const;
export type MandiriOperation=typeof MANDIRI_OPERATIONS[number];
export type Endpoint={method:'GET'|'POST';path:string};
export type MandiriMockConfig={
 environment:'mock';clientId:string;clientSecret:string;partnerId:string;channelId:string;privateKey:crypto.KeyObject;
 tokenPath:string;endpoints:Record<MandiriOperation,Endpoint>;timeoutMs:number;emptyGetBody:'empty'|'empty-object';tokenRefreshBufferSeconds:number;
};
export const MANDIRI_ACTIVATION_STATE='disabled' as const;
export const MANDIRI_LIVE_TRANSPORT_WIRED=false as const;
const required=['BASE_URL','CLIENT_ID','CLIENT_SECRET','PARTNER_ID','CHANNEL_ID','PRIVATE_KEY_PATH','PUBLIC_KEY_BANK_PATH','TOKEN_PATH','BALANCE_PATH','STATEMENT_PATH','BENEFICIARY_PATH','TRANSFER_PATH','STATUS_PATH','CALLBACK_SIGNATURE_SCHEME'] as const;
export function mandiriReadiness(env:NodeJS.ProcessEnv=process.env){
 const profile=(namespace:'SANDBOX'|'PRODUCTION')=>({profile:namespace.toLowerCase(),configured:required.filter(name=>Boolean(env['MANDIRI_'+namespace+'_'+name]?.trim())).length,required:required.length});
 return {state:MANDIRI_ACTIVATION_STATE,networkEnabled:MANDIRI_LIVE_TRANSPORT_WIRED,externalRequestsPerformed:false,guideImplementation:'mock-ready',profiles:[profile('SANDBOX'),profile('PRODUCTION')],fsdVerified:false,bankUatVerified:false,ownerReleaseApproved:false};
}
export function validateMandiriMockConfig(config:MandiriMockConfig):MandiriMockConfig{
 if(config.environment!=='mock'||!config.clientId||/[|\s]/.test(config.clientId)||config.clientSecret.length<32||!config.partnerId||/[\r\n]/.test(config.partnerId)||!/^\d{5}$/.test(config.channelId)||config.privateKey.asymmetricKeyType!=='rsa'||(config.privateKey.asymmetricKeyDetails?.modulusLength||0)<2048)throw Error('KOPRA_MOCK_CONFIG_INVALID');
 if(!Number.isInteger(config.timeoutMs)||config.timeoutMs<100||config.timeoutMs>30000||!Number.isInteger(config.tokenRefreshBufferSeconds)||config.tokenRefreshBufferSeconds<60||config.tokenRefreshBufferSeconds>120||!['empty','empty-object'].includes(config.emptyGetBody))throw Error('KOPRA_MOCK_CONFIG_INVALID');
 validateRelativeUrl(config.tokenPath);
 for(const operation of MANDIRI_OPERATIONS){const e=config.endpoints[operation];if(!e||!['GET','POST'].includes(e.method)||(operation==='transfer'&&e.method!=='POST'))throw Error('KOPRA_MOCK_CONFIG_INVALID');validateRelativeUrl(e.path);}
 return config;
}
// This release cannot be switched on by adding credentials. A later reviewed
// FSD-specific transport and explicit activation gate are required.
export function requireLiveMandiriTransport():never{throw Error('KOPRA_LIVE_TRANSPORT_NOT_ENABLED');}
