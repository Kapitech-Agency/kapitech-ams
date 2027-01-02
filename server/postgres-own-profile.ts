import type {PoolClient} from 'pg';
import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {encryptSecret,decryptSecret,isEncryptedSecret} from './secret-crypto.ts';
import {canonicalProfilePng} from './profile-avatar.ts';
import {postgresAuditLogRepository,type AuditEntry} from './postgres-audit-log-repository.ts';

type PrivateFields={displayName:string;bio:string;personalEmail:string;additionalPhone:string};
type ProfileRow={user_id:string;profile_cipher:string;avatar_cipher:string|null;share_avatar:boolean;version:number};
export class ProfileError extends Error{constructor(public status:number,message:string){super(message)}}
const invalid=():never=>{throw new ProfileError(400,'Invalid profile fields or photo.')};
function normalizeText(v:unknown,max:number,required=false,multiline=false):string{
 if(typeof v!=='string'||v.length>max||(!multiline&&/[\x00-\x1f\x7f]/.test(v))||(multiline&&/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)))return invalid();
 const result=v.trim();if(required&&!result)return invalid();return result;
}
function seal(owner:string,kind:string,value:unknown){return encryptSecret(JSON.stringify({owner,kind,value}))!;}
function open(owner:string,kind:string,cipher:string){
 // Only accept server-encrypted, owner/kind-bound envelopes, never plaintext.
 if(!isEncryptedSecret(cipher))throw new Error('Profile storage integrity check failed.');
 const result=JSON.parse(decryptSecret(cipher)!);
 if(result.owner!==owner||result.kind!==kind)throw new Error('Profile storage integrity check failed.');
 return result.value;
}
function avatarHref(id:string,version:number){return '/api/auth/profile/avatar/'+encodeURIComponent(id)+'?v='+version;}
function view(userId:string,userName:string,row?:ProfileRow){
 const fields:PrivateFields=row?open(userId,'fields',row.profile_cipher):{displayName:userName,bio:'',personalEmail:'',additionalPhone:''};
 return {...fields,version:row?.version||0,avatarUrl:row?.avatar_cipher?avatarHref(userId,row.version):null,shareAvatar:Boolean(row?.share_avatar)};
}
async function lockOwnSession(db:PoolClient,userId:string,hash:string){
 const user=(await db.query("SELECT id,name,status,mfa_enabled FROM users WHERE id=$1 FOR UPDATE",[userId])).rows[0];
 if(!user||user.status!=='active'||user.mfa_enabled!==true)throw new ProfileError(401,'Your current session is no longer active.');
 const active=await db.query("SELECT 1 FROM sessions WHERE user_id=$1 AND token_hash=$2 AND kind='session' AND expires_at>clock_timestamp() AND last_activity_at>clock_timestamp()-interval '1 hour' FOR UPDATE",[userId,hash]);
 if(active.rowCount!==1)throw new ProfileError(401,'Your current session is no longer active.');
 return user as {id:string;name:string};
}
export async function getOwnProfile(userId:string,hash:string){
 return withPostgresTransaction(async db=>{
 const user=await lockOwnSession(db,userId,hash);
 const row=(await db.query<ProfileRow>('SELECT * FROM user_personal_profiles WHERE user_id=$1',[userId])).rows[0];
 return view(userId,user.name,row);
 });
}
export async function saveOwnProfile(userId:string,hash:string,raw:unknown,audit:AuditEntry){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return invalid();
 const p=raw as Record<string,unknown>;
 if(Object.keys(p).some(k=>!['version','displayName','bio','personalEmail','additionalPhone','shareAvatar','avatarAction','avatarData'].includes(k)))return invalid();
 if(typeof p.version!=='number'||!Number.isSafeInteger(p.version)||p.version<0||p.version>=2147483647||typeof p.shareAvatar!=='boolean'||typeof p.avatarAction!=='string'||!['keep','remove','replace'].includes(p.avatarAction))return invalid();
 if(p.avatarAction!=='replace'&&Object.hasOwn(p,'avatarData'))return invalid();
 const fields:PrivateFields={displayName:normalizeText(p.displayName,160,true),bio:normalizeText(p.bio,500,false,true),personalEmail:normalizeText(p.personalEmail,254),additionalPhone:normalizeText(p.additionalPhone,40)};
 if(fields.personalEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.personalEmail))return invalid();
 if(fields.additionalPhone&&!/^[+0-9().\s-]{3,40}$/.test(fields.additionalPhone))return invalid();
 let photo:Buffer|undefined;
 if(p.avatarAction==='replace'){try{photo=canonicalProfilePng(p.avatarData);}catch{return invalid();}}
 return withPostgresTransaction(async db=>{
 const user=await lockOwnSession(db,userId,hash);
 const prior=(await db.query<ProfileRow>('SELECT * FROM user_personal_profiles WHERE user_id=$1 FOR UPDATE',[userId])).rows[0];
 if((prior?.version||0)!==p.version)throw new ProfileError(409,'Profile changed since it was opened. Reopen the latest profile before saving.');
 const avatar=p.avatarAction==='remove'?null:photo?seal(userId,'avatar',photo.toString('base64')):prior?.avatar_cipher||null;
 const shareAvatar=Boolean(avatar&&p.shareAvatar);
 const row=(await db.query<ProfileRow>("INSERT INTO user_personal_profiles(user_id,profile_cipher,avatar_cipher,share_avatar) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET profile_cipher=EXCLUDED.profile_cipher,avatar_cipher=EXCLUDED.avatar_cipher,share_avatar=EXCLUDED.share_avatar,version=user_personal_profiles.version+1,updated_at=NOW() RETURNING *",[userId,seal(userId,'fields',fields),avatar,shareAvatar])).rows[0];
 await db.query("SELECT ams_live_mark('u:'||$1,'profile')",[userId]);
 if(Boolean(prior?.share_avatar)!==shareAvatar||shareAvatar&&p.avatarAction!=='keep')await db.query("SELECT ams_live_mark('r:project','profile'),ams_live_mark('r:people','profile')");
 await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,ip:undefined,userAgent:undefined});
 return view(userId,user.name,row);
 });
}
/** Sources project only avatars willingly shared by the target identity. */
export async function listAssigneeAvatarUrls(userIds:string[],viewerId:string){
 if(!userIds.length)return new Map<string,string>();
 const {rows}=await getPostgresPool().query<{user_id:string;version:number}>("SELECT p.user_id,p.version FROM user_personal_profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=ANY($1::text[]) AND u.status='active' AND p.avatar_cipher IS NOT NULL AND (p.share_avatar OR p.user_id=$2)",[userIds,viewerId]);
 return new Map(rows.map(r=>[r.user_id,avatarHref(r.user_id,r.version)]));
}
export async function readProfileAvatar(viewerId:string,hash:string,targetId:string,canCoordinate:boolean){
 return withPostgresTransaction(async db=>{
 await lockOwnSession(db,viewerId,hash);
 if(targetId!==viewerId&&!canCoordinate)return null;
 const row=(await db.query<{avatar_cipher:string}>("SELECT p.avatar_cipher FROM user_personal_profiles p JOIN users u ON u.id=p.user_id WHERE p.user_id=$1 AND u.status='active' AND p.avatar_cipher IS NOT NULL AND (p.user_id=$2 OR p.share_avatar)",[targetId,viewerId])).rows[0];
 if(!row)return null;
 return Buffer.from(open(targetId,'avatar',row.avatar_cipher),'base64');
 });
}
