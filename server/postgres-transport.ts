export function verifiedPostgresTransport(connectionString:string,env:NodeJS.ProcessEnv=process.env,production=false){
 let url:URL;try{url=new URL(connectionString);}catch{throw Error('Invalid PostgreSQL connection configuration.');}
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname)throw Error('Invalid PostgreSQL connection configuration.');
 const mode=(env.KAPITECH_POSTGRES_SSL||'require').trim().toLowerCase();
 const verify=(env.KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED||'true').trim().toLowerCase();
 const disable=['disable','off','false','0'].includes(mode);
 const local=['localhost','127.0.0.1','[::1]','::1'].includes(url.hostname);
 // Connection-string parameters can override node-postgres' ssl object.
 // Refuse overrides rather than silently weakening TLS or reading arbitrary files.
 const sslKeys=[...url.searchParams.keys()].filter(key=>/^(ssl.*|uselibpqcompat)$/i.test(key));
 for(const key of sslKeys){
  const value=url.searchParams.get(key)?.toLowerCase();
  if(key!=='sslmode'||!['verify-full','require'].includes(value||''))throw Error('PostgreSQL URL contains unsupported TLS override.');
  url.searchParams.delete(key);
 }
 if(disable){
  if(production||!local)throw Error('PostgreSQL TLS may only be disabled for isolated loopback testing.');
  return {connectionString:url.toString(),ssl:false as const};
 }
 if(!['require','verify-full'].includes(mode)||!['true','1','yes'].includes(verify))throw Error('PostgreSQL TLS certificate verification is required.');
 return {connectionString:url.toString(),ssl:{rejectUnauthorized:true}};
}
