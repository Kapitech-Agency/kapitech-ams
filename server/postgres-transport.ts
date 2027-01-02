// Supabase Root 2021 CA (public trust anchor, expires 2031-04-26).
// https://supabase.com/docs/guides/platform/ssl-enforcement
// Only trusted for Supabase database endpoints; normal hostname verification remains on.
const SUPABASE_ROOT_CA = "-----BEGIN CERTIFICATE-----\nMIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL\nBQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l\ndyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh\nc2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow\nazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD\nYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug\nUm9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW\nQyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q\nDmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2\nGtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi\ncvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4\nO4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt\nNaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX\nuXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt\naUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU\ntVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b\nVW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6\njB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx\nCea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2\nCMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P\no/bKiIz+Fq8=\n-----END CERTIFICATE-----";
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
 const supabaseEndpoint=/^(?:db\.[a-z0-9]+\.supabase\.co|aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com)$/i.test(url.hostname);
 if(!['require','verify-full'].includes(mode))throw Error('PostgreSQL TLS certificate verification is required.');
 // A legacy Supabase deployment flag must never disable verification.
 // Replace that historical configuration with the provider's verified trust anchor.
 if(supabaseEndpoint){
  if(!['true','1','yes','false','0','no'].includes(verify))throw Error('Invalid PostgreSQL TLS verification configuration.');
  return {connectionString:url.toString(),ssl:{ca:SUPABASE_ROOT_CA,rejectUnauthorized:true}};
 }
 if(!['true','1','yes'].includes(verify))throw Error('PostgreSQL TLS certificate verification is required.');
 return {connectionString:url.toString(),ssl:{rejectUnauthorized:true}};
}
