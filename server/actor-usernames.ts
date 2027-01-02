import type {PoolClient} from 'pg';
import {getPostgresPool} from './postgres.ts';
import {getDatabase} from './db.ts';
import {getDataSourceMode} from './data-source.ts';

// Only resolve IDs already present in an authorized record. Never expose a
// new directory endpoint, mutate stored history, or treat username as authority.
export async function resolveActorUsernames(ids:unknown[],db?:Pick<PoolClient,'query'>):Promise<Map<string,string>>{
 const unique=[...new Set(ids.filter((id):id is string=>typeof id==='string'&&id.length>0))];
 if(!unique.length)return new Map();
 if(!db&&getDataSourceMode()!=='postgres'){
  const wanted=new Set(unique);
  return new Map(getDatabase().users.filter(u=>wanted.has(u.id)).map(u=>[u.id,u.username]));
 }
 const {rows}=await (db||getPostgresPool()).query('SELECT id,username FROM users WHERE id=ANY($1::text[])',[unique]);
 return new Map(rows.filter(r=>typeof r.username==='string'&&r.username).map(r=>[r.id,r.username]));
}
export async function withHistoryUsernames<T extends object>(records:T[], key:'history'|'decisionHistory'='history'):Promise<T[]>{
 const actorKey=key==='history'?'actorId':'reviewerId';
 const usernameKey=key==='history'?'actorUsername':'reviewerUsername';
 const events=(r:T):any[]=>Array.isArray((r as any)[key])?(r as any)[key]:[];
 const names=await resolveActorUsernames(records.flatMap(r=>events(r).map(event=>event?.[actorKey])));
 return records.map(r=>Array.isArray((r as any)[key])?{...r,[key]:events(r).map(event=>({...event,[usernameKey]:names.get(event?.[actorKey])??null}))}:r);
}
export async function withCreatorUsernames<T extends {createdByUserId?:string|null}>(records:T[]){
 const names=await resolveActorUsernames(records.map(r=>r.createdByUserId));
 return records.map(r=>({...r,createdByUsername:names.get(r.createdByUserId||'')??null}));
}
