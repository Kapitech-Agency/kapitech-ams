/** Produce a non-sensitive diagnostic; never emit database detail, credentials or raw request data. */
export function safeErrorDiagnostic(error:unknown):{name:string;code?:string}{
 const raw=typeof error==='object'&&error!==null?error as {name?:unknown;code?:unknown}:{};
 const allowedNames=['Error','TypeError','RangeError','AbortError','DatabaseError','AggregateError'];
 const name=typeof raw.name==='string'&&allowedNames.includes(raw.name)?raw.name:'Error';
 const code=typeof raw.code==='string'&&/^(?:[0-9A-Z]{5}|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|EAI_AGAIN|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE)$/.test(raw.code)?raw.code:undefined;
 return code?{name,code}:{name};
}
