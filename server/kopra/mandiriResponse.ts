export type BankState='SUCCESS'|'PENDING'|'FAILED'|'SUSPECT';
export type Classification={state:BankState;code:string|null;reason:'success'|'accepted'|'authentication_rejected'|'validation_rejected'|'insufficient_funds'|'duplicate_check_status'|'timeout_check_status'|'unverified_response';refreshToken:boolean};
export function classifyMandiriResponse(httpStatus:number,body:unknown):Classification{
 const raw=body&&typeof body==='object'&&!Array.isArray(body)?(body as Record<string,unknown>).responseCode:undefined;
 const code=typeof raw==='string'&&/^\d{7}$/.test(raw)&&Number(raw.slice(0,3))===httpStatus?raw:null;
 if(!code)return {state:'SUSPECT',code:null,reason:'unverified_response',refreshToken:false};
 const suffix=code.slice(-2);
 const result=(state:BankState,reason:Classification['reason'],refreshToken=false):Classification=>({state,code,reason,refreshToken});
 if(httpStatus===200&&suffix==='00')return result('SUCCESS','success');
 if(httpStatus===202&&suffix==='00')return result('PENDING','accepted');
 if(httpStatus===401&&['00','01'].includes(suffix))return result('SUSPECT','authentication_rejected',true);
 if(httpStatus===400&&['00','02'].includes(suffix))return result('FAILED','validation_rejected');
 if(httpStatus===403&&suffix==='14')return result('FAILED','insufficient_funds');
 if(httpStatus===409&&['00','01'].includes(suffix))return result('SUSPECT','duplicate_check_status');
 if(httpStatus===504||httpStatus===408)return result('SUSPECT','timeout_check_status');
 return result('SUSPECT','unverified_response');
}
export function transportUncertain(reason:'timeout'|'network'|'invalid_response'):Classification{return {state:'SUSPECT',code:null,reason:reason==='timeout'||reason==='network'?'timeout_check_status':'unverified_response',refreshToken:false};}
